"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  cancelOrder,
  createPaperState,
  matchOnPrice,
  setKillSwitch,
  submitOrder,
  type LivePrice,
  type NewOrder,
  type PaperState,
  type RiskLimits,
} from "@/lib/paper/engine";

interface PaperStore {
  state: PaperState;
  submit: (o: NewOrder, live: LivePrice | null) => void;
  cancel: (id: string) => void;
  onPrice: (symbol: string, price: number) => void;
  setKill: (on: boolean) => void;
  setLimits: (l: Partial<RiskLimits>) => void;
  reset: (cash?: number) => void;
}

export const usePaper = create<PaperStore>()(
  persist(
    (set) => ({
      state: createPaperState(),
      submit: (o, live) => set((s) => ({ state: submitOrder(s.state, o, live, Date.now()) })),
      cancel: (id) => set((s) => ({ state: cancelOrder(s.state, id, Date.now()) })),
      onPrice: (symbol, price) =>
        set((s) => {
          const hasOpen = s.state.orders.some((o) => o.status === "open" && o.symbol === symbol);
          return hasOpen ? { state: matchOnPrice(s.state, symbol, price, Date.now()) } : s;
        }),
      setKill: (on) => set((s) => ({ state: setKillSwitch(s.state, on, Date.now()) })),
      setLimits: (l) => set((s) => ({ state: { ...s.state, limits: { ...s.state.limits, ...l } } })),
      reset: (cash) => set(() => ({ state: createPaperState(cash) })),
    }),
    { name: "twai.paper", version: 1 },
  ),
);

export function openSymbols(state: PaperState): string[] {
  const s = new Set<string>();
  for (const o of state.orders) if (o.status === "open") s.add(o.symbol);
  for (const p of Object.values(state.positions)) if (p.qty > 0) s.add(p.symbol);
  return Array.from(s);
}
