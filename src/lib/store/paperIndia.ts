"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { cancelOrder, matchOnPrice, setKillSwitch, submitOrder, type LivePrice, type NewOrder, type PaperState, type RiskLimits } from "@/lib/paper/engine";
import { createIndiaPaperState } from "@/lib/paper/india";

export interface RunnerEvent {
  t: number;
  level: "info" | "trade" | "warn" | "error";
  msg: string;
}

/** A saved strategy running on live broker data against the India paper account (only while a TWAI tab is open). */
export interface StrategyRun {
  id: string;
  strategyId: string;
  /** "NSE:RELIANCE" — the quote/position key. */
  key: string;
  status: "running" | "stopped";
  startedAt: number;
  stoppedAt?: number;
  /** Last closed bar already acted on (unix sec). Signals only fire on bars that close after this. */
  lastBarTime: number | null;
  lastCheckAt: number | null;
  events: RunnerEvent[];
}

interface Store {
  state: PaperState;
  runs: StrategyRun[];
  submit: (o: NewOrder, live: LivePrice | null) => void;
  cancel: (id: string) => void;
  onPrice: (symbol: string, price: number) => void;
  setKill: (on: boolean) => void;
  setLimits: (l: Partial<RiskLimits>) => void;
  reset: (cash?: number) => void;
  startRun: (run: StrategyRun) => void;
  stopRun: (id: string, why?: string) => void;
  removeRun: (id: string) => void;
  patchRun: (id: string, patch: Partial<StrategyRun>) => void;
  logRun: (id: string, ev: Omit<RunnerEvent, "t">) => void;
}

const MAX_EVENTS = 60;

export const usePaperIndia = create<Store>()(
  persist(
    (set) => ({
      state: createIndiaPaperState(),
      runs: [],
      submit: (o, live) => set((s) => ({ state: submitOrder(s.state, o, live, Date.now()) })),
      cancel: (id) => set((s) => ({ state: cancelOrder(s.state, id, Date.now()) })),
      onPrice: (symbol, price) =>
        set((s) => (s.state.orders.some((o) => o.status === "open" && o.symbol === symbol) ? { state: matchOnPrice(s.state, symbol, price, Date.now()) } : s)),
      setKill: (on) => set((s) => ({ state: setKillSwitch(s.state, on, Date.now()) })),
      setLimits: (l) => set((s) => ({ state: { ...s.state, limits: { ...s.state.limits, ...l } } })),
      reset: (cash) => set((s) => ({ state: createIndiaPaperState(cash), runs: s.runs.map((r) => (r.status === "running" ? { ...r, status: "stopped", stoppedAt: Date.now() } : r)) })),
      startRun: (run) => set((s) => ({ runs: [run, ...s.runs.filter((r) => r.id !== run.id)] })),
      stopRun: (id, why) =>
        set((s) => ({
          runs: s.runs.map((r) =>
            r.id === id && r.status === "running"
              ? { ...r, status: "stopped", stoppedAt: Date.now(), events: [{ t: Date.now(), level: "info" as const, msg: why ?? "Stopped" }, ...r.events].slice(0, MAX_EVENTS) }
              : r,
          ),
        })),
      removeRun: (id) => set((s) => ({ runs: s.runs.filter((r) => r.id !== id) })),
      patchRun: (id, patch) => set((s) => ({ runs: s.runs.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
      logRun: (id, ev) => set((s) => ({ runs: s.runs.map((r) => (r.id === id ? { ...r, events: [{ t: Date.now(), ...ev }, ...r.events].slice(0, MAX_EVENTS) } : r)) })),
    }),
    { name: "twai.paper.india", version: 1 },
  ),
);

export function indiaWatchKeys(state: PaperState, runs: StrategyRun[]): string[] {
  const s = new Set<string>();
  for (const o of state.orders) if (o.status === "open") s.add(o.symbol);
  for (const p of Object.values(state.positions)) if (p.qty > 0) s.add(p.symbol);
  for (const r of runs) if (r.status === "running") s.add(r.key);
  return Array.from(s).sort();
}
