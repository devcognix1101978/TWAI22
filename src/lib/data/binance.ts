/**
 * Binance public market data (no API key). REST works from both browser and server.
 * data-api.binance.vision / data-stream.binance.vision are Binance's official
 * market-data-only endpoints and are reachable from regions where api.binance.com
 * returns HTTP 451; api.binance.com is kept as a fallback.
 */
import type { Candle, Interval } from "@/lib/market/types";
import { decimalsFromTick } from "@/lib/format";

export const BINANCE_REST_HOSTS = ["https://data-api.binance.vision", "https://api.binance.com"] as const;
export const BINANCE_WS_HOSTS = ["wss://data-stream.binance.vision", "wss://stream.binance.com:9443"] as const;

/** Default crypto watchlist (USDT spot pairs). */
export const CRYPTO_UNIVERSE = [
  "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT",
  "DOGEUSDT", "AVAXUSDT", "LINKUSDT", "DOTUSDT", "LTCUSDT", "TRXUSDT",
] as const;

/** Stablecoin FX proxies traded on Binance (crypto venue prices, not interbank FX). */
export const CRYPTO_FX_PAIRS = ["EURUSDT", "GBPUSDT"] as const;

let preferredRest = 0;

export class BinanceHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<{ data: T; host: string; rtt: number }> {
  let lastErr: unknown = null;
  for (let k = 0; k < BINANCE_REST_HOSTS.length; k++) {
    const idx = (preferredRest + k) % BINANCE_REST_HOSTS.length;
    const host = BINANCE_REST_HOSTS[idx]!;
    const t0 = performance.now();
    try {
      const res = await fetch(host + path, { signal, cache: "no-store" });
      if (!res.ok) {
        lastErr = new BinanceHttpError(`Binance ${res.status} on ${path}`, res.status);
        // 4xx other than geo-block/rate-limit are request errors: don't fail over.
        if (res.status === 400) throw lastErr;
        continue;
      }
      const data = (await res.json()) as T;
      preferredRest = idx;
      return { data, host, rtt: performance.now() - t0 };
    } catch (e) {
      if (e instanceof BinanceHttpError && e.status === 400) throw e;
      if ((e as Error)?.name === "AbortError") throw e;
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Binance REST unreachable");
}

type RawKline = [number, string, string, string, string, string, number, ...unknown[]];

export function parseKlines(rows: RawKline[]): Candle[] {
  return rows.map((r) => ({
    time: Math.floor(r[0] / 1000),
    open: Number(r[1]),
    high: Number(r[2]),
    low: Number(r[3]),
    close: Number(r[4]),
    volume: Number(r[5]),
  }));
}

export async function fetchKlines(
  symbol: string,
  interval: Interval,
  opts: { limit?: number; endTime?: number; startTime?: number; signal?: AbortSignal } = {},
): Promise<Candle[]> {
  const q = new URLSearchParams({ symbol, interval, limit: String(opts.limit ?? 500) });
  if (opts.endTime) q.set("endTime", String(opts.endTime));
  if (opts.startTime) q.set("startTime", String(opts.startTime));
  const { data } = await getJson<RawKline[]>(`/api/v3/klines?${q}`, opts.signal);
  return parseKlines(data);
}

/** Fetch up to `total` most-recent bars by paging backwards (1000 per request). */
export async function fetchKlineHistory(symbol: string, interval: Interval, total: number, signal?: AbortSignal): Promise<Candle[]> {
  const out: Candle[] = [];
  let endTime: number | undefined;
  while (out.length < total) {
    const batch = await fetchKlines(symbol, interval, { limit: Math.min(1000, total - out.length), endTime, signal });
    if (batch.length === 0) break;
    out.unshift(...batch);
    endTime = batch[0]!.time * 1000 - 1;
    if (batch.length < 1000) break;
  }
  // De-duplicate on time just in case of overlap.
  const seen = new Set<number>();
  return out.filter((c) => (seen.has(c.time) ? false : (seen.add(c.time), true)));
}

export interface SymbolMeta {
  symbol: string;
  base: string;
  quote: string;
  status: string;
  tickSize: number;
  priceDecimals: number;
  stepSize: number;
  qtyDecimals: number;
}

interface RawExchangeInfo {
  symbols: {
    symbol: string;
    status: string;
    baseAsset: string;
    quoteAsset: string;
    filters: { filterType: string; tickSize?: string; stepSize?: string }[];
  }[];
}

export async function fetchSymbolMeta(symbols: readonly string[], signal?: AbortSignal): Promise<Record<string, SymbolMeta>> {
  const q = encodeURIComponent(JSON.stringify(symbols));
  const { data } = await getJson<RawExchangeInfo>(`/api/v3/exchangeInfo?symbols=${q}`, signal);
  const out: Record<string, SymbolMeta> = {};
  for (const s of data.symbols) {
    const pf = s.filters.find((f) => f.filterType === "PRICE_FILTER");
    const ls = s.filters.find((f) => f.filterType === "LOT_SIZE");
    const tick = pf?.tickSize ?? "0.01";
    const step = ls?.stepSize ?? "0.00001";
    out[s.symbol] = {
      symbol: s.symbol,
      base: s.baseAsset,
      quote: s.quoteAsset,
      status: s.status,
      tickSize: Number(tick),
      priceDecimals: decimalsFromTick(tick),
      stepSize: Number(step),
      qtyDecimals: decimalsFromTick(step),
    };
  }
  return out;
}

export interface Ticker24h {
  symbol: string;
  lastPrice: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
  priceChangePercent: number;
  closeTime: number;
}

export async function fetch24h(symbols: readonly string[], signal?: AbortSignal): Promise<Ticker24h[]> {
  const q = encodeURIComponent(JSON.stringify(symbols));
  const { data } = await getJson<Record<string, string | number>[]>(`/api/v3/ticker/24hr?symbols=${q}`, signal);
  return data.map((t) => ({
    symbol: String(t.symbol),
    lastPrice: Number(t.lastPrice),
    openPrice: Number(t.openPrice),
    highPrice: Number(t.highPrice),
    lowPrice: Number(t.lowPrice),
    volume: Number(t.volume),
    quoteVolume: Number(t.quoteVolume),
    priceChangePercent: Number(t.priceChangePercent),
    closeTime: Number(t.closeTime),
  }));
}

/** Round-trip time to Binance REST, used by System AI. */
export async function pingBinance(signal?: AbortSignal): Promise<{ rtt: number; host: string; serverTime: number }> {
  const { data, host, rtt } = await getJson<{ serverTime: number }>("/api/v3/time", signal);
  return { rtt, host, serverTime: data.serverTime };
}

export interface DepthLevel {
  price: number;
  qty: number;
}
export interface DepthSnapshot {
  bids: DepthLevel[];
  asks: DepthLevel[];
  lastUpdateId: number;
}

export function parseDepth(raw: { bids: [string, string][]; asks: [string, string][]; lastUpdateId: number }): DepthSnapshot {
  return {
    lastUpdateId: raw.lastUpdateId,
    bids: raw.bids.map(([p, q]) => ({ price: Number(p), qty: Number(q) })),
    asks: raw.asks.map(([p, q]) => ({ price: Number(p), qty: Number(q) })),
  };
}

/** Binance miniTicker payload (24h rolling window, pushed every 1000 ms). */
export interface MiniTickerMsg {
  e: "24hrMiniTicker";
  E: number;
  s: string;
  c: string;
  o: string;
  h: string;
  l: string;
  v: string;
  q: string;
}

export interface KlineMsg {
  e: "kline";
  E: number;
  s: string;
  k: { t: number; o: string; h: string; l: string; c: string; v: string; x: boolean; i: string };
}
