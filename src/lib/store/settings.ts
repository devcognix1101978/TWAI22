"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_TZ, type TimezoneId } from "@/lib/format";

interface SettingsState {
  tz: TimezoneId;
  setTz: (tz: TimezoneId) => void;
  watchlist: string[];
  toggleWatch: (symbol: string) => void;
}

export const DEFAULT_WATCHLIST = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT"];

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      tz: DEFAULT_TZ,
      setTz: (tz) => set({ tz }),
      watchlist: DEFAULT_WATCHLIST,
      toggleWatch: (symbol) =>
        set((s) => ({
          watchlist: s.watchlist.includes(symbol) ? s.watchlist.filter((x) => x !== symbol) : [...s.watchlist, symbol],
        })),
    }),
    { name: "twai.settings", version: 1 },
  ),
);
