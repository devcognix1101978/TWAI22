"use client";
import { create } from "zustand";
import type { FxRate } from "@/lib/data/frankfurter";

interface FxState {
  rates: FxRate[];
  asOf: string | null;
  fetchedAt: number | null;
  error: string | null;
  set: (p: Partial<Omit<FxState, "set">>) => void;
}

export const useFx = create<FxState>((set) => ({
  rates: [],
  asOf: null,
  fetchedAt: null,
  error: null,
  set: (p) => set(p),
}));
