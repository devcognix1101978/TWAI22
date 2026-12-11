import { describe, expect, it } from "vitest";
import {
  decimalsFromTick, formatAge, formatDateTime, formatINR, formatPercent, formatPrice, formatSigned, formatTime, roundToTick, zonedParts,
} from "@/lib/format";
import { parseSymbolId, toSymbolId } from "@/lib/market/types";

describe("tick precision", () => {
  it("derives decimals from Binance tick strings and numbers", () => {
    expect(decimalsFromTick("0.01000000")).toBe(2);
    expect(decimalsFromTick("0.00010000")).toBe(4);
    expect(decimalsFromTick("1.00000000")).toBe(0);
    expect(decimalsFromTick(0.05)).toBe(2);
    expect(decimalsFromTick(1e-8)).toBe(8);
  });
  it("rounds to the nearest tick", () => {
    expect(roundToTick(101.23, 0.05)).toBe(101.25);
    expect(roundToTick(1.23456, 0.0001)).toBe(1.2346);
  });
});

describe("numbers", () => {
  it("formats prices with fixed decimals and a dash for missing", () => {
    expect(formatPrice(46651.9, 2)).toBe("46,651.90");
    expect(formatPrice(null)).toBe("—");
    expect(formatPrice(NaN)).toBe("—");
  });
  it("uses Indian grouping for INR", () => {
    expect(formatINR(12345678.9)).toBe("1,23,45,678.90");
  });
  it("signs percentages with a true minus sign", () => {
    expect(formatPercent(0.0123)).toBe("+1.23%");
    expect(formatPercent(-0.05)).toBe("−5.00%");
    expect(formatPercent(0)).toBe("0.00%");
    expect(formatSigned(-3.5)).toBe("−3.50");
    expect(formatSigned(2)).toBe("+2.00");
  });
});

describe("time", () => {
  const ts = Date.UTC(2026, 11, 11, 20, 0, 5); // 11 Dec 2026 20:00:05 UTC
  it("renders with an explicit zone label (IST default)", () => {
    expect(formatTime(ts)).toBe("01:30:05 IST");
    expect(formatTime(ts, "UTC")).toBe("20:00:05 UTC");
    expect(formatDateTime(ts, "Asia/Kolkata")).toBe("12 Dec 2026, 01:30 IST");
  });
  it("zonedParts gives wall-clock fields", () => {
    const p = zonedParts(ts, "America/New_York");
    expect(p.hour).toBe(15);
    expect(p.weekday).toBe("Fri");
  });
  it("formats ages", () => {
    expect(formatAge(400)).toBe("now");
    expect(formatAge(4_200)).toBe("4s");
    expect(formatAge(190_000)).toBe("3m 10s");
    expect(formatAge(3 * 86400_000)).toBe("3d");
    expect(formatAge(null)).toBe("—");
  });
});

describe("symbol ids", () => {
  it("round-trips venue-symbol ids including special characters", () => {
    const id = toSymbolId({ venue: "nse", symbol: "M&M" });
    expect(parseSymbolId(id)).toEqual({ venue: "nse", symbol: "M&M" });
    expect(parseSymbolId("crypto-BTCUSDT")).toEqual({ venue: "crypto", symbol: "BTCUSDT" });
    expect(parseSymbolId("bogus-X")).toBeNull();
  });
});
