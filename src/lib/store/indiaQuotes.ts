"use client";
import { create } from "zustand";
import type { BrokerQuote } from "@/lib/brokers/types";

/** Latest India broker quotes for the paper account and its strategy runs (filled by IndiaPaperRuntime). */
interface IndiaQuotes {
  quotes: Record<string, BrokerQuote>;
  receivedAt: Record<string, number>;
  error: string | null;
  /** Symbol the order ticket is looking at ("NSE:INFY"), polled alongside positions. */
  focus: string | null;
  setFocus: (k: string | null) => void;
  merge: (q: Record<string, BrokerQuote>, at: number) => void;
  setError: (e: string | null) => void;
}

export const useIndiaQuotes = create<IndiaQuotes>((set) => ({
  quotes: {},
  receivedAt: {},
  error: null,
  focus: null,
  setFocus: (focus) => set({ focus }),
  merge: (q, at) =>
    set((s) => ({
      quotes: { ...s.quotes, ...q },
      receivedAt: { ...s.receivedAt, ...Object.fromEntries(Object.keys(q).map((k) => [k, at])) },
      error: null,
    })),
  setError: (error) => set({ error }),
}));
