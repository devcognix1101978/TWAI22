/**
 * Paper trading engine (spot semantics, long-only, quote currency = USDT).
 * Pure functions over an immutable state so the UI store and the unit tests
 * share exactly the same matching rules.
 *
 *  - MARKET orders fill immediately at the latest live trade price ± slippage,
 *    and are rejected when no live price is available or it is stale.
 *  - LIMIT buy fills when last price ≤ limit (at the limit price); LIMIT sell when ≥ limit.
 *  - STOP buy triggers when last ≥ stop; STOP sell when last ≤ stop; fills at last price ± slippage.
 *  - Pre-trade risk: kill switch, cash / holdings, max order notional, max position notional,
 *    max daily loss.
 *  - Futures (India paper): an order may carry `multiplier` (₹ per price point per quantity unit, e.g. a lot)
 *    and `marginPerUnit` (₹ blocked per unit, from the broker's margin calculator). Cash then moves by margin
 *    and P&L, and the order/position limits apply to the capital used (margin). Spot orders omit both and
 *    behave exactly as before.
 */

export type Side = "buy" | "sell";
export type OrderType = "market" | "limit" | "stop";
export type OrderStatus = "open" | "filled" | "cancelled" | "rejected";

export interface PaperOrder {
  id: string;
  symbol: string;
  side: Side;
  type: OrderType;
  qty: number;
  limitPrice?: number;
  stopPrice?: number;
  multiplier?: number;
  marginPerUnit?: number;
  status: OrderStatus;
  createdAt: number;
  updatedAt: number;
  fillPrice?: number;
  fee?: number;
  reason?: string;
}

export interface Position {
  symbol: string;
  qty: number;
  avgPrice: number;
  realizedPnl: number;
  /** Futures only: ₹ per price point per unit, and total margin currently blocked. */
  multiplier?: number;
  margin?: number;
}

export interface Fill {
  orderId: string;
  symbol: string;
  side: Side;
  qty: number;
  price: number;
  fee: number;
  time: number;
  realizedPnl: number;
}

export interface RiskLimits {
  maxOrderNotional: number;
  maxPositionNotional: number;
  maxDailyLoss: number;
}

export interface PaperState {
  startingCash: number;
  cash: number;
  positions: Record<string, Position>;
  orders: PaperOrder[];
  fills: Fill[];
  killSwitch: boolean;
  limits: RiskLimits;
  feeBps: number;
  slippageBps: number;
  /** Realised P&L by IST trading day (YYYY-MM-DD) for the daily-loss limit. */
  dailyRealized: Record<string, number>;
}

export interface LivePrice {
  price: number;
  ts: number;
}

export const STALE_PRICE_MS = 15_000;

export const DEFAULT_LIMITS: RiskLimits = {
  maxOrderNotional: 25_000,
  maxPositionNotional: 50_000,
  maxDailyLoss: 2_500,
};

export function createPaperState(startingCash = 100_000): PaperState {
  return {
    startingCash,
    cash: startingCash,
    positions: {},
    orders: [],
    fills: [],
    killSwitch: false,
    limits: { ...DEFAULT_LIMITS },
    feeBps: 10,
    slippageBps: 2,
    dailyRealized: {},
  };
}

