"use client";
/**
 * India paper account in the browser. Two modes:
 *  - server: the book lives on the server (Redis) and runs every minute even with the tab closed; this store
 *    mirrors it, sends actions to /api/paper/india and nudges /tick while the tab is open.
 *  - local: no server storage configured; the book lives in localStorage and runs only while a tab is open.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { IndiaProvider } from "@/lib/data/india-history";
import { applyAction, emptyBook, tickBook, type BookAction, type IndiaBook, type StrategyRun } from "@/lib/paper/indiaBook";
import { clientDeps } from "@/lib/paper/resolve";
import type { Strategy } from "@/lib/strategy/types";

export type { RunnerEvent, StrategyRun } from "@/lib/paper/indiaBook";
export type PaperMode = "unknown" | "local" | "server";

interface Store {
  book: IndiaBook;
  mode: PaperMode;
  angelOnServer: boolean;
  syncError: string | null;
  /** Local book kept aside when switching to server mode (imported once if the server is empty). */
  setMode: (m: PaperMode) => void;
  load: () => Promise<void>;
  act: (provider: IndiaProvider, a: BookAction) => Promise<{ orderId?: string }>;
  tick: (provider: IndiaProvider, opts: { extraKeys?: string[]; strategyFor?: (r: StrategyRun) => Strategy | undefined }) => Promise<void>;
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message: string } };
  if (!res.ok) throw new Error(json.error?.message ?? `HTTP ${res.status}`);
  return json;
}

let localBusy: Promise<unknown> = Promise.resolve();

export const usePaperIndia = create<Store>()(
  persist(
    (set, get) => ({
      book: emptyBook(),
      mode: "unknown",
      angelOnServer: false,
      syncError: null,
      setMode: (mode) => set({ mode }),
      load: async () => {
        if (get().mode !== "server") return;
        const res = await fetch("/api/paper/india", { cache: "no-store" });
        const body = (await res.json().catch(() => ({}))) as { book?: IndiaBook | null; angelOnServer?: boolean; error?: { message: string } };
        if (!res.ok) {
          set({ syncError: body.error?.message ?? `HTTP ${res.status}` });
          return;
        }
        if (!body.book) {
          // First use of the server account: bring this browser's local account across once.
          const local = get().book;
          const has = local.state.orders.length > 0 || local.runs.length > 0;
          const out = await post<{ book: IndiaBook }>("/api/paper/india", { import: has ? local : emptyBook() });
          set({ book: out.book, angelOnServer: Boolean(body.angelOnServer), syncError: null });
          return;
        }
        set({ book: body.book, angelOnServer: Boolean(body.angelOnServer), syncError: null });
      },
      act: async (provider, a) => {
        if (get().mode === "server") {
          const out = await post<{ book: IndiaBook; orderId: string | null }>("/api/paper/india", { action: a });
          set({ book: out.book, syncError: null });
          return { orderId: out.orderId ?? undefined };
        }
        const run = async () => {
          const r = await applyAction(get().book, clientDeps(provider), a, Date.now());
          set({ book: { ...r.book, rev: get().book.rev + 1 } });
          return { orderId: r.orderId };
        };
        const p = localBusy.then(run, run);
        localBusy = p.catch(() => undefined);
        return p;
      },
      tick: async (provider, opts) => {
        if (get().mode === "server") {
          try {
            const out = await post<{ book: IndiaBook; angelOnServer: boolean }>("/api/paper/india/tick", { extraKeys: opts.extraKeys ?? [] });
            set({ book: out.book, angelOnServer: out.angelOnServer, syncError: null });
          } catch (e) {
            set({ syncError: (e as Error).message });
          }
          return;
        }
        if (get().mode !== "local") return;
        const run = async () => {
          try {
            const b = await tickBook(get().book, clientDeps(provider), Date.now(), { by: "browser", extraKeys: opts.extraKeys, strategyFor: opts.strategyFor });
            set({ book: { ...b, blocked: null }, syncError: null });
          } catch (e) {
            set({ syncError: (e as Error).message });
          }
        };
        const p = localBusy.then(run, run);
        localBusy = p.catch(() => undefined);
        await p;
      },
    }),
    {
      name: "twai.paper.india",
      version: 3,
      partialize: (s) => ({ book: s.book }),
      migrate: (persisted, from) => {
        const p = (persisted ?? {}) as Record<string, unknown>;
        if (from < 3) {
          const b = emptyBook();
          const state = (p.state as IndiaBook["state"]) ?? b.state;
          const runs = ((p.runs as StrategyRun[]) ?? []).map((r) => ({ ...r, tradeKey: r.tradeKey ?? null }));
          return { book: { ...b, state, runs, contracts: (p.contracts as IndiaBook["contracts"]) ?? {} } };
        }
        return p as { book: IndiaBook };
      },
    },
  ),
);
