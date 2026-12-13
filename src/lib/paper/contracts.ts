/**
 * What each paper-tradable Indian symbol actually trades as.
 *  - NSE/BSE stocks: the cash equity, whole shares.
 *  - Indices (NIFTY 50, NIFTY BANK, SENSEX): can't be bought, so the current front-month index future
 *    (NFO NIFTY / BANKNIFTY, BFO SENSEX). Signals still use the index's own candles. ₹ per point per lot = lot size.
 *  - MCX commodities: the current front-month future. ₹ per point per lot comes from MCX contract
 *    specifications (lot vs price quotation), because the broker's lot field is in the exchange's quantity units.
 * Quantities for futures are in lots; margin per lot comes from the broker's margin calculator at order time.
 */
import type { Instrument } from "@/lib/brokers/types";

export type PaperKind = "equity" | "future";
export type FutureExchange = "NFO" | "BFO" | "MCX";

export interface FutureSpec {
  exchange: FutureExchange;
  underlying: string;
  /** Human contract description, e.g. "1 kg, quoted ₹ per 10 g". */
  lot?: string;
  /** MCX only: ₹ per 1-point move for one lot. Index futures use the broker's lot size instead. */
  pointValue?: number;
  /** MCX only: the broker's lot size expected for this contract (sanity check against spec drift). */
  brokerLot?: number;
}

/** Index → index future. Keys are "EXCHANGE:SYMBOL" as used by strategies and quotes. */
export const INDEX_FUTURES: Record<string, FutureSpec> = {
  "NSE:NIFTY 50": { exchange: "NFO", underlying: "NIFTY" },
  "NSE:NIFTY BANK": { exchange: "NFO", underlying: "BANKNIFTY" },
  "BSE:SENSEX": { exchange: "BFO", underlying: "SENSEX" },
};

/** MCX contract specifications (mcxindia.com product pages): lot size and price quotation. */
export const MCX_SPECS: Record<string, FutureSpec> = {
  GOLD: { exchange: "MCX", underlying: "GOLD", lot: "1 kg, quoted ₹ per 10 g", pointValue: 100, brokerLot: 1 },
  GOLDM: { exchange: "MCX", underlying: "GOLDM", lot: "100 g, quoted ₹ per 10 g", pointValue: 10, brokerLot: 100 },
  SILVER: { exchange: "MCX", underlying: "SILVER", lot: "30 kg, quoted ₹ per kg", pointValue: 30, brokerLot: 30 },
  SILVERM: { exchange: "MCX", underlying: "SILVERM", lot: "5 kg, quoted ₹ per kg", pointValue: 5, brokerLot: 5 },
  CRUDEOIL: { exchange: "MCX", underlying: "CRUDEOIL", lot: "100 barrels, quoted ₹ per barrel", pointValue: 100, brokerLot: 100 },
  NATURALGAS: { exchange: "MCX", underlying: "NATURALGAS", lot: "1,250 mmBtu, quoted ₹ per mmBtu", pointValue: 1250, brokerLot: 1250 },
  COPPER: { exchange: "MCX", underlying: "COPPER", lot: "2,500 kg, quoted ₹ per kg", pointValue: 2500, brokerLot: 2500 },
  ZINC: { exchange: "MCX", underlying: "ZINC", lot: "5 tonnes, quoted ₹ per kg", pointValue: 5000, brokerLot: 5 },
};

export const INDIA_INDEX_SYMBOLS = new Set(["NIFTY 50", "NIFTY BANK", "SENSEX"]);

/** How a strategy/ticket symbol trades on paper, or null if it can't be. */
export function paperSpec(exchange: string, symbol: string): { kind: "equity" } | { kind: "future"; spec: FutureSpec } | null {
  const ex = exchange.toUpperCase();
  const sym = symbol.toUpperCase();
  if (ex === "MCX") return MCX_SPECS[sym] ? { kind: "future", spec: MCX_SPECS[sym]! } : null;
  const idx = INDEX_FUTURES[`${ex}:${sym}`];
  if (idx) return { kind: "future", spec: idx };
  if ((ex === "NSE" || ex === "BSE") && !INDIA_INDEX_SYMBOLS.has(sym)) return { kind: "equity" };
  return null;
}

/** ₹ per point per lot for a resolved futures contract, or an error when the broker data disagrees with the spec. */
export function futurePointValue(spec: FutureSpec, inst: Pick<Instrument, "lotSize" | "tradingsymbol">): { value: number } | { error: string } {
  if (spec.exchange !== "MCX") {
    return inst.lotSize > 0 ? { value: inst.lotSize } : { error: `No lot size for ${inst.tradingsymbol}.` };
  }
  if (spec.brokerLot !== undefined && inst.lotSize !== spec.brokerLot) {
    return { error: `${inst.tradingsymbol}: broker lot ${inst.lotSize} doesn't match the MCX spec (${spec.lot}). Paper trading is paused for it until the spec is re-checked.` };
  }
  return { value: spec.pointValue! };
}

/**
 * Margin sanity check: exchange futures margins sit roughly between 3% and 40% of contract value.
 * Anything outside means a unit mismatch (lot vs quantity) and the order must not be simulated.
 */
export function marginLooksRight(marginPerLot: number, price: number, pointValue: number): boolean {
  const notional = price * pointValue;
  if (!(notional > 0) || !(marginPerLot > 0)) return false;
  const r = marginPerLot / notional;
  return r >= 0.03 && r <= 0.4;
}

/** Contract details kept with the paper account (persisted) so positions can be valued and squared off at expiry. */
export interface PaperContract {
  key: string; // "NFO:NIFTY29DEC26FUT"
  kind: PaperKind;
  exchange: string;
  tradingsymbol: string;
  token: number;
  underlying: string;
  expiry: string | null;
  /** Broker quantity units per lot (sent to the margin calculator). */
  brokerLot: number;
  /** ₹ per point per lot (1 for equities: per share). */
  pointValue: number;
  lot?: string;
}