export function dayKey(ts: number): string {
  // IST trading day.
  return new Date(ts + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export interface NewOrder {
  id: string;
  symbol: string;
  side: Side;
  type: OrderType;
  qty: number;
  limitPrice?: number;
  stopPrice?: number;
  multiplier?: number;
  marginPerUnit?: number;
}

export function reject(state: PaperState, o: NewOrder, now: number, reason: string): PaperState {
  const order: PaperOrder = { ...o, status: "rejected", createdAt: now, updatedAt: now, reason };
  return { ...state, orders: [order, ...state.orders] };
}

/** Pre-trade validation independent of price triggers. Returns a reason or null. */
export function preTradeCheck(state: PaperState, o: NewOrder, refPrice: number | null, now = Date.now()): string | null {
  if (state.killSwitch) return "Kill switch is engaged — new orders are blocked.";
  if (!(o.qty > 0) || !Number.isFinite(o.qty)) return "Quantity must be greater than zero.";
  if (o.type === "limit" && !(o.limitPrice && o.limitPrice > 0)) return "Limit price required.";
  if (o.type === "stop" && !(o.stopPrice && o.stopPrice > 0)) return "Stop price required.";
  const px = o.type === "limit" ? o.limitPrice! : o.type === "stop" ? o.stopPrice! : refPrice;
  if (px === null || px === undefined) return "No live price available for this symbol.";
  const mult = o.multiplier ?? 1;
  const notional = px * o.qty * mult;
  const pos = state.positions[o.symbol];
  const margined = o.marginPerUnit !== undefined && o.side === "buy";
  const closingMargined = o.side === "sell" && pos?.margin !== undefined;
  const capital = margined ? o.marginPerUnit! * o.qty : closingMargined ? 0 : notional;
  if (capital > state.limits.maxOrderNotional)
    return `Order ${margined ? "margin" : "notional"} ${capital.toFixed(2)} exceeds limit ${state.limits.maxOrderNotional}.`;
  if (o.side === "buy") {
    const after = margined ? (pos?.margin ?? 0) + capital : ((pos?.qty ?? 0) + o.qty) * px;
    if (after > state.limits.maxPositionNotional)
      return `Position would reach ${after.toFixed(2)}, above limit ${state.limits.maxPositionNotional}.`;
    const reserved = reservedCash(state);
    if (capital + notional * (state.feeBps / 10_000) > state.cash - reserved) return margined ? "Insufficient paper cash for the margin." : "Insufficient paper cash.";
  } else {
    const reservedQty = state.orders
      .filter((x) => x.status === "open" && x.side === "sell" && x.symbol === o.symbol)
      .reduce((a, x) => a + x.qty, 0);
    if (o.qty > (pos?.qty ?? 0) - reservedQty + 1e-12) return "Cannot sell more than held (spot, no shorting).";
  }
  const today = state.dailyRealized[dayKey(now)] ?? 0;
  if (today <= -state.limits.maxDailyLoss) return "Daily loss limit reached — trading paused until next day.";
  return null;
}

function reservedCash(state: PaperState): number {
  return state.orders
    .filter((x) => x.status === "open" && x.side === "buy")
    .reduce((a, x) => {
      const n = x.qty * (x.limitPrice ?? x.stopPrice ?? 0) * (x.multiplier ?? 1);
      return a + (x.marginPerUnit !== undefined ? x.marginPerUnit * x.qty : n) + n * (state.feeBps / 10_000);
    }, 0);
}

function applyFill(state: PaperState, order: PaperOrder, price: number, now: number): PaperState {
  const pos: Position = state.positions[order.symbol] ?? { symbol: order.symbol, qty: 0, avgPrice: 0, realizedPnl: 0 };
  const mult = pos.multiplier ?? order.multiplier ?? 1;
  const fee = price * order.qty * mult * (state.feeBps / 10_000);
  let cash = state.cash;
  let realized = 0;
  let next: Position;
  if (order.side === "buy") {
    const newQty = pos.qty + order.qty;
    next = { ...pos, qty: newQty, avgPrice: (pos.qty * pos.avgPrice + order.qty * price) / newQty };
    if (order.marginPerUnit !== undefined) {
      const m = order.marginPerUnit * order.qty;
      next.multiplier = mult;
      next.margin = (pos.margin ?? 0) + m;
      cash -= m + fee;
    } else {
      cash -= price * order.qty + fee;
    }
    realized = -fee;
  } else {
    realized = (price - pos.avgPrice) * order.qty * mult - fee;
    const newQty = pos.qty - order.qty;
    next = { ...pos, qty: newQty < 1e-12 ? 0 : newQty, avgPrice: newQty < 1e-12 ? 0 : pos.avgPrice };
    if (pos.margin !== undefined) {
      const released = pos.qty > 0 ? (pos.margin * order.qty) / pos.qty : 0;
      next.margin = newQty < 1e-12 ? 0 : pos.margin - released;
      cash += released + (price - pos.avgPrice) * order.qty * mult - fee;
    } else {
      cash += price * order.qty - fee;
    }
  }
  next.realizedPnl = pos.realizedPnl + realized;
  const filled: PaperOrder = { ...order, status: "filled", fillPrice: price, fee, updatedAt: now };
  const dk = dayKey(now);
  return {
    ...state,
    cash,
    positions: { ...state.positions, [order.symbol]: next },
    orders: state.orders.map((o) => (o.id === order.id ? filled : o)),
    fills: [
      { orderId: order.id, symbol: order.symbol, side: order.side, qty: order.qty, price, fee, time: now, realizedPnl: realized },
      ...state.fills,
    ],
    dailyRealized: { ...state.dailyRealized, [dk]: (state.dailyRealized[dk] ?? 0) + realized },
  };
}

function slipped(price: number, side: Side, bps: number): number {
  const s = bps / 10_000;
  return side === "buy" ? price * (1 + s) : price * (1 - s);
}

/** Submit an order. Market orders need a fresh live price. */
export function submitOrder(state: PaperState, o: NewOrder, live: LivePrice | null, now: number): PaperState {
  const fresh = live && now - live.ts <= STALE_PRICE_MS ? live.price : null;
  if (o.type === "market" && live && fresh === null) return reject(state, o, now, "Live price is stale — market order rejected.");
  const reason = preTradeCheck(state, o, fresh, now);
  if (reason) return reject(state, o, now, reason);
  const order: PaperOrder = { ...o, status: "open", createdAt: now, updatedAt: now };
  let next: PaperState = { ...state, orders: [order, ...state.orders] };
  if (o.type === "market") {
    next = applyFill(next, order, slipped(fresh!, o.side, state.slippageBps), now);
  } else if (fresh !== null) {
    next = matchOnPrice(next, o.symbol, fresh, now);
  }
  return next;
}

/** Run resting orders for `symbol` against a new live trade price. */
export function matchOnPrice(state: PaperState, symbol: string, price: number, now: number): PaperState {
  let next = state;
  for (const o of state.orders) {
    if (o.status !== "open" || o.symbol !== symbol) continue;
    if (next.killSwitch) break;
    if (o.type === "limit" && o.limitPrice !== undefined) {
      if ((o.side === "buy" && price <= o.limitPrice) || (o.side === "sell" && price >= o.limitPrice)) {
        next = applyFill(next, o, o.limitPrice, now);
      }
    } else if (o.type === "stop" && o.stopPrice !== undefined) {
      if ((o.side === "buy" && price >= o.stopPrice) || (o.side === "sell" && price <= o.stopPrice)) {
        next = applyFill(next, o, slipped(price, o.side, state.slippageBps), now);
      }
    }
  }
  return next;
}

export function cancelOrder(state: PaperState, id: string, now: number, reason = "Cancelled by user"): PaperState {
  return {
    ...state,
    orders: state.orders.map((o) => (o.id === id && o.status === "open" ? { ...o, status: "cancelled", updatedAt: now, reason } : o)),
  };
}

/** Engage/release the kill switch. Engaging cancels every resting order. */
export function setKillSwitch(state: PaperState, on: boolean, now: number): PaperState {
  if (!on) return { ...state, killSwitch: false };
  return {
    ...state,
    killSwitch: true,
    orders: state.orders.map((o) =>
      o.status === "open" ? { ...o, status: "cancelled", updatedAt: now, reason: "Kill switch engaged" } : o,
    ),
  };
}

export interface Valuation {
  equity: number;
  positionsValue: number;
  unrealizedPnl: number;
  realizedPnl: number;
  grossExposure: number;
  /** Symbols held without a fresh price (valued at average cost). */
  unpriced: string[];
}

export function valuePortfolio(state: PaperState, prices: Record<string, LivePrice | undefined>, now: number): Valuation {
  let positionsValue = 0;
  let unrealized = 0;
  let realized = 0;
  let gross = 0;
  const unpriced: string[] = [];
  for (const p of Object.values(state.positions)) {
    realized += p.realizedPnl;
    if (p.qty <= 0) continue;
    const lp = prices[p.symbol];
    const fresh = lp && now - lp.ts <= STALE_PRICE_MS * 4;
    const mark = fresh ? lp.price : p.avgPrice;
    if (!fresh) unpriced.push(p.symbol);
    const mult = p.multiplier ?? 1;
    const u = p.qty * mult * (mark - p.avgPrice);
    if (p.margin !== undefined) {
      positionsValue += p.margin + u;
      gross += p.qty * mult * mark;
    } else {
      positionsValue += p.qty * mark;
      gross += p.qty * mark;
    }
    unrealized += u;
  }
  return {
    equity: state.cash + positionsValue,
    positionsValue,
    unrealizedPnl: unrealized,
    realizedPnl: realized,
    grossExposure: gross,
    unpriced,
  };
}
