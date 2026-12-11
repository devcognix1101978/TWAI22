import { describe, expect, it } from "vitest";
import { runBacktest } from "@/lib/backtest/engine";
import type { Candle } from "@/lib/market/types";
import type { Strategy } from "@/lib/strategy/types";

const DAY = 86400;
function candles(closes: number[], opts: { gapOpen?: (i: number, prev: number) => number; wick?: number } = {}): Candle[] {
  return closes.map((c, i) => {
    const prev = i === 0 ? c : closes[i - 1]!;
    const open = opts.gapOpen ? opts.gapOpen(i, prev) : prev;
    const w = opts.wick ?? 0;
    return { time: 1_700_000_000 + i * DAY, open, high: Math.max(open, c) + w, low: Math.min(open, c) - w, close: c, volume: 1 };
  });
}

const base: Pick<Strategy, "entry" | "exit" | "stopLossPct" | "takeProfitPct" | "positionSizePct" | "feeBps" | "slippageBps" | "interval"> = {
  entry: [{ id: "e", left: { kind: "price", field: "close" }, op: "gt", right: { kind: "const", value: 100 } }],
  exit: [{ id: "x", left: { kind: "price", field: "close" }, op: "lt", right: { kind: "const", value: 100 } }],
  stopLossPct: null,
  takeProfitPct: null,
  positionSizePct: 100,
  feeBps: 0,
  slippageBps: 0,
  interval: "1d",
};

describe("backtest engine", () => {
  it("fills the signal at the NEXT bar's open (no look-ahead)", () => {
    const c = candles([99, 101, 110, 120, 95, 90]);
    const r = runBacktest(c, base, { initialCapital: 1000 });
    expect(r.trades).toHaveLength(1);
    const t = r.trades[0]!;
    expect(t.entryTime).toBe(c[2]!.time); // signal on bar1 close → fill bar2 open
    expect(t.entryPrice).toBe(101); // bar2 open = prev close
    expect(t.exitTime).toBe(c[5]!.time); // exit signal on bar4 close → bar5 open (95)
    expect(t.exitPrice).toBe(95);
    expect(t.exitReason).toBe("signal");
    expect(r.metrics.endEquity).toBeCloseTo(1000 * (95 / 101));
  });

  it("applies fees and slippage on both sides", () => {
    const c = candles([99, 101, 110, 120, 95, 90]);
    const r = runBacktest(c, { ...base, feeBps: 10, slippageBps: 5 }, { initialCapital: 1000 });
    const noCost = runBacktest(c, base, { initialCapital: 1000 });
    expect(r.metrics.endEquity).toBeLessThan(noCost.metrics.endEquity);
    expect(r.metrics.totalFees).toBeGreaterThan(0);
    expect(r.trades[0]!.entryPrice).toBeCloseTo(101 * 1.0005);
  });

  it("hits the stop intrabar and fills at the stop level", () => {
    const c = candles([99, 101, 104, 103, 102, 101], { wick: 3 });
    const r = runBacktest(c, { ...base, exit: [], stopLossPct: 2 }, { initialCapital: 1000 });
    const t = r.trades[0]!;
    expect(t.exitReason).toBe("stop");
    expect(t.exitPrice).toBeCloseTo(101 * 0.98);
  });

  it("fills a gapped-through stop at the open, not the stop price", () => {
    const closes = [99, 101, 102, 80, 81];
    const c = candles(closes, { gapOpen: (i, prev) => (i === 3 ? 82 : prev) });
    const r = runBacktest(c, { ...base, exit: [], stopLossPct: 5 }, { initialCapital: 1000 });
    expect(r.trades[0]!.exitReason).toBe("stop");
    expect(r.trades[0]!.exitPrice).toBe(82);
  });

  it("takes profit at the target", () => {
    const c = candles([99, 101, 103, 112, 113], { wick: 0 });
    const r = runBacktest(c, { ...base, exit: [], takeProfitPct: 10 }, { initialCapital: 1000 });
    expect(r.trades[0]!.exitReason).toBe("target");
    expect(r.trades[0]!.exitPrice).toBeCloseTo(111.1);
  });

  it("closes an open position at the end of data and reports metrics", () => {
    const c = candles([99, 101, 105, 110, 120]);
    const r = runBacktest(c, { ...base, exit: [] }, { initialCapital: 1000 });
    expect(r.trades[0]!.exitReason).toBe("end");
    expect(r.metrics.trades).toBe(1);
    expect(r.metrics.winRate).toBe(1);
    expect(r.metrics.maxDrawdown).toBe(0);
    expect(r.metrics.totalReturn).toBeCloseTo(120 / 101 - 1);
    expect(r.metrics.cagr).toBeGreaterThan(r.metrics.totalReturn); // < 1 year of data
    expect(r.metrics.buyHoldReturn).toBeCloseTo(120 / 99 - 1);
    expect(r.equity).toHaveLength(c.length);
  });

  it("computes Sharpe = mean/std × √barsPerYear and max drawdown from the equity curve", () => {
    const c = candles([99, 101, 120, 90, 130, 125]);
    const r = runBacktest(c, { ...base, exit: [] }, { initialCapital: 1000 });
    const eq = r.equity.map((e) => e.equity);
    const rets = eq.slice(1).map((v, i) => v / eq[i]! - 1);
    const m = rets.reduce((a, b) => a + b, 0) / rets.length;
    const sd = Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / (rets.length - 1));
    expect(r.metrics.sharpe).toBeCloseTo((m / sd) * Math.sqrt(365), 6);
    expect(r.metrics.maxDrawdown).toBeCloseTo(0.25, 6);
  });

  it("supports cross conditions and indicator warm-up", () => {
    const closes = [...Array(30).fill(100), ...Array.from({ length: 30 }, (_, i) => 100 + i * 2), ...Array.from({ length: 30 }, (_, i) => 160 - i * 3)];
    const c = candles(closes);
    const r = runBacktest(
      c,
      {
        ...base,
        entry: [{ id: "e", left: { kind: "ema", period: 5 }, op: "crossAbove", right: { kind: "sma", period: 20 } }],
        exit: [{ id: "x", left: { kind: "ema", period: 5 }, op: "crossBelow", right: { kind: "sma", period: 20 } }],
      },
      { initialCapital: 1000 },
    );
    expect(r.trades.length).toBeGreaterThanOrEqual(1);
    expect(r.trades[0]!.entryTime).toBeGreaterThan(c[30]!.time);
  });

  it("rejects a strategy without entry rules", () => {
    expect(() => runBacktest(candles([1, 2, 3]), { ...base, entry: [] }, { initialCapital: 1 })).toThrow();
  });
});
