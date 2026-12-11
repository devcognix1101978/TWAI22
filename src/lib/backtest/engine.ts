/**
 * Event-driven, bar-by-bar backtester for long-only rule strategies.
 *
 * Fill model (no look-ahead):
 *  - Signals are evaluated on the CLOSE of bar i and filled at the OPEN of bar i+1.
 *  - Stop-loss / take-profit are checked intrabar on later bars using high/low.
 *    If a bar gaps through the level, the fill is the bar's open. If both levels
 *    are touched in one bar, the stop is assumed to fill first (conservative).
 *  - Fees (bps of notional) are charged on entry and exit; slippage (bps) moves
 *    every fill against the trader.
 */
import { maxDrawdown, mean, stdev } from "@/lib/indicators";
import type { Candle, Interval } from "@/lib/market/types";
import { barsPerYear, type Venue } from "@/lib/market/types";
import { SeriesCache, allHold, anyHolds } from "@/lib/strategy/evaluate";
import type { Strategy } from "@/lib/strategy/types";

export type ExitReason = "signal" | "stop" | "target" | "end";

export interface Trade {
  entryTime: number;
  entryPrice: number;
  exitTime: number;
  exitPrice: number;
  qty: number;
  pnl: number;
  returnPct: number;
  fees: number;
  barsHeld: number;
  exitReason: ExitReason;
}

export interface EquityPoint {
  time: number;
  equity: number;
}

export interface BacktestMetrics {
  startEquity: number;
  endEquity: number;
  totalReturn: number;
  cagr: number;
  maxDrawdown: number;
  sharpe: number;
  sortino: number;
  volatility: number;
  winRate: number;
  profitFactor: number;
  trades: number;
  avgTradeReturn: number;
  exposure: number;
  buyHoldReturn: number;
  years: number;
  totalFees: number;
}

export interface BacktestResult {
  trades: Trade[];
  equity: EquityPoint[];
  metrics: BacktestMetrics;
  bars: number;
  firstTime: number;
  lastTime: number;
}

export interface BacktestOptions {
  initialCapital: number;
  /** Market the candles come from; sets the annualisation for Sharpe/Sortino/volatility. Defaults to crypto (24/7). */
  venue?: Venue;
}

type Rules = Pick<
  Strategy,
  "entry" | "exit" | "stopLossPct" | "takeProfitPct" | "positionSizePct" | "feeBps" | "slippageBps" | "interval"
>;

