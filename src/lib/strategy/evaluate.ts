import { atr, bollinger, ema, macd, rsi, sma } from "@/lib/indicators";
import type { Candle } from "@/lib/market/types";
import type { Condition, Operand } from "./types";

export function operandKey(o: Operand): string {
  return JSON.stringify(o);
}

/** Computes operand series aligned to candles, memoised per run. */
export class SeriesCache {
  private cache = new Map<string, number[]>();
  constructor(private readonly candles: readonly Candle[]) {}

  get(o: Operand): number[] {
    const key = operandKey(o);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const s = this.compute(o);
    this.cache.set(key, s);
    return s;
  }

  private compute(o: Operand): number[] {
    const c = this.candles;
    const close = c.map((x) => x.close);
    switch (o.kind) {
      case "price":
        return c.map((x) => x[o.field]);
      case "sma":
        return sma(close, o.period);
      case "ema":
        return ema(close, o.period);
      case "rsi":
        return rsi(close, o.period);
      case "macd": {
        const m = macd(close, o.fast, o.slow, o.signal);
        return o.part === "line" ? m.line : o.part === "signal" ? m.signal : m.hist;
      }
      case "bb": {
        const b = bollinger(close, o.period, o.mult);
        return o.band === "upper" ? b.upper : o.band === "mid" ? b.mid : b.lower;
      }
      case "atr":
        return atr(c.map((x) => x.high), c.map((x) => x.low), close, o.period);
      case "const":
        return c.map(() => o.value);
    }
  }
}

/** True/false when evaluable at bar i, null during indicator warm-up. */
export function evaluateCondition(cond: Condition, cache: SeriesCache, i: number): boolean | null {
  const L = cache.get(cond.left);
  const R = cache.get(cond.right);
  const l = L[i];
  const r = R[i];
  if (l === undefined || r === undefined || !Number.isFinite(l) || !Number.isFinite(r)) return null;
  switch (cond.op) {
    case "gt":
      return l > r;
    case "lt":
      return l < r;
    case "crossAbove":
    case "crossBelow": {
      if (i < 1) return null;
      const lp = L[i - 1];
      const rp = R[i - 1];
      if (lp === undefined || rp === undefined || !Number.isFinite(lp) || !Number.isFinite(rp)) return null;
      return cond.op === "crossAbove" ? lp <= rp && l > r : lp >= rp && l < r;
    }
  }
}

export function allHold(conds: readonly Condition[], cache: SeriesCache, i: number): boolean {
  if (conds.length === 0) return false;
  return conds.every((c) => evaluateCondition(c, cache, i) === true);
}

export function anyHolds(conds: readonly Condition[], cache: SeriesCache, i: number): boolean {
  return conds.some((c) => evaluateCondition(c, cache, i) === true);
}

/** Largest look-back any operand needs; used to request enough history. */
export function warmupBars(conds: readonly Condition[]): number {
  let w = 1;
  for (const c of conds) {
    for (const o of [c.left, c.right]) {
      if (o.kind === "sma" || o.kind === "ema" || o.kind === "rsi" || o.kind === "atr") w = Math.max(w, o.period + 1);
      if (o.kind === "bb") w = Math.max(w, o.period);
      if (o.kind === "macd") w = Math.max(w, o.slow + o.signal);
    }
  }
  return w;
}
