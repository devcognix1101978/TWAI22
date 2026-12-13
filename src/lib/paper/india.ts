/**
 * India paper trading (NSE / BSE cash equities, ₹). Reuses the pure paper engine for matching and risk;
 * this module adds exchange session rules, quote freshness and the strategy-runner decisions.
 * Nothing here talks to a broker's order API: paper only.
 */
import type { BrokerQuote } from "@/lib/brokers/types";
import { intervalSeconds, type Candle, type Interval } from "@/lib/market/types";
import { allHold, anyHolds, SeriesCache, warmupBars } from "@/lib/strategy/evaluate";
import type { Strategy } from "@/lib/strategy/types";
import { sessionStatus, type Segment } from "@/lib/market/calendar";
import { createPaperState, type LivePrice, type PaperState } from "./engine";
import { paperSpec } from "./contracts";

export type PaperExchange = "NSE" | "BSE";
export { INDIA_INDEX_SYMBOLS } from "./contracts";

/** Every NSE/BSE stock, the three index futures and the MCX futures with a known contract spec. */
export function isTradableIndia(exchange: string, symbol: string): boolean {
  return paperSpec(exchange, symbol) !== null;
}

/** Which session rules apply to a quote/position key like "NSE:INFY", "NFO:NIFTY29DEC26FUT", "MCX:GOLD05FEB27FUT". */
export function segmentOf(key: string): Segment {
  return key.startsWith("MCX:") ? "mcx" : "equity";
}

/** Paper account defaults sized for ₹: ₹10 lakh cash, ₹2.5 lakh per order, ₹5 lakh per position, ₹25k daily loss. */
export function createIndiaPaperState(startingCash = 1_000_000): PaperState {
  return {
    ...createPaperState(startingCash),
    limits: { maxOrderNotional: 250_000, maxPositionNotional: 500_000, maxDailyLoss: 25_000 },
    feeBps: 3,
    slippageBps: 2,
  };
}

/** Regular session including the published holiday calendar (NSE/BSE/NFO/BFO, or MCX for "mcx"). */
export function isSessionOpen(now: number, segment: Segment = "equity"): boolean {
  return sessionStatus(segment, now).open;
}

/** A trade within this window counts as live. Liquid NSE stocks trade every second; 2 min tolerates thin names. */
export const INDIA_TRADE_FRESH_MS = 120_000;

/** Exchange timestamps: ISO with zone (Angel, normalised) or Kite's zone-less "yyyy-MM-dd HH:mm:ss", which is IST. */
export function parseExchangeTime(t: string | null | undefined): number {
  if (!t) return NaN;
  const bare = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(t);
  return Date.parse(bare ? `${t.replace(" ", "T")}+05:30` : t);
}

/**
 * Turn a broker quote into the engine's LivePrice. The price is "fresh" (ts = when we received it) only when the
 * session is open AND the exchange's last trade is recent; otherwise ts is the last trade time, so the engine
 * rejects market orders as stale. That covers weekends, holidays and halted symbols without a holiday calendar.
 */
export function indiaLivePrice(q: BrokerQuote | undefined, receivedAt: number): LivePrice | null {
  if (!q || !(q.lastPrice > 0)) return null;
  const traded = parseExchangeTime(q.lastTradeTime);
  const recent = Number.isFinite(traded) && receivedAt - traded <= INDIA_TRADE_FRESH_MS;
  if (isSessionOpen(receivedAt, segmentOf(q.instrument)) && recent) return { price: q.lastPrice, ts: receivedAt };
  return { price: q.lastPrice, ts: Number.isFinite(traded) ? traded : 0 };
}

/** Bars whose period has fully ended by `nowMs` (the forming bar is dropped). Daily bars close at 15:30 IST. */
export function closedBars(candles: readonly Candle[], interval: Interval, nowMs: number): Candle[] {
  const nowSec = Math.floor(nowMs / 1000);
  const sec = intervalSeconds(interval);
  return candles.filter((c) => {
    if (interval === "1d") return c.time + 15.5 * 3600 <= nowSec; // bar stamped 00:00 IST, session ends 15:30 IST
    return c.time + sec <= nowSec;
  });
}

/** Strategy signal on the last closed bar: "buy" to enter when flat, "sell" to exit when long. */
export function decideSignal(strategy: Pick<Strategy, "entry" | "exit">, closed: readonly Candle[], long: boolean): "buy" | "sell" | null {
  const need = warmupBars([...strategy.entry, ...strategy.exit]) + 2;
  if (closed.length < need) return null;
  const cache = new SeriesCache(closed);
  const i = closed.length - 1;
  if (!long && strategy.entry.length > 0 && allHold(strategy.entry, cache, i)) return "buy";
  if (long && strategy.exit.length > 0 && anyHolds(strategy.exit, cache, i)) return "sell";
  return null;
}

/** Stop-loss / take-profit against the live price, using the position's average cost. */
export function checkBracket(strategy: Pick<Strategy, "stopLossPct" | "takeProfitPct">, avgPrice: number, price: number): "stop" | "target" | null {
  if (!(avgPrice > 0) || !(price > 0)) return null;
  if (strategy.stopLossPct && price <= avgPrice * (1 - strategy.stopLossPct / 100)) return "stop";
  if (strategy.takeProfitPct && price >= avgPrice * (1 + strategy.takeProfitPct / 100)) return "target";
  return null;
}

/**
 * Whole shares (or lots) for an entry sized at `pct`% of equity, capped by free cash.
 * Equities: capital per unit = price. Futures: capital per lot = margin per lot; fees on price × point value.
 */
export function entryQty(equity: number, cash: number, pct: number, price: number, feeBps: number, futures?: { marginPerLot: number; pointValue: number }): number {
  if (!(price > 0)) return 0;
  const budget = Math.min((equity * Math.min(Math.max(pct, 1), 100)) / 100, cash);
  const perUnit = futures ? futures.marginPerLot + price * futures.pointValue * (feeBps / 10_000) : price * (1 + feeBps / 10_000);
  return Math.max(0, Math.floor(budget / perUnit));
}

/** Bars to request for a strategy (warm-up + margin), bounded so intraday requests stay small. */
export function barsNeeded(strategy: Pick<Strategy, "entry" | "exit">): number {
  return Math.min(Math.max(warmupBars([...strategy.entry, ...strategy.exit]) * 3 + 20, 120), 1500);
}
