"use client";
/**
 * Keeps the India paper account moving while a TWAI tab is open.
 *  - Polls the signed-in broker's quotes every 5 s for display (positions, orders, runs, the ticket's contract).
 *  - Server mode (Redis configured): the book lives on the server and a cron runs it every minute even with no
 *    tab open; this tab loads it and nudges /api/paper/india/tick (every 15 s in session, 2 min otherwise).
 *  - Local mode: the book lives in this browser; tickBook runs here every 5 s (strategies every 30 s).
 * Paper only: nothing is sent to the broker's order API.
 */
import { useEffect } from "react";
import type { BrokerQuote } from "@/lib/brokers/types";
import { sessionStatus } from "@/lib/market/calendar";
import { watchKeys } from "@/lib/paper/indiaBook";
import { useBroker } from "@/lib/store/broker";
import { useIndiaQuotes } from "@/lib/store/indiaQuotes";
import { usePaperIndia } from "@/lib/store/paperIndia";
import { useStrategies } from "@/lib/store/strategies";

const QUOTE_MS = 5_000;
const LOCAL_TICK_MS = 5_000;

export function IndiaPaperRuntime() {
  const india = useBroker((s) => s.status?.india);
  const statusKnown = useBroker((s) => s.status !== null && s.status !== undefined);
  const paperServer = useBroker((s) => Boolean(s.status?.paperServer));
  const provider = india?.provider ?? null;
  const ready = Boolean(provider && india?.configured && india?.connected);
  const mode = usePaperIndia((s) => s.mode);
  const setMode = usePaperIndia((s) => s.setMode);
  const book = usePaperIndia((s) => s.book);
  const focus = useIndiaQuotes((s) => s.focus);
  const keys = watchKeys(book, focus ? [focus] : []);
  const keyStr = keys.join("|");

  // Decide the mode once the server status is known
  useEffect(() => {
    if (!statusKnown) return;
    const want = paperServer ? "server" : "local";
    if (mode !== want) setMode(want);
  }, [statusKnown, paperServer, mode, setMode]);

  // Server mode: load the book now and every minute (picks up cron progress)
  useEffect(() => {
    if (mode !== "server") return;
    const load = () => void usePaperIndia.getState().load().catch(() => undefined);
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [mode]);

  // Display quotes
  useEffect(() => {
    if (!ready || !provider || keys.length === 0) return;
    let alive = true;
    const load = async () => {
      try {
        const q = keys.map((k) => `i=${encodeURIComponent(k)}`).join("&");
        const res = await fetch(`/api/broker/${provider}/quote?${q}`, { cache: "no-store" });
        const body = (await res.json().catch(() => ({}))) as { quotes?: Record<string, BrokerQuote>; error?: { message: string } };
        if (!alive) return;
        if (!res.ok || !body.quotes) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
        useIndiaQuotes.getState().merge(body.quotes, Date.now());
      } catch (e) {
        if (alive) useIndiaQuotes.getState().setError((e as Error).message);
      }
    };
    load();
    const id = setInterval(load, QUOTE_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, provider, keyStr]);

  // Tick
  const hasWork = keys.length > 0 || book.runs.some((r) => r.status === "running");
  useEffect(() => {
    if (!ready || !provider || !hasWork || (mode !== "server" && mode !== "local")) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loop = async () => {
      if (!alive) return;
      const focusKey = useIndiaQuotes.getState().focus;
      await usePaperIndia.getState().tick(provider, {
        extraKeys: focusKey ? [focusKey] : [],
        strategyFor: (r) => useStrategies.getState().strategies.find((s) => s.id === r.strategyId) ?? r.strategy,
      });
      if (!alive) return;
      const now = Date.now();
      const open = sessionStatus("equity", now).open || sessionStatus("mcx", now).open;
      timer = setTimeout(loop, mode === "local" ? LOCAL_TICK_MS : open ? 15_000 : 120_000);
    };
    void loop();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [ready, provider, hasWork, mode]);

  return null;
}
