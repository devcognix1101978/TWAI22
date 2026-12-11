"use client";
import { create } from "zustand";

export interface ServerStatus {
  kite: { configured: boolean; connected: boolean; userName: string | null; liveOrdersEnabled: boolean };
  gemini: { configured: boolean; model: string | null };
  checkedAt: number;
}

interface BrokerState {
  status: ServerStatus | null;
  error: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

export const useBroker = create<BrokerState>((set) => ({
  status: null,
  error: null,
  loading: false,
  refresh: async () => {
    set({ loading: true });
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as Omit<ServerStatus, "checkedAt">;
      set({ status: { ...body, checkedAt: Date.now() }, error: null, loading: false });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },
}));
