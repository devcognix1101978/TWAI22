/**
 * India paper "book": the account, strategy runs, contract details and last quotes, plus the logic that
 * moves it forward. Isomorphic: the same code runs in the browser (local mode, while a tab is open) and on
 * the server (cron every minute, tab closed), each with its own data access (TickDeps).
 * Paper only: nothing here places broker orders.
 */
import type { BrokerQuote } from "@/lib/brokers/types";
import { formatDateTime, formatINR } from "@/lib/format";
import { sessionStatus } from "@/lib/market/calendar";
import { intervalLabel, type Candle } from "@/lib/market/types";
import type { Strategy } from "@/lib/strategy/types";
import { marginLooksRight, type PaperContract } from "./contracts";
import {
  cancelOrder,
  matchOnPrice,
  reject,
  setKillSwitch,
  submitOrder,
  valuePortfolio,
  type LivePrice,
  type NewOrder,
  type OrderType,
  type PaperState,
  type RiskLimits,
  type Side,
} from "./engine";
import { barsNeeded, checkBracket, closedBars, createIndiaPaperState, decideSignal, entryQty, indiaLivePrice, segmentOf } from "./india";

export interface RunnerEvent {
  t: number;
  level: "info" | "trade" | "warn" | "error";
  msg: string;
}

export interface StrategyRun {
  id: string;
  strategyId: string;
  /** Snapshot of the strategy when the run started (restart the run to apply edits). */
  strategy?: Strategy;
  /** Strategy's own symbol, "NSE:NIFTY 50" or "MCX:GOLD": its candles drive the signals. */
  key: string;
  /** What the run trades: same as key for stocks, the current futures contract otherwise. */
  tradeKey: string | null;
  status: "running" | "stopped";
  startedAt: number;
  stoppedAt?: number;
  lastBarTime: number | null;
  lastCheckAt: number | null;
  events: RunnerEvent[];
}

export interface StoredQuote {
  q: BrokerQuote;
  at: number;
}

export interface IndiaBook {
  state: PaperState;
  runs: StrategyRun[];
  contracts: Record<string, PaperContract>;
  quotes: Record<string, StoredQuote>;
  /** When the strategy runner last evaluated bars. */
  runnerAt: number | null;
  /** Why the server can't run right now (e.g. broker session expired), or null. */
  blocked: string | null;
  /** Last time a tick ran, and where. */
  tickAt: number | null;
  tickBy: "browser" | "server" | null;
  rev: number;
}

export interface TickDeps {
  quotes(keys: string[]): Promise<Record<string, BrokerQuote>>;
  history(exchange: string, symbol: string, strategy: Strategy, bars: number): Promise<Candle[]>;
  resolve(exchange: string, symbol: string): Promise<PaperContract>;
  marginPerLot(c: PaperContract, lots: number): Promise<number>;
}

export const MAX_EVENTS = 60;
const MAX_ORDERS = 400;
const FRESH_MS = 15_000;
export const RUNNER_EVERY_MS = 30_000;

export function emptyBook(cash?: number): IndiaBook {
  return { state: createIndiaPaperState(cash), runs: [], contracts: {}, quotes: {}, runnerAt: null, blocked: null, tickAt: null, tickBy: null, rev: 0 };
}

export function watchKeys(b: Pick<IndiaBook, "state" | "runs">, extra: string[] = []): string[] {
  const s = new Set<string>(extra);
  for (const o of b.state.orders) if (o.status === "open") s.add(o.symbol);
  for (const p of Object.values(b.state.positions)) if (p.qty > 0) s.add(p.symbol);
  for (const r of b.runs) if (r.status === "running" && r.tradeKey) s.add(r.tradeKey);
  return Array.from(s).sort();
}

export function livePricesOf(b: Pick<IndiaBook, "quotes">): Record<string, LivePrice> {
  const out: Record<string, LivePrice> = {};
  for (const [k, sq] of Object.entries(b.quotes)) {
    const lp = indiaLivePrice(sq.q, sq.at);
    if (lp) out[k] = lp;
  }
  return out;
}

function log(b: IndiaBook, runId: string | undefined, ev: Omit<RunnerEvent, "t">, now: number): IndiaBook {
  if (!runId) return b;
  return { ...b, runs: b.runs.map((r) => (r.id === runId ? { ...r, events: [{ t: now, ...ev }, ...r.events].slice(0, MAX_EVENTS) } : r)) };
}

function patchRun(b: IndiaBook, id: string, patch: Partial<StrategyRun>): IndiaBook {
  return { ...b, runs: b.runs.map((r) => (r.id === id ? { ...r, ...patch } : r)) };
}

function trim(state: PaperState): PaperState {
  if (state.orders.length <= MAX_ORDERS && state.fills.length <= MAX_ORDERS) return state;
  return { ...state, orders: state.orders.slice(0, MAX_ORDERS), fills: state.fills.slice(0, MAX_ORDERS) };
}

