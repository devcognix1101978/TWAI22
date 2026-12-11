"use client";
import { create } from "zustand";
import type { SymbolMeta } from "@/lib/data/binance";

export interface LiveTicker {
  symbol: string;
  price: number;
  open24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  quoteVolume24h: number;
  /** Exchange event time (ms). */
  eventTime: number;
  /** Local receive time (ms). */
  receivedAt: number;
}

interface MarketState {
  tickers: Record<string, LiveTicker>;
  meta: Record<string, SymbolMeta>;
  setTicker: (t: LiveTicker) => void;
  setTickers: (ts: LiveTicker[]) => void;
  setMeta: (m: Record<string, SymbolMeta>) => void;
}

export const useMarket = create<MarketState>((set) => ({
  tickers: {},
  meta: {},
  setTicker: (t) => set((s) => ({ tickers: { ...s.tickers, [t.symbol]: t } })),
  setTickers: (ts) =>
    set((s) => {
      const next = { ...s.tickers };
      for (const t of ts) next[t.symbol] = t;
      return { tickers: next };
    }),
  setMeta: (m) => set((s) => ({ meta: { ...s.meta, ...m } })),
}));

export function changePct(t: LiveTicker | undefined): number | null {
  if (!t || !t.open24h) return null;
  return t.price / t.open24h - 1;
}
