"use client";
/**
 * Runs the India paper account while any TWAI tab is open:
 *  - polls the signed-in broker (Angel One / Kite) for quotes on open orders, positions, running strategies
 *    and the ticket's symbol, every 5 s, and matches resting paper orders against fresh prices;
 *  - evaluates running strategies on each newly closed bar (checked every 30 s) and applies SL/TP on live prices.
 * Paper only: nothing is sent to the broker's order API.
 */
import { useEffect, useRef } from "react";
import type { BrokerQuote } from "@/lib/brokers/types";
import { fetchIndiaHistory } from "@/lib/data/india-history";
import { valuePortfolio, type LivePrice } from "@/lib/paper/engine";
import { barsNeeded, checkBracket, closedBars, decideSignal, entryQty, indiaLivePrice, isSessionOpen } from "@/lib/paper/india";
import { uid } from "@/lib/id";
import { formatINR } from "@/lib/format";
import { useBroker } from "@/lib/store/broker";
import { useIndiaQuotes } from "@/lib/store/indiaQuotes";
import { indiaWatchKeys, usePaperIndia, type StrategyRun } from "@/lib/store/paperIndia";
import { useStrategies } from "@/lib/store/strategies";
import { intervalLabel } from "@/lib/market/types";
import { formatDateTime } from "@/lib/format";

const QUOTE_MS = 5_000;
const RUNNER_MS = 30_000;
const BRACKET_RETRY_MS = 30_000;

function livePrices(): Record<string, LivePrice> {
  const { quotes, receivedAt } = useIndiaQuotes.getState();
  const out: Record<string, LivePrice> = {};
  for (const [k, q] of Object.entries(quotes)) {
    const lp = indiaLivePrice(q, receivedAt[k] ?? 0);
    if (lp) out[k] = lp;
  }
  return out;
}

function marketOrder(run: StrategyRun, side: "buy" | "sell", qty: number, why: string) {
  const store = usePaperIndia.getState();
  const live = livePrices()[run.key] ?? null;
  const id = uid("pi_");
  store.submit({ id, symbol: run.key, side, type: "market", qty }, live);
  const o = usePaperIndia.getState().state.orders.find((x) => x.id === id);
  if (o?.status === "filled") store.logRun(run.id, { level: "trade", msg: `${side === "buy" ? "Bought" : "Sold"} ${qty} @ ${formatINR(o.fillPrice)} · ${why}` });
  else store.logRun(run.id, { level: "warn", msg: `${side.toUpperCase()} ${qty} rejected: ${o?.reason ?? "unknown"} · ${why}` });
}

export function IndiaPaperRuntime() {
  const india = useBroker((s) => s.status?.india);
  const provider = india?.provider ?? null;
  const ready = Boolean(provider && india?.configured && india?.connected);
  const state = usePaperIndia((s) => s.state);
  const runs = usePaperIndia((s) => s.runs);
  const focus = useIndiaQuotes((s) => s.focus);
  const keys = Array.from(new Set([...indiaWatchKeys(state, runs), ...(focus ? [focus] : [])])).sort();
  const keyStr = keys.join("|");
  const busy = useRef(new Set<string>());
  const bracketAt = useRef(new Map<string, number>());

  // Quotes + resting-order matching + SL/TP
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
        const at = Date.now();
        useIndiaQuotes.getState().merge(body.quotes, at);
        const paper = usePaperIndia.getState();
        const prices = livePrices();
        for (const [k, lp] of Object.entries(prices)) if (at - lp.ts <= 15_000) paper.onPrice(k, lp.price);
        // Brackets for running strategies
        const strategies = useStrategies.getState().strategies;
        for (const run of usePaperIndia.getState().runs) {
          if (run.status !== "running") continue;
          const st = strategies.find((s) => s.id === run.strategyId);
          const pos = usePaperIndia.getState().state.positions[run.key];
          const lp = prices[run.key];
          if (!st || !pos || pos.qty <= 0 || !lp || at - lp.ts > 15_000) continue;
          const hit = checkBracket(st, pos.avgPrice, lp.price);
          if (!hit || at - (bracketAt.current.get(run.id) ?? 0) < BRACKET_RETRY_MS) continue;
          bracketAt.current.set(run.id, at);
          marketOrder(run, "sell", pos.qty, hit === "stop" ? `stop-loss ${st.stopLossPct}%` : `take-profit ${st.takeProfitPct}%`);
        }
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

  // Strategy runner: act once per newly closed bar
  const runKey = runs.filter((r) => r.status === "running").map((r) => r.id).join("|");
  useEffect(() => {
    if (!ready || !provider || !runKey) return;
    let alive = true;
    const tick = async () => {
      const now = Date.now();
      const strategies = useStrategies.getState().strategies;
      for (const run of usePaperIndia.getState().runs) {
        if (!alive || run.status !== "running" || busy.current.has(run.id)) continue;
        const st = strategies.find((s) => s.id === run.strategyId);
        const store = usePaperIndia.getState();
        if (!st) {
          store.stopRun(run.id, "Strategy was deleted");
          continue;
        }
        if (!isSessionOpen(now) && run.lastBarTime !== null) {
          store.patchRun(run.id, { lastCheckAt: now });
          continue;
        }
        busy.current.add(run.id);
        try {
          const [exch, symbol] = [run.key.slice(0, 3) as "NSE" | "BSE", run.key.slice(4)];
          const { candles } = await fetchIndiaHistory(provider, exch, symbol, st.interval, barsNeeded(st));
          const closed = closedBars(candles, st.interval, Date.now());
          const last = closed.at(-1);
          const fresh = usePaperIndia.getState().runs.find((r) => r.id === run.id);
          if (!alive || !fresh || fresh.status !== "running") continue;
          if (!last) {
            store.patchRun(run.id, { lastCheckAt: Date.now() });
            continue;
          }
          if (fresh.lastBarTime === null) {
            store.patchRun(run.id, { lastBarTime: last.time, lastCheckAt: Date.now() });
            store.logRun(run.id, { level: "info", msg: `Armed on the ${intervalLabel(st.interval)} bar of ${formatDateTime(last.time * 1000, "Asia/Kolkata")} IST; acting from the next closed bar` });
            continue;
          }
          if (last.time <= fresh.lastBarTime) {
            store.patchRun(run.id, { lastCheckAt: Date.now() });
            continue;
          }
          const paper = usePaperIndia.getState().state;
          const pos = paper.positions[run.key];
          const long = (pos?.qty ?? 0) > 0;
          const signal = decideSignal(st, closed, long);
          store.patchRun(run.id, { lastBarTime: last.time, lastCheckAt: Date.now() });
          if (signal === "buy") {
            const prices = livePrices();
            const lp = prices[run.key];
            const eq = valuePortfolio(paper, prices, Date.now()).equity;
            const qty = lp ? entryQty(eq, paper.cash, st.positionSizePct, lp.price, paper.feeBps) : 0;
            if (qty < 1) store.logRun(run.id, { level: "warn", msg: lp ? "Entry signal, but cash or limits allow less than 1 share" : "Entry signal, but no live price" });
            else marketOrder(run, "buy", qty, "entry signal");
          } else if (signal === "sell" && pos) {
            marketOrder(run, "sell", pos.qty, "exit signal");
          }
        } catch (e) {
          usePaperIndia.getState().logRun(run.id, { level: "error", msg: (e as Error).message });
        } finally {
          busy.current.delete(run.id);
        }
      }
    };
    tick();
    const id = setInterval(tick, RUNNER_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [ready, provider, runKey]);

  return null;
}
