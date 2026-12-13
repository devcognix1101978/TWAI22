import { describe, expect, it } from "vitest";
import type { BrokerQuote } from "@/lib/brokers/types";
import type { Candle } from "@/lib/market/types";
import { submitOrder } from "@/lib/paper/engine";
import { parseExchangeTime, checkBracket, closedBars, createIndiaPaperState, decideSignal, entryQty, indiaLivePrice, isSessionOpen, isTradableIndia } from "@/lib/paper/india";
import type { Condition } from "@/lib/strategy/types";

const ist = (iso: string) => new Date(`${iso}+05:30`).getTime();
const quote = (lastPrice: number, lastTradeTime: string | null): BrokerQuote => ({
  instrument: "NSE:RELIANCE", token: 2885, lastPrice, open: 0, high: 0, low: 0, close: 0, change: 0, volume: null, lastTradeTime, timestamp: null, depth: null, oi: null,
});

describe("India session and quote freshness", () => {
  it("knows the NSE/BSE regular session", () => {
    expect(isSessionOpen(ist("2026-12-14T09:14:59"))).toBe(false); // Monday pre-open
    expect(isSessionOpen(ist("2026-12-14T09:15:00"))).toBe(true);
    expect(isSessionOpen(ist("2026-12-14T15:29:59"))).toBe(true);
    expect(isSessionOpen(ist("2026-12-14T15:30:00"))).toBe(false);
    expect(isSessionOpen(ist("2026-12-13T11:00:00"))).toBe(false); // Sunday
  });

  it("treats a quote as live only in session with a recent trade", () => {
    const at = ist("2026-12-14T10:00:00");
    expect(indiaLivePrice(quote(1300, new Date(at - 5_000).toISOString()), at)).toEqual({ price: 1300, ts: at });
    const old = indiaLivePrice(quote(1300, new Date(at - 10 * 60_000).toISOString()), at)!;
    expect(old.ts).toBe(at - 10 * 60_000);
    const weekend = ist("2026-12-13T10:00:00");
    expect(indiaLivePrice(quote(1300, new Date(weekend - 1000).toISOString()), weekend)!.ts).toBe(weekend - 1000);
    expect(indiaLivePrice(undefined, at)).toBeNull();
  });

  it("rejects market orders on a closed market and fills them in session", () => {
    const s0 = createIndiaPaperState();
    const sun = ist("2026-12-13T11:00:00");
    const closed = submitOrder(s0, { id: "a", symbol: "NSE:RELIANCE", side: "buy", type: "market", qty: 10 }, indiaLivePrice(quote(1300, new Date(ist("2026-12-11T15:29:00")).toISOString()), sun), sun);
    expect(closed.orders[0]!.status).toBe("rejected");
    const mon = ist("2026-12-14T10:00:00");
    const open = submitOrder(s0, { id: "b", symbol: "NSE:RELIANCE", side: "buy", type: "market", qty: 10 }, indiaLivePrice(quote(1300, new Date(mon - 1000).toISOString()), mon), mon);
    expect(open.orders[0]!.status).toBe("filled");
    expect(open.cash).toBeLessThan(1_000_000 - 13_000);
  });

  it("reads Kite's zone-less IST timestamps", () => {
    expect(parseExchangeTime("2026-12-14 10:00:00")).toBe(ist("2026-12-14T10:00:00"));
    expect(parseExchangeTime("2026-12-14T04:30:00.000Z")).toBe(ist("2026-12-14T10:00:00"));
    expect(Number.isNaN(parseExchangeTime(null))).toBe(true);
  });

  it("trades stocks directly and indices/MCX through futures", () => {
    expect(isTradableIndia("NSE", "NIFTY 50")).toBe(true);
    expect(isTradableIndia("BSE", "SENSEX")).toBe(true);
    expect(isTradableIndia("MCX", "GOLD")).toBe(true);
    expect(isTradableIndia("MCX", "ALUMINIUM")).toBe(false);
    expect(isTradableIndia("NSE", "RELIANCE")).toBe(true);
  });
});

describe("strategy runner decisions", () => {
  const mk = (closes: number[], start: number, step: number): Candle[] => closes.map((c, i) => ({ time: start + i * step, open: c, high: c, low: c, close: c, volume: 1 }));

  it("drops the forming bar", () => {
    const start = Math.floor(ist("2026-12-14T09:15:00") / 1000);
    const bars = mk([1, 2, 3], start, 900);
    expect(closedBars(bars, "15m", ist("2026-12-14T09:50:00"))).toHaveLength(2);
    const daily = mk([1, 2], Math.floor(ist("2026-12-11T00:00:00") / 1000), 3 * 86400);
    expect(closedBars(daily, "1d", ist("2026-12-14T12:00:00"))).toHaveLength(1); // Monday's bar still forming
    expect(closedBars(daily, "1d", ist("2026-12-14T15:31:00"))).toHaveLength(2);
  });

  it("fires entry on a close crossing above a constant, exit on crossing below", () => {
    const entry: Condition[] = [{ id: "e", left: { kind: "price", field: "close" }, op: "crossAbove", right: { kind: "const", value: 100 } }];
    const exit: Condition[] = [{ id: "x", left: { kind: "price", field: "close" }, op: "crossBelow", right: { kind: "const", value: 100 } }];
    expect(decideSignal({ entry, exit }, mk([98, 99, 101], 0, 60), false)).toBe("buy");
    expect(decideSignal({ entry, exit }, mk([98, 99, 101], 0, 60), true)).toBeNull();
    expect(decideSignal({ entry, exit }, mk([102, 101, 99], 0, 60), true)).toBe("sell");
  });

  it("applies stop-loss / take-profit and sizes whole shares", () => {
    expect(checkBracket({ stopLossPct: 1, takeProfitPct: 2 }, 100, 98.9)).toBe("stop");
    expect(checkBracket({ stopLossPct: 1, takeProfitPct: 2 }, 100, 102)).toBe("target");
    expect(checkBracket({ stopLossPct: 1, takeProfitPct: 2 }, 100, 100.5)).toBeNull();
    expect(entryQty(1_000_000, 1_000_000, 10, 1300, 3)).toBe(76);
    expect(entryQty(1_000_000, 50_000, 100, 1300, 3)).toBe(38);
  });
});