export function runBacktest(candles: readonly Candle[], rules: Rules, opts: BacktestOptions): BacktestResult {
  if (candles.length < 2) throw new Error("Need at least 2 candles to backtest.");
  if (rules.entry.length === 0) throw new Error("Strategy has no entry conditions.");
  const cache = new SeriesCache(candles);
  const fee = rules.feeBps / 10_000;
  const slip = rules.slippageBps / 10_000;
  const sizeFrac = Math.min(Math.max(rules.positionSizePct, 0), 100) / 100;

  let cash = opts.initialCapital;
  let qty = 0;
  let entryPrice = 0;
  let entryTime = 0;
  let entryIdx = 0;
  let entryFees = 0;
  let stopLevel: number | null = null;
  let targetLevel: number | null = null;
  let pendingEntry = false;
  let pendingExit = false;
  let barsInMarket = 0;
  let totalFees = 0;
  const trades: Trade[] = [];
  const equity: EquityPoint[] = [];

  const closePosition = (i: number, rawPrice: number, reason: ExitReason) => {
    const bar = candles[i]!;
    const px = rawPrice * (1 - slip);
    const gross = qty * px;
    const f = gross * fee;
    totalFees += f;
    cash += gross - f;
    const cost = qty * entryPrice + entryFees;
    const pnl = gross - f - cost;
    trades.push({
      entryTime,
      entryPrice,
      exitTime: bar.time,
      exitPrice: px,
      qty,
      pnl,
      returnPct: pnl / cost,
      fees: entryFees + f,
      barsHeld: i - entryIdx,
      exitReason: reason,
    });
    qty = 0;
    stopLevel = null;
    targetLevel = null;
  };

  for (let i = 0; i < candles.length; i++) {
    const bar = candles[i]!;

    // 1) Fill orders queued on the previous close at this bar's open.
    if (pendingExit && qty > 0) {
      closePosition(i, bar.open, "signal");
      pendingExit = false;
    }
    if (pendingEntry && qty === 0) {
      const px = bar.open * (1 + slip);
      const equityNow = cash;
      const budget = equityNow * sizeFrac;
      const q = budget / (px * (1 + fee));
      if (q > 0 && Number.isFinite(q)) {
        const notional = q * px;
        const f = notional * fee;
        cash -= notional + f;
        totalFees += f;
        qty = q;
        entryPrice = px;
        entryTime = bar.time;
        entryIdx = i;
        entryFees = f;
        stopLevel = rules.stopLossPct ? px * (1 - rules.stopLossPct / 100) : null;
        targetLevel = rules.takeProfitPct ? px * (1 + rules.takeProfitPct / 100) : null;
      }
      pendingEntry = false;
    }

    // 2) Intrabar protective exits (not on the entry bar's open itself, but within it).
    if (qty > 0) {
      const sl = stopLevel;
      const tp = targetLevel;
      if (sl !== null && bar.low <= sl) {
        closePosition(i, Math.min(bar.open, sl), "stop");
      } else if (tp !== null && bar.high >= tp) {
        closePosition(i, Math.max(bar.open, tp), "target");
      }
    }

    // 3) Evaluate signals on this bar's close for next bar.
    const isLast = i === candles.length - 1;
    if (!isLast) {
      if (qty > 0 && rules.exit.length > 0 && anyHolds(rules.exit, cache, i)) pendingExit = true;
      else if (qty === 0 && allHold(rules.entry, cache, i)) pendingEntry = true;
    }

    if (qty > 0) barsInMarket++;
    equity.push({ time: bar.time, equity: cash + qty * bar.close });
  }

  const last = candles[candles.length - 1]!;
  if (qty > 0) {
    closePosition(candles.length - 1, last.close, "end");
    equity[equity.length - 1] = { time: last.time, equity: cash };
  }

  const metrics = computeMetrics(candles, equity, trades, opts.initialCapital, rules.interval, barsInMarket, totalFees, opts.venue ?? "crypto");
  return { trades, equity, metrics, bars: candles.length, firstTime: candles[0]!.time, lastTime: last.time };
}

export function computeMetrics(
  candles: readonly Candle[],
  equity: readonly EquityPoint[],
  trades: readonly Trade[],
  initial: number,
  interval: Interval,
  barsInMarket: number,
  totalFees: number,
  venue: Venue = "crypto",
): BacktestMetrics {
  const eq = equity.map((e) => e.equity);
  const end = eq[eq.length - 1] ?? initial;
  const totalReturn = end / initial - 1;
  const first = candles[0]!;
  const last = candles[candles.length - 1]!;
  const years = Math.max((last.time - first.time) / (365.25 * 86400), 1 / 365.25);
  const cagr = end > 0 ? (end / initial) ** (1 / years) - 1 : -1;
  const rets: number[] = [];
  for (let i = 1; i < eq.length; i++) rets.push(eq[i]! / eq[i - 1]! - 1);
  const ppy = barsPerYear(interval, venue);
  const sd = stdev(rets);
  const m = mean(rets);
  const sharpe = sd > 0 ? (m / sd) * Math.sqrt(ppy) : 0;
  const downside = rets.filter((r) => r < 0);
  const dd = downside.length > 1 ? Math.sqrt(downside.reduce((a, r) => a + r * r, 0) / downside.length) : 0;
  const sortino = dd > 0 ? (m / dd) * Math.sqrt(ppy) : 0;
  const wins = trades.filter((t) => t.pnl > 0);
  const grossWin = wins.reduce((a, t) => a + t.pnl, 0);
  const grossLoss = trades.filter((t) => t.pnl < 0).reduce((a, t) => a - t.pnl, 0);
  return {
    startEquity: initial,
    endEquity: end,
    totalReturn,
    cagr,
    maxDrawdown: maxDrawdown(eq).maxDrawdown,
    sharpe,
    sortino,
    volatility: Number.isFinite(sd) ? sd * Math.sqrt(ppy) : 0,
    winRate: trades.length ? wins.length / trades.length : 0,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
    trades: trades.length,
    avgTradeReturn: trades.length ? mean(trades.map((t) => t.returnPct)) : 0,
    exposure: candles.length ? barsInMarket / candles.length : 0,
    buyHoldReturn: last.close / first.open - 1,
    years,
    totalFees,
  };
}
