import type { Instrument } from "@/lib/brokers/types";
import type { Candle, Interval } from "@/lib/market/types";
import { MCX_UNDERLYINGS, BSE_WATCH, NSE_WATCH } from "@/lib/brokers/universe";

export type IndiaExchange = "NSE" | "BSE" | "MCX";
export type IndiaProvider = "angel" | "kite";

/** Symbols offered in the strategy builder (names only; prices always come from the broker). */
export function indiaSymbols(exchange: IndiaExchange): string[] {
  if (exchange === "MCX") return [...MCX_UNDERLYINGS];
  const list = exchange === "NSE" ? NSE_WATCH : BSE_WATCH;
  return list.map((x) => x.slice(x.indexOf(":") + 1));
}

/** Broker-native intervals (same names on Angel One and Kite routes). */
const NATIVE: Partial<Record<Interval, string>> = {
  "1m": "minute",
  "3m": "3minute",
  "5m": "5minute",
  "10m": "10minute",
  "15m": "15minute",
  "30m": "30minute",
  "1h": "60minute",
  "1d": "day",
};

/** Timeframes built from real broker bars: base interval and how bars are grouped. */
export const DERIVED: Partial<Record<Interval, { base: Interval; group: "hours2" | "hours4" | "week" | "month" }>> = {
  "2h": { base: "1h", group: "hours2" },
  "4h": { base: "1h", group: "hours4" },
  "1w": { base: "1d", group: "week" },
  "1M": { base: "1d", group: "month" },
};

/** Max calendar days per request that both Angel One and Kite accept. */
const MAX_DAYS: Record<string, number> = {
  minute: 30,
  "3minute": 60,
  "5minute": 100,
  "10minute": 100,
  "15minute": 200,
  "30minute": 200,
  "60minute": 400,
  day: 2000,
};

const MINUTES: Partial<Record<Interval, number>> = { "1m": 1, "3m": 3, "5m": 5, "10m": 10, "15m": 15, "30m": 30, "1h": 60 };

export function isDerivedIndiaInterval(i: Interval): boolean {
  return i in DERIVED;
}

/** Plan the broker request for `bars` bars of `interval`: native broker interval and calendar days (capped). */
export function planIndiaRequest(interval: Interval, bars: number): { brokerInterval: string; days: number; capped: boolean } {
  const derived = DERIVED[interval];
  const base = derived?.base ?? interval;
  const brokerInterval = NATIVE[base];
  if (!brokerInterval) throw new Error(`${interval} bars are not available for Indian markets.`);
  let sessions: number;
  if (derived?.group === "week") sessions = bars * 5;
  else if (derived?.group === "month") sessions = bars * 21;
  else if (base === "1d") sessions = bars;
  else {
    const perSession = Math.ceil(375 / MINUTES[base]!) / (derived?.group === "hours2" ? 2 : derived?.group === "hours4" ? 4 : 1);
    sessions = Math.ceil(bars / Math.max(perSession, 1));
  }
  const want = Math.ceil((sessions * 365) / 248) + 7;
  const max = MAX_DAYS[brokerInterval]!;
  return { brokerInterval, days: Math.min(Math.max(want, 1), max), capped: want > max };
}

const IST = 330 * 60;

/**
 * Group real bars into larger ones, in IST. Intraday groups are counted from each day's first bar
 * (09:15 for NSE/BSE, 09:00 for MCX), so a bar never spans two sessions; weeks start Monday.
 */
export function aggregateCandles(candles: readonly Candle[], group: "hours2" | "hours4" | "week" | "month"): Candle[] {
  const dayStart = new Map<string, number>();
  const key = (t: number): string => {
    const d = new Date((t + IST) * 1000);
    const day = d.toISOString().slice(0, 10);
    if (group === "month") return day.slice(0, 7);
    if (group === "week") {
      const dow = (d.getUTCDay() + 6) % 7;
      return new Date(d.getTime() - dow * 86400_000).toISOString().slice(0, 10);
    }
    if (!dayStart.has(day)) dayStart.set(day, t);
    const size = (group === "hours2" ? 2 : 4) * 3600;
    return `${day}#${Math.floor((t - dayStart.get(day)!) / size)}`;
  };
  const out: Candle[] = [];
  let cur: Candle | null = null;
  let curKey = "";
  for (const c of candles) {
    const k = key(c.time);
    if (!cur || k !== curKey) {
      if (cur) out.push(cur);
      cur = { ...c };
      curKey = k;
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
      cur.volume += c.volume;
    }
  }
  if (cur) out.push(cur);
  return out;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message: string; code: string } };
  if (!res.ok) {
    const e = new Error(body.error?.message ?? `HTTP ${res.status}`) as Error & { code?: string };
    e.code = body.error?.code ?? `http_${res.status}`;
    throw e;
  }
  return body;
}

/** Resolve a builder symbol to the broker instrument (MCX underlying → current front-month future). */
export async function resolveIndiaInstrument(provider: IndiaProvider, exchange: IndiaExchange, symbol: string): Promise<Instrument> {
  const q = new URLSearchParams({ exchange });
  const isUnderlying = exchange === "MCX" && (MCX_UNDERLYINGS as readonly string[]).includes(symbol.toUpperCase());
  if (isUnderlying) q.set("underlyings", symbol);
  else q.set("symbols", symbol);
  const { instruments } = await getJson<{ instruments: Instrument[] }>(`/api/broker/${provider}/instruments?${q}`);
  const inst = instruments[0];
  if (!inst) throw new Error(`${exchange}:${symbol} was not found in the broker's instrument list.`);
  return inst;
}

/** Real candles for a known instrument token, any timeframe. The most recent `bars` bars, oldest first. */
export async function fetchIndiaCandles(
  provider: IndiaProvider,
  exchange: IndiaExchange,
  token: number,
  interval: Interval,
  bars: number,
): Promise<{ candles: Candle[]; days: number; capped: boolean }> {
  const plan = planIndiaRequest(interval, bars);
  const q = new URLSearchParams({ token: String(token), interval: plan.brokerInterval, days: String(plan.days) });
  if (provider === "angel") q.set("exchange", exchange);
  const { candles } = await getJson<{ candles: Candle[] }>(`/api/broker/${provider}/historical?${q}`);
  let sorted = [...candles].sort((a, b) => a.time - b.time);
  const d = DERIVED[interval];
  if (d) sorted = aggregateCandles(sorted, d.group);
  return { candles: sorted.slice(-bars), days: plan.days, capped: plan.capped };
}

/** Resolve the symbol, then fetch its candles. */
export async function fetchIndiaHistory(
  provider: IndiaProvider,
  exchange: IndiaExchange,
  symbol: string,
  interval: Interval,
  bars: number,
): Promise<{ candles: Candle[]; instrument: Instrument; days: number; capped: boolean }> {
  const instrument = await resolveIndiaInstrument(provider, exchange, symbol);
  const got = await fetchIndiaCandles(provider, exchange, instrument.token, interval, bars);
  return { ...got, instrument };
}
