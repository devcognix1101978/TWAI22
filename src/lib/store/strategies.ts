"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Strategy } from "@/lib/strategy/types";

interface StrategyState {
  strategies: Strategy[];
  save: (s: Strategy) => void;
  remove: (id: string) => void;
}

/** Strategies are saved in this browser only (localStorage). */
export const useStrategies = create<StrategyState>()(
  persist(
    (set) => ({
      strategies: [],
      save: (s) =>
        set((st) => {
          const exists = st.strategies.some((x) => x.id === s.id);
          const next = { ...s, updatedAt: Date.now() };
          return { strategies: exists ? st.strategies.map((x) => (x.id === s.id ? next : x)) : [next, ...st.strategies] };
        }),
      remove: (id) => set((st) => ({ strategies: st.strategies.filter((x) => x.id !== id) })),
    }),
    { name: "twai.strategies", version: 1 },
  ),
);