function rid(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Build the engine order for a contract (futures carry point value and margin). */
export function buildOrder(c: PaperContract, o: { id: string; side: Side; type: OrderType; qty: number; limitPrice?: number; stopPrice?: number; marginPerLot?: number }): NewOrder {
  const base: NewOrder = { id: o.id, symbol: c.key, side: o.side, type: o.type, qty: o.qty, limitPrice: o.limitPrice, stopPrice: o.stopPrice };
  if (c.kind === "future") return { ...base, multiplier: c.pointValue, marginPerUnit: o.side === "buy" ? o.marginPerLot : undefined };
  return base;
}

export interface OrderRequest {
  contract: PaperContract;
  side: Side;
  type: OrderType;
  qty: number;
  limitPrice?: number;
  stopPrice?: number;
}

/** Place a paper order: fetch a fresh quote and (futures buys) the broker's margin, then run the engine. */
export async function placeOrder(b: IndiaBook, deps: TickDeps, req: OrderRequest, now: number, opts: { why?: string; runId?: string; override?: LivePrice } = {}): Promise<{ book: IndiaBook; orderId: string }> {
  const c = req.contract;
  let book: IndiaBook = { ...b, contracts: { ...b.contracts, [c.key]: c } };
  let live = opts.override ?? null;
  if (!live) {
    try {
      const q = await deps.quotes([c.key]);
      if (q[c.key]) book = { ...book, quotes: { ...book.quotes, [c.key]: { q: q[c.key]!, at: now } } };
    } catch {
      /* fall back to the stored quote */
    }
    live = livePricesOf(book)[c.key] ?? null;
  }
  let marginPerLot: number | undefined;
  const unit = c.kind === "future" ? ` lot(s) ${c.tradingsymbol}` : ` ${c.key}`;
  if (c.kind === "future" && req.side === "buy") {
    try {
      marginPerLot = await deps.marginPerLot(c, req.qty);
      const ref = live?.price ?? req.limitPrice ?? req.stopPrice;
      if (ref && !marginLooksRight(marginPerLot, ref, c.pointValue)) throw new Error(`Broker margin ${formatINR(marginPerLot)} per lot doesn't fit the contract value; not simulated.`);
    } catch (e) {
      const id = rid("pi_");
      const state = reject(book.state, buildOrder(c, { id, ...req }), now, (e as Error).message);
      book = log({ ...book, state: trim(state) }, opts.runId, { level: "warn", msg: `BUY ${req.qty}${unit} skipped: ${(e as Error).message}` }, now);
      return { book, orderId: id };
    }
  }
  const id = rid("pi_");
  book = { ...book, state: trim(submitOrder(book.state, buildOrder(c, { id, ...req, marginPerLot }), live, now)) };
  const o = book.state.orders.find((x) => x.id === id);
  if (opts.runId) {
    if (o?.status === "filled") book = log(book, opts.runId, { level: "trade", msg: `${req.side === "buy" ? "Bought" : "Sold"} ${req.qty}${unit} @ ${formatINR(o.fillPrice)}${opts.why ? ` · ${opts.why}` : ""}` }, now);
    else if (o?.status === "rejected") book = log(book, opts.runId, { level: "warn", msg: `${req.side.toUpperCase()} ${req.qty}${unit} rejected: ${o.reason ?? "unknown"}${opts.why ? ` · ${opts.why}` : ""}` }, now);
  }
  return { book, orderId: id };
}

export type BookAction =
  | { type: "order"; req: OrderRequest }
  | { type: "cancel"; id: string }
  | { type: "kill"; on: boolean }
  | { type: "limits"; limits: Partial<RiskLimits> }
  | { type: "reset"; cash?: number }
  | { type: "startRun"; strategy: Strategy }
  | { type: "stopRun"; id: string; why?: string }
  | { type: "removeRun"; id: string }
  | { type: "contract"; contract: PaperContract };

export async function applyAction(b: IndiaBook, deps: TickDeps, a: BookAction, now: number): Promise<{ book: IndiaBook; orderId?: string }> {
  switch (a.type) {
    case "order":
      return placeOrder(b, deps, a.req, now);
    case "cancel":
      return { book: { ...b, state: cancelOrder(b.state, a.id, now) } };
    case "kill":
      return { book: { ...b, state: setKillSwitch(b.state, a.on, now) } };
    case "limits":
      return { book: { ...b, state: { ...b.state, limits: { ...b.state.limits, ...a.limits } } } };
    case "reset":
      return {
        book: {
          ...b,
          state: createIndiaPaperState(a.cash),
          runs: b.runs.map((r) => (r.status === "running" ? { ...r, status: "stopped" as const, stoppedAt: now } : r)),
        },
      };
    case "startRun": {
      const st = a.strategy;
      const run: StrategyRun = {
        id: rid("run_"),
        strategyId: st.id,
        strategy: st,
        key: `${st.venue.toUpperCase()}:${st.symbol}`,
        tradeKey: null,
        status: "running",
        startedAt: now,
        lastBarTime: null,
        lastCheckAt: null,
        events: [{ t: now, level: "info", msg: "Started. Waiting for the next closed bar." }],
      };
      return { book: { ...b, runs: [run, ...b.runs].slice(0, 30) } };
    }
    case "stopRun":
      return {
        book: {
          ...b,
          runs: b.runs.map((r) =>
            r.id === a.id && r.status === "running"
              ? { ...r, status: "stopped" as const, stoppedAt: now, events: [{ t: now, level: "info" as const, msg: a.why ?? "Stopped" }, ...r.events].slice(0, MAX_EVENTS) }
              : r,
          ),
        },
      };
    case "removeRun":
      return { book: { ...b, runs: b.runs.filter((r) => r.id !== a.id) } };
    case "contract":
      return { book: { ...b, contracts: { ...b.contracts, [a.contract.key]: a.contract } } };
  }
}

function istMinutes(now: number): number {
  const d = new Date(now + 330 * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function todayIst(now: number): string {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

/**
 * One step: refresh quotes, match resting orders, expiry square-off, SL/TP, and (at most every 30 s)
 * evaluate strategies on newly closed bars. `strategyFor` lets the browser use the live strategy list.
 */
export async function tickBook(
  b0: IndiaBook,
  deps: TickDeps,
  now: number,
  opts: { by: "browser" | "server"; extraKeys?: string[]; strategyFor?: (run: StrategyRun) => Strategy | undefined; forceRunner?: boolean } ,
): Promise<IndiaBook> {
  let b: IndiaBook = { ...b0, tickAt: now, tickBy: opts.by };
  const keys = watchKeys(b, opts.extraKeys);
  if (keys.length) {
    const q = await deps.quotes(keys);
    const quotes = { ...b.quotes };
    for (const [k, v] of Object.entries(q)) quotes[k] = { q: v, at: now };
    // drop quotes nobody watches any more
    for (const k of Object.keys(quotes)) if (!keys.includes(k)) delete quotes[k];
    b = { ...b, quotes };
  }
  const prices = livePricesOf(b);
  for (const [k, lp] of Object.entries(prices)) {
    if (now - lp.ts <= FRESH_MS && b.state.orders.some((o) => o.status === "open" && o.symbol === k)) b = { ...b, state: trim(matchOnPrice(b.state, k, lp.price, now)) };
  }

  // Expiry handling for every futures position (manual or strategy)
  const today = todayIst(now);
  for (const p of Object.values(b.state.positions)) {
    const c = b.contracts[p.symbol];
    if (!c || c.kind !== "future" || p.qty <= 0 || !c.expiry || c.expiry > today) continue;
    const runId = b.runs.find((r) => r.status === "running" && r.tradeKey === c.key)?.id;
    if (c.expiry < today) {
      const last = b.quotes[c.key]?.q.lastPrice;
      if (!last) continue;
      b = (await placeOrder(b, deps, { contract: c, side: "sell", type: "market", qty: p.qty }, now, { why: `contract expired ${c.expiry}; settled at the last price seen`, runId, override: { price: last, ts: now } })).book;
      continue;
    }
    const ss = sessionStatus(segmentOf(c.key), now);
    if (ss.open && ss.closesAt !== null && istMinutes(now) >= ss.closesAt - 15 && prices[c.key]) {
      b = (await placeOrder(b, deps, { contract: c, side: "sell", type: "market", qty: p.qty }, now, { why: "expiry-day square-off", runId, override: prices[c.key] })).book;
    }
  }

  // Stop-loss / take-profit
  for (const run of b.runs) {
    if (run.status !== "running" || !run.tradeKey) continue;
    const st = opts.strategyFor?.(run) ?? run.strategy;
    const pos = b.state.positions[run.tradeKey];
    const c = b.contracts[run.tradeKey];
    const lp = prices[run.tradeKey];
    if (!st || !c || !pos || pos.qty <= 0 || !lp || now - lp.ts > FRESH_MS) continue;
    const hit = checkBracket(st, pos.avgPrice, lp.price);
    if (!hit) continue;
    b = (await placeOrder(b, deps, { contract: c, side: "sell", type: "market", qty: pos.qty }, now, { why: hit === "stop" ? `stop-loss ${st.stopLossPct}%` : `take-profit ${st.takeProfitPct}%`, runId: run.id, override: lp })).book;
  }

  // Strategy runner (bars)
  if (!opts.forceRunner && b.runnerAt !== null && now - b.runnerAt < RUNNER_EVERY_MS) return b;
  if (!b.runs.some((r) => r.status === "running")) return b;
  b = { ...b, runnerAt: now };
  for (const run0 of b.runs) {
    if (run0.status !== "running") continue;
    const st = opts.strategyFor?.(run0) ?? run0.strategy;
    if (!st) {
      b = (await applyAction(b, deps, { type: "stopRun", id: run0.id, why: "Strategy was deleted" }, now)).book;
      continue;
    }
    try {
      b = await runStrategy(b, deps, run0.id, st, now);
    } catch (e) {
      b = log(b, run0.id, { level: "error", msg: (e as Error).message }, now);
    }
  }
  return b;
}

async function runStrategy(b0: IndiaBook, deps: TickDeps, runId: string, st: Strategy, now: number): Promise<IndiaBook> {
  let b = b0;
  const run = b.runs.find((r) => r.id === runId)!;
  const exch = run.key.slice(0, run.key.indexOf(":"));
  const symbol = run.key.slice(run.key.indexOf(":") + 1);
  const today = todayIst(now);

  let contract = run.tradeKey ? b.contracts[run.tradeKey] : undefined;
  const holding = run.tradeKey ? (b.state.positions[run.tradeKey]?.qty ?? 0) > 0 : false;
  const stale = !contract || (contract.kind === "future" && contract.expiry !== null && contract.expiry <= today);
  if (stale && !holding) {
    const c = await deps.resolve(exch, symbol);
    b = { ...b, contracts: { ...b.contracts, [c.key]: c } };
    if (c.key !== run.tradeKey) {
      b = patchRun(b, runId, { tradeKey: c.key });
      b = log(b, runId, { level: "info", msg: c.kind === "future" ? `Trading ${c.tradingsymbol} (expires ${c.expiry}, ${c.lot}, ₹${c.pointValue} per point per lot)` : `Trading ${c.key}` }, now);
    }
    contract = c;
  }
  if (!contract) return b;

  const ss = sessionStatus(segmentOf(contract.key), now);
  const cur = b.runs.find((r) => r.id === runId)!;
  if (!ss.open && cur.lastBarTime !== null) return patchRun(b, runId, { lastCheckAt: now });

  const candles = await deps.history(exch, symbol, st, barsNeeded(st));
  const closed = closedBars(candles, st.interval, now);
  const last = closed.at(-1);
  if (!last) return patchRun(b, runId, { lastCheckAt: now });
  if (cur.lastBarTime === null) {
    b = patchRun(b, runId, { lastBarTime: last.time, lastCheckAt: now });
    return log(b, runId, { level: "info", msg: `Armed on the ${intervalLabel(st.interval)} bar of ${formatDateTime(last.time * 1000, "Asia/Kolkata")} IST; acting from the next closed bar` }, now);
  }
  if (last.time <= cur.lastBarTime) return patchRun(b, runId, { lastCheckAt: now });

  const pos = b.state.positions[contract.key];
  const long = (pos?.qty ?? 0) > 0;
  const signal = decideSignal(st, closed, long);
  b = patchRun(b, runId, { lastBarTime: last.time, lastCheckAt: now });
  if (signal === "buy") {
    const prices = livePricesOf(b);
    const lp = prices[contract.key];
    if (!lp || now - lp.ts > FRESH_MS) return log(b, runId, { level: "warn", msg: `Entry signal, but no live trade on ${contract.tradingsymbol} right now` }, now);
    const eq = valuePortfolio(b.state, prices, now).equity;
    let qty: number;
    if (contract.kind === "future") {
      const m1 = await deps.marginPerLot(contract, 1);
      if (!marginLooksRight(m1, lp.price, contract.pointValue)) return log(b, runId, { level: "warn", msg: `Broker margin ${formatINR(m1)} per lot doesn't fit ${contract.tradingsymbol}'s value; entry skipped` }, now);
      qty = entryQty(eq, b.state.cash, st.positionSizePct, lp.price, b.state.feeBps, { marginPerLot: m1, pointValue: contract.pointValue });
    } else {
      qty = entryQty(eq, b.state.cash, st.positionSizePct, lp.price, b.state.feeBps);
    }
    if (qty < 1) return log(b, runId, { level: "warn", msg: `Entry signal, but cash or size allows less than 1 ${contract.kind === "future" ? "lot" : "share"}` }, now);
    return (await placeOrder(b, deps, { contract, side: "buy", type: "market", qty }, now, { why: "entry signal", runId, override: lp })).book;
  }
  if (signal === "sell" && pos) {
    return (await placeOrder(b, deps, { contract, side: "sell", type: "market", qty: pos.qty }, now, { why: "exit signal", runId, override: livePricesOf(b)[contract.key] })).book;
  }
  return b;
}
