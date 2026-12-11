"use client";
import { useMemo } from "react";
import { valuePortfolio, type LivePrice } from "@/lib/paper/engine";
import { useMarket } from "@/lib/store/market";
import { usePaper } from "@/lib/store/paper";
import { useNow } from "./useNow";

export function useLivePrices(): Record<string, LivePrice> {
  const tickers = useMarket((s) => s.tickers);
  return useMemo(() => Object.fromEntries(Object.values(tickers).map((t) => [t.symbol, { price: t.price, ts: t.receivedAt }])), [tickers]);
}

export function usePaperValuation() {
  const state = usePaper((s) => s.state);
  const prices = useLivePrices();
  const now = useNow(1000);
  const valuation = useMemo(() => valuePortfolio(state, prices, now ?? Date.now()), [state, prices, now]);
  return { state, prices, valuation, now };
}
