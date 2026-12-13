import { describe, expect, it } from "vitest";
import { calendarPublished, mcxCloseMinutes, sessionStatus, usDstOn } from "@/lib/market/calendar";
import { futurePointValue, marginLooksRight, MCX_SPECS, paperSpec } from "@/lib/paper/contracts";
import { createIndiaPaperState, entryQty } from "@/lib/paper/india";
import { submitOrder, valuePortfolio } from "@/lib/paper/engine";

const ist = (iso: string) => new Date(`${iso}+05:30`).getTime();

describe("exchange calendars", () => {
  it("closes NSE/BSE on published holidays", () => {
    expect(sessionStatus("equity", ist("2026-12-25T11:00:00"))).toMatchObject({ open: false, label: "Holiday: Christmas" });
    expect(sessionStatus("equity", ist("2026-12-24T11:00:00")).open).toBe(true);
    expect(sessionStatus("equity", ist("2026-11-24T11:00:00")).open).toBe(false);
  });

  it("handles MCX morning/evening sessions and the US-DST close", () => {
    expect(usDstOn("2026-12-14")).toBe(false);
    expect(usDstOn("2026-07-01")).toBe(true);
    expect(mcxCloseMinutes("2026-12-14")).toBe(23 * 60 + 55);
    expect(sessionStatus("mcx", ist("2026-12-14T23:50:00")).open).toBe(true);
    expect(sessionStatus("mcx", ist("2026-07-01T23:45:00")).open).toBe(false);
    // Guru Nanak Jayanti 2026: morning closed, evening open
    expect(sessionStatus("mcx", ist("2026-11-24T11:00:00")).open).toBe(false);
    expect(sessionStatus("mcx", ist("2026-11-24T18:00:00")).open).toBe(true);
    expect(sessionStatus("mcx", ist("2026-12-25T18:00:00")).open).toBe(false);
    expect(sessionStatus("mcx", ist("2026-12-13T11:00:00")).label).toBe("Weekend");
  });

  it("knows which years are published", () => {
    expect(calendarPublished("equity", 2026)).toBe(true);
    expect(calendarPublished("equity", 2027)).toBe(false);
    expect(sessionStatus("equity", ist("2027-01-04T10:00:00")).calendarKnown).toBe(false);
  });
});

describe("futures paper trading", () => {
  it("maps indices and MCX to futures", () => {
    expect(paperSpec("NSE", "NIFTY 50")).toMatchObject({ kind: "future", spec: { exchange: "NFO", underlying: "NIFTY" } });
    expect(paperSpec("BSE", "SENSEX")).toMatchObject({ kind: "future", spec: { exchange: "BFO" } });
    expect(paperSpec("NSE", "INFY")).toEqual({ kind: "equity" });
  });

  it("uses lot size for index futures and MCX specs for commodities, refusing spec drift", () => {
    expect(futurePointValue({ exchange: "NFO", underlying: "NIFTY" }, { lotSize: 65, tradingsymbol: "NIFTY29DEC26FUT" })).toEqual({ value: 65 });
    expect(futurePointValue(MCX_SPECS.GOLD!, { lotSize: 1, tradingsymbol: "GOLD05FEB27FUT" })).toEqual({ value: 100 });
    expect(futurePointValue(MCX_SPECS.ZINC!, { lotSize: 5, tradingsymbol: "ZINC31DEC26FUT" })).toEqual({ value: 5000 });
    expect("error" in futurePointValue(MCX_SPECS.GOLDM!, { lotSize: 10, tradingsymbol: "GOLDM05JAN27FUT" })).toBe(true);
  });

  it("rejects margins that don't fit the contract value", () => {
    expect(marginLooksRight(200_000, 26_000, 65)).toBe(true); // ~11.8% of ₹16.9L
    expect(marginLooksRight(2_000, 26_000, 65)).toBe(false);
    expect(marginLooksRight(5_000_000, 26_000, 65)).toBe(false);
  });

  it("blocks margin, books P&L with the point value and releases margin on exit", () => {
    const s0 = createIndiaPaperState(1_000_000);
    const t = ist("2026-12-14T10:00:00");
    const buy = submitOrder(s0, { id: "b", symbol: "NFO:NIFTY29DEC26FUT", side: "buy", type: "market", qty: 1, multiplier: 65, marginPerUnit: 200_000 }, { price: 26_000, ts: t }, t);
    expect(buy.orders[0]!.status).toBe("filled");
    const pos = buy.positions["NFO:NIFTY29DEC26FUT"]!;
    expect(pos.margin).toBe(200_000);
    expect(buy.cash).toBeCloseTo(1_000_000 - 200_000 - 26_000 * 1.0002 * 65 * 0.0003, 0);
    const v = valuePortfolio(buy, { "NFO:NIFTY29DEC26FUT": { price: 26_100 * 1.0002, ts: t } }, t);
    expect(v.unrealizedPnl).toBeCloseTo(100 * 1.0002 * 65, 0);
    const sell = submitOrder(buy, { id: "s", symbol: "NFO:NIFTY29DEC26FUT", side: "sell", type: "market", qty: 1, multiplier: 65 }, { price: 26_100, ts: t }, t);
    expect(sell.positions["NFO:NIFTY29DEC26FUT"]!.qty).toBe(0);
    expect(sell.positions["NFO:NIFTY29DEC26FUT"]!.margin).toBe(0);
    const fill = sell.fills[0]!;
    expect(sell.cash).toBeCloseTo(buy.cash + 200_000 + fill.realizedPnl, 2);
  });

  it("sizes futures entries in lots by margin", () => {
    expect(entryQty(1_000_000, 1_000_000, 50, 26_000, 3, { marginPerLot: 200_000, pointValue: 65 })).toBe(2);
    expect(entryQty(1_000_000, 150_000, 100, 26_000, 3, { marginPerLot: 200_000, pointValue: 65 })).toBe(0);
  });
});
