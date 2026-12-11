import { describe, expect, it } from "vitest";
import { angelDate, angelTokenExpiry, buildIndex, frontMonth, parseAngelExpiry, parseAngelTime, toInstrument, type AngelScrip } from "@/lib/brokers/angel-scrip";

const row = (p: Partial<AngelScrip>): AngelScrip => ({ token: "1", symbol: "X", name: "X", expiry: "", strike: "-1.000000", lotsize: "1", instrumenttype: "", exch_seg: "NSE", tick_size: "5.000000", ...p });

const ROWS: AngelScrip[] = [
  row({ token: "99926000", symbol: "Nifty 50", name: "NIFTY", instrumenttype: "AMXIDX", tick_size: "0.000000" }),
  row({ token: "2885", symbol: "RELIANCE-EQ", name: "RELIANCE", tick_size: "10.000000" }),
  row({ token: "500325", symbol: "RELIANCE", name: "RELIANCE", exch_seg: "BSE" }),
  row({ token: "99919000", symbol: "SENSEX", name: "SENSEX", exch_seg: "BSE", instrumenttype: "AMXIDX" }),
  row({ token: "1", symbol: "GOLD05FEB27FUT", name: "GOLD", exch_seg: "MCX", instrumenttype: "FUTCOM", expiry: "05FEB2027", tick_size: "100.000000" }),
  row({ token: "2", symbol: "GOLD05DEC26FUT", name: "GOLD", exch_seg: "MCX", instrumenttype: "FUTCOM", expiry: "05DEC2026" }),
  row({ token: "3", symbol: "GOLD05APR27FUT", name: "GOLD", exch_seg: "MCX", instrumenttype: "FUTCOM", expiry: "05APR2027" }),
  row({ token: "4", symbol: "GOLD27JAN27C150000", name: "GOLD", exch_seg: "MCX", instrumenttype: "OPTFUT", expiry: "27JAN2027" }),
  row({ token: "5", symbol: "NIFTY30DEC26FUT", name: "NIFTY", exch_seg: "NFO", instrumenttype: "FUTIDX", expiry: "30DEC2026" }),
];

describe("Angel One instrument master", () => {
  const idx = buildIndex(ROWS);

  it("maps Kite-style NSE names to -EQ scrips and keeps indices", () => {
    expect(idx.bySymbol.get("NSE:RELIANCE")?.token).toBe("2885");
    expect(idx.bySymbol.get("NSE:NIFTY 50")?.token).toBe("99926000");
  });

  it("maps BSE names and indices", () => {
    expect(idx.bySymbol.get("BSE:RELIANCE")?.token).toBe("500325");
    expect(idx.bySymbol.get("BSE:SENSEX")?.token).toBe("99919000");
  });

  it("drops options and other segments", () => {
    expect(idx.bySymbol.has("MCX:GOLD27JAN27C150000")).toBe(false);
    expect(idx.bySymbol.has("NFO:NIFTY30DEC26FUT")).toBe(false);
  });

  it("picks the nearest unexpired MCX future", () => {
    expect(frontMonth(idx, "gold", "2026-12-12")?.symbol).toBe("GOLD05FEB27FUT");
    expect(frontMonth(idx, "GOLD", "2026-12-05")?.symbol).toBe("GOLD05DEC26FUT");
    expect(frontMonth(idx, "SILVER", "2026-12-12")).toBeNull();
  });

  it("converts paise tick sizes to rupees", () => {
    expect(toInstrument(ROWS[1]!).tickSize).toBe(0.1);
    expect(toInstrument(ROWS[4]!).tickSize).toBe(1);
    expect(toInstrument(ROWS[4]!).instrumentType).toBe("FUT");
    expect(toInstrument(ROWS[4]!).expiry).toBe("2027-02-05");
  });
});

describe("Angel One time helpers", () => {
  it("parses expiries", () => {
    expect(parseAngelExpiry("04JUN2027")).toBe("2027-06-04");
    expect(parseAngelExpiry("")).toBeNull();
  });

  it("parses exchange feed time as IST", () => {
    expect(parseAngelTime("21-Jun-2023 10:46:10")).toBe("2023-06-21T05:16:10.000Z");
    expect(parseAngelTime(undefined)).toBeNull();
  });

  it("formats request dates in IST", () => {
    expect(angelDate(new Date("2026-12-11T21:30:00Z"))).toBe("2026-12-12 03:00");
  });

  it("expires sessions at the next IST midnight", () => {
    const now = Date.parse("2026-12-11T21:30:00Z"); // 03:00 IST on 12 Dec
    expect(new Date(angelTokenExpiry(now)).toISOString()).toBe("2026-12-12T18:30:00.000Z");
  });
});
