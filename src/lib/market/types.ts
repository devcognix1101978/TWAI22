/** A single OHLCV bar. `time` is the bar open in UTC seconds. */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Venue = "crypto" | "fx" | "nse" | "bse" | "mcx";

export type Interval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

export const INTERVALS: { id: Interval; label: string; seconds: number }[] = [
  { id: "1m", label: "1m", seconds: 60 },
  { id: "5m", label: "5m", seconds: 300 },
  { id: "15m", label: "15m", seconds: 900 },
  { id: "1h", label: "1H", seconds: 3600 },
  { id: "4h", label: "4H", seconds: 14400 },
  { id: "1d", label: "1D", seconds: 86400 },
];

export function intervalSeconds(i: Interval): number {
  return INTERVALS.find((x) => x.id === i)?.seconds ?? 86400;
}

/** Bars per year for annualisation. Crypto trades 24/7/365. */
export function barsPerYear(i: Interval, venue: Venue = "crypto"): number {
  const sec = intervalSeconds(i);
  if (venue === "crypto") return (365 * 86400) / sec;
  if (venue === "fx") return i === "1d" ? 260 : (260 * 86400) / sec;
  // Indian equities: ~248 sessions/yr, 375 minutes/session.
  if (i === "1d") return 248;
  return (248 * 375 * 60) / sec;
}

/** A routeable symbol id like "crypto-BTCUSDT", "fx-USDINR", "nse-INFY". */
export interface SymbolRef {
  venue: Venue;
  symbol: string;
}

export function toSymbolId(ref: SymbolRef): string {
  return `${ref.venue}-${encodeURIComponent(ref.symbol)}`;
}

export function parseSymbolId(id: string): SymbolRef | null {
  const decoded = decodeURIComponent(id);
  const i = decoded.indexOf("-");
  if (i <= 0) return null;
  const venue = decoded.slice(0, i) as Venue;
  const symbol = decoded.slice(i + 1);
  if (!["crypto", "fx", "nse", "bse", "mcx"].includes(venue) || !symbol) return null;
  return { venue, symbol };
}
