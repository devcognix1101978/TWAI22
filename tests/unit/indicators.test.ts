import { describe, expect, it } from "vitest";
import {
  atr, bollinger, correlation, drawdownSeries, ema, histogram, macd, maxDrawdown, pctReturns, rsi, sma, stdev,
} from "@/lib/indicators";

const close = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.0, 46.03, 46.41, 46.22, 45.64];

describe("sma", () => {
  it("averages a rolling window and pads warm-up with NaN", () => {
    const out = sma([1, 2, 3, 4, 5], 3);
    expect(out.slice(0, 2).every(Number.isNaN)).toBe(true);
    expect(out.slice(2)).toEqual([2, 3, 4]);
  });
});

describe("ema", () => {
  it("is seeded with the SMA and follows k = 2/(n+1)", () => {
    const out = ema([1, 2, 3, 4, 5, 6], 3);
    expect(out[2]).toBeCloseTo(2);
    expect(out[3]).toBeCloseTo(3); // 4*0.5 + 2*0.5
    expect(out[5]).toBeCloseTo(5);
  });
  it("returns all NaN when input shorter than period", () => {
    expect(ema([1, 2], 5).every(Number.isNaN)).toBe(true);
  });
});

describe("rsi (Wilder)", () => {
  it("matches the classic Wilder worked example (70.46 on the 2-dp input series)", () => {
    const r = rsi(close, 14);
    expect(r[13]).toBeNaN();
    expect(r[14]).toBeCloseTo(70.464, 3);
  });
  it("is 100 for a strictly rising series and bounded 0..100", () => {
    const up = Array.from({ length: 30 }, (_, i) => 100 + i);
    expect(rsi(up, 14)[20]).toBe(100);
    for (const v of rsi(close, 5)) if (Number.isFinite(v)) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe("macd", () => {
  it("hist = line − signal and signal starts after slow+signal−2 bars", () => {
    const xs = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 5 + i * 0.1);
    const m = macd(xs, 12, 26, 9);
    expect(Number.isNaN(m.signal[32])).toBe(true);
    expect(Number.isFinite(m.signal[33]!)).toBe(true);
    expect(m.hist[40]).toBeCloseTo(m.line[40]! - m.signal[40]!);
  });
});

describe("bollinger / std", () => {
  it("bands are symmetric around the SMA", () => {
    const b = bollinger(close, 5, 2);
    const i = 10;
    expect(b.upper[i]! - b.mid[i]!).toBeCloseTo(b.mid[i]! - b.lower[i]!);
  });
  it("sample stdev", () => {
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
  });
});

describe("atr", () => {
  it("is positive once warmed up", () => {
    const h = close.map((c) => c + 0.5);
    const l = close.map((c) => c - 0.5);
    const a = atr(h, l, close, 5);
    expect(a[4]).toBeNaN();
    expect(a[5]!).toBeGreaterThan(0);
  });
});

describe("returns, drawdown, correlation, histogram", () => {
  it("pctReturns", () => {
    expect(pctReturns([100, 110, 99])).toEqual([0.10000000000000009, -0.09999999999999998]);
  });
  it("maxDrawdown finds the deepest peak-to-trough", () => {
    const r = maxDrawdown([100, 120, 90, 130, 104]);
    expect(r.maxDrawdown).toBeCloseTo(0.25);
    expect(r.peakIndex).toBe(1);
    expect(r.troughIndex).toBe(2);
    expect(drawdownSeries([100, 120, 90])[2]).toBeCloseTo(-0.25);
  });
  it("correlation of a series with itself is 1 and with its negation −1", () => {
    const a = [1, 3, 2, 5, 4];
    expect(correlation(a, a)).toBeCloseTo(1);
    expect(correlation(a, a.map((x) => -x))).toBeCloseTo(-1);
  });
  it("histogram counts every finite value", () => {
    const h = histogram([1, 2, 3, 4, NaN], 2);
    expect(h.reduce((s, b) => s + b.count, 0)).toBe(4);
  });
});
