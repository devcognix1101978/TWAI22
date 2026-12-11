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

export type Interval = "1m" | "3m" | "5m" | "10m" | "15m" | "30m" | "1h" | "2h" | "4h" | "1d" | "1w" | "1M";

/** Every timeframe the app knows. `1M` is one calendar month (Binance's id); its label is "1Mo" to avoid confusion with 1m. */
export const INTERVALS: { id: Interval; label: string; seconds: number }[] = [
  { id: "1m", label: "1m", seconds: 60 },
  { id: "3m", label: "3m", seconds: 180 },
  { id: "5m", label: "5m", seconds: 300 },
  { id: "10m", label: "10m", seconds: 600 },
  { id: "15m", label: "15m", seconds: 900 },
  { id: "30m", label: "30m", seconds: 1800 },
  { id: "1h", label: "1H", seconds: 3600 },
  { id: "2h", label: "2H", seconds: 7200 },
  { id: "4h", label: "4H", seconds: 14400 },
  { id: "1d", label: "1D", seconds: 86400 },
  { id: "1w", label: "1W", seconds: 604800 },
  { id: "1M", label: "1Mo", seconds: 2629800 },
];

/** Binance spot klines: every timeframe except 10m, which Binance does not publish. */
export const CRYPTO_INTERVALS: Interval[] = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w", "1M"];

/**
 * India brokers (Angel One / Kite): 1m, 3m, 5m, 10m, 15m, 30m, 1H, 1D come straight from the broker;
 * 2H/4H are built from the broker's real 1H bars within each session, 1W/1Mo from its real daily bars.
 */
export const INDIA_INTERVALS: Interval[] = ["1m", "3m", "5m", "10m", "15m", "30m", "1h", "2h", "4h", "1d", "1w", "1M"];

export function intervalSeconds(i: Interval): number {
  return INTERVALS.find((x) => x.id === i)?.seconds ?? 86400;
}

export function intervalLabel(i: Interval): string {
  return INTERVALS.find((x) => x.id === i)?.label ?? i;
}

export function intervalOptions(ids: readonly Interval[]): { value: Interval; label: string }[] {
  return INTERVALS.filter((x) => ids.includes(x.id)).map((x) => ({ value: x.id, label: x.label }));
}

/** True for bars shorter than a day (charts show time of day). */
export function isIntraday(i: Interval): boolean {
  return intervalSeconds(i) < 86400;
}

/** Bars per year for annualisation. Crypto trades 24/7/365. */
export function barsPerYear(i: Interval, venue: Venue = "crypto"): number {
  if (i === "1w") return 52;
  if (i === "1M") return 12;
  const sec = intervalSeconds(i);
  if (venue === "crypto") return (365 * 86400) / sec;
  if (venue === "fx") return i === "1d" ? 260 : (260 * 86400) / sec;
  // Indian markets: ~248 sessions/yr, 375 minutes/session (bars that straddle the close count as one).
  if (i === "1d") return 248;
  return 248 * Math.ceil((375 * 60) / sec);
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
