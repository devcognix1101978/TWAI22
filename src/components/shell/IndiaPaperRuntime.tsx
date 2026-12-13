"use client";
/**
 * Runs the India paper account while a TWAI tab is open:
 *  - polls the signed-in broker (Angel One / Kite) every 5 s for quotes on open orders, positions, running
 *    strategies and the ticket's contract, and matches resting paper orders against fresh prices;
 *  - evaluates running strategies on each newly closed bar (checked every 30 s), applies SL/TP on live prices;
 *  - rolls futures runs to the next contract when flat, and squares off futures 15 minutes before the close on
 *    expiry day (or settles at the last seen price if the tab was closed through expiry).
 * Paper only: nothing is sent to the broker's order API.
 */
import { useEffect, useRef } from "react";
import type { BrokerQuote } from "@/lib/brokers/types";
import { fetchIndiaHistory, type IndiaExchange } from "@/lib/data/india-history";
import { formatDateTime, formatINR } from "@/lib/format";
import { uid } from "@/lib/id";
import { sessionStatus } from "@/lib/market/calendar";
import { intervalLabel } from "@/lib/market/types";
import { marginLooksRight, type PaperContract } from "@/lib/paper/contracts";
import { valuePortfolio, type LivePrice } from "@/lib/paper/engine";
import { barsNeeded, checkBracket, closedBars, decideSignal, entryQty, indiaLivePrice, segmentOf } from "@/lib/paper/india";
import { buildOrder, fetchMarginPerLot, resolvePaperContract, todayIst } from "@/lib/paper/resolve";
import { useBroker, type IndiaProvider } from "@/lib/store/broker";
import { useIndiaQuotes } from "@/lib/store/indiaQuotes";
import { indiaWatchKeys, usePaperIndia } from "@/lib/store/paperIndia";
import { useStrategies } from "@/lib/store/strategies";

const QUOTE_MS = 5_000;
const RUNNER_MS = 30_000;
const RETRY_MS = 30_000;
const FRESH_MS = 15_000;

function livePrices(): Record<string, LivePrice> {
  const { quotes, receivedAt } = useIndiaQuotes.getState();
  const out: Record<string, LivePrice> = {};
  for (const [k, q] of Object.entries(quotes)) {
    const lp = indiaLivePrice(q, receivedAt[k] ?? 0);
    if (lp) out[k] = lp;
  }
  return out;
}

function istMinutes(now: number): number {
  const d = new Date(now + 330 * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Submit a paper market order on a contract and log the outcome to a run (when given). */
async function marketOrder(provider: IndiaProvider, c: PaperContract, side: "buy" | "sell", qty: number, why: string, runId?: string, override?: LivePrice) {
  const store = usePaperIndia.getState();
  const live = override ?? livePrices()[c.key] ?? null;
  let marginPerLot: number | undefined;
  if (c.kind === "future" && side === "buy") {
    try {
      marginPerLot = await fetchMarginPerLot(provider, c, qty);
      if (live && !marginLooksRight(marginPerLot, live.price, c.pointValue)) throw new Error(`Broker margin ${formatINR(marginPerLot)} per lot doesn't fit the contract value; order not simulated.`);
    } catch (e) {
      if (runId) store.logRun(runId, { level: "warn", msg: `BUY ${qty} lot(s) ${c.tradingsymbol} skipped: ${(e as Error).message}` });
      return;
    }
  }
  const id = uid("pi_");
  store.submit(buildOrder(c, { id, side, type: "market", qty, marginPerLot }), live);
  const o = usePaperIndia.getState().state.orders.find((x) => x.id === id);
  const unit = c.kind === "future" ? ` lot(s) ${c.tradingsymbol}` : "";
  if (!runId) return;
  if (o?.status === "filled") store.logRun(runId, { level: "trade", msg: `${side === "buy" ? "Bought" : "Sold"} ${qty}${unit} @ ${formatINR(o.fillPrice)} · ${why}` });
  else store.logRun(runId, { level: "warn", msg: `${side.toUpperCase()} ${qty}${unit} rejected: ${o?.reason ?? "unknown"} · ${why}` });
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
  const attemptAt = useRef(new Map<string, number>());

  const throttled = (k: string, now: number) => {
    if (now - (attemptAt.current.get(k) ?? 0) < RETRY_MS) return true;
    attemptAt.current.set(k, now);
    return false;
  };

  // Quotes, resting-order matching, SL/TP, expiry square-off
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
        const prices = livePrices();
        for (const [k, lp] of Object.entries(prices)) if (at - lp.ts <= FRESH_MS) usePaperIndia.getState().onPrice(k, lp.price);

        const { contracts } = usePaperIndia.getState();
        const today = todayIst(at);
        // Expiry handling for every futures position (manual or strategy)
        for (const p of Object.values(usePaperIndia.getState().state.positions)) {
          const c = contracts[p.symbol];
          if (!c || c.kind !== "future" || p.qty <= 0 || !c.expiry || c.expiry > today) continue;
          const runId = usePaperIndia.getState().runs.find((r) => r.status === "running" && r.tradeKey === c.key)?.id;
          if (c.expiry < today) {
            const last = useIndiaQuotes.getState().quotes[c.key]?.lastPrice;
            if (!last || throttled(`settle:${c.key}`, at)) continue;
            await marketOrder(provider, c, "sell", p.qty, `contract expired ${c.expiry}; settled at the last price seen`, runId, { price: last, ts: at });
            continue;
          }
          const ss = sessionStatus(segmentOf(c.key), at);
          if (ss.open && ss.closesAt !== null && istMinutes(at) >= ss.closesAt - 15 && !throttled(`expiry:${c.key}`, at)) {
            await marketOrder(provider, c, "sell", p.qty, "expiry-day square-off", runId);
          }
        }
        // Stop-loss / take-profit for running strategies
        const strategies = useStrategies.getState().strategies;
        for (const run of usePaperIndia.getState().runs) {
          if (run.status !== "running" || !run.tradeKey) continue;
          const st = strategies.find((s) => s.id === run.strategyId);
          const pos = usePaperIndia.getState().state.positions[run.tradeKey];
          const c = usePaperIndia.getState().contracts[run.tradeKey];
          const lp = prices[run.tradeKey];
          if (!st || !c || !pos || pos.qty <= 0 || !lp || at - lp.ts > FRESH_MS) continue;
          const hit = checkBracket(st, pos.avgPrice, lp.price);
          if (!hit || throttled(`bracket:${run.id}`, at)) continue;
          await marketOrder(provider, c, "sell", pos.qty, hit === "stop" ? `stop-loss ${st.stopLossPct}%` : `take-profit ${st.takeProfitPct}%`, run.id);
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
      const strategies = useStrategies.getState().strategies;
      for (const run of usePaperIndia.getState().runs) {
        if (!alive || run.status !== "running" || busy.current.has(run.id)) continue;
        const st = strategies.find((s) => s.id === run.strategyId);
        const store = usePaperIndia.getState();
        if (!st) {
          store.stopRun(run.id, "Strategy was deleted");
          continue;
        }
        busy.current.add(run.id);
        try {
          const exch = run.key.slice(0, run.key.indexOf(":")) as IndiaExchange;
          const symbol = run.key.slice(run.key.indexOf(":") + 1);
          const now = Date.now();
          const today = todayIst(now);

          // Resolve or roll the traded contract while flat
          let contract = run.tradeKey ? store.contracts[run.tradeKey] : undefined;
          const holding = run.tradeKey ? (store.state.positions[run.tradeKey]?.qty ?? 0) > 0 : false;
          const stale = !contract || (contract.kind === "future" && contract.expiry !== null && contract.expiry <= today);
          if (stale && !holding) {
            const c = await resolvePaperContract(provider, exch, symbol);
            store.upsertContract(c);
            if (c.key !== run.tradeKey) {
              store.patchRun(run.id, { tradeKey: c.key });
              store.logRun(run.id, { level: "info", msg: c.kind === "future" ? `Trading ${c.tradingsymbol} (expires ${c.expiry}, ${c.lot}, ₹${c.pointValue} per point per lot)` : `Trading ${c.key}` });
            }
            contract = c;
          }
          if (!contract) continue;

          const ss = sessionStatus(segmentOf(contract.key), now);
          const fresh0 = usePaperIndia.getState().runs.find((r) => r.id === run.id);
          if (!ss.open && fresh0?.lastBarTime !== null) {
            store.patchRun(run.id, { lastCheckAt: now });
            continue;
          }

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
          const pos = paper.positions[contract.key];
          const long = (pos?.qty ?? 0) > 0;
          const signal = decideSignal(st, closed, long);
          store.patchRun(run.id, { lastBarTime: last.time, lastCheckAt: Date.now() });
          if (signal === "buy") {
            const prices = livePrices();
            const lp = prices[contract.key];
            if (!lp || Date.now() - lp.ts > FRESH_MS) {
              store.logRun(run.id, { level: "warn", msg: `Entry signal, but no live trade on ${contract.tradingsymbol} right now` });
              continue;
            }
            const eq = valuePortfolio(paper, prices, Date.now()).equity;
            let qty: number;
            if (contract.kind === "future") {
              const m1 = await fetchMarginPerLot(provider, contract, 1);
              if (!marginLooksRight(m1, lp.price, contract.pointValue)) {
                store.logRun(run.id, { level: "warn", msg: `Broker margin ${formatINR(m1)} per lot doesn't fit ${contract.tradingsymbol}'s value; entry skipped` });
                continue;
              }
              qty = entryQty(eq, paper.cash, st.positionSizePct, lp.price, paper.feeBps, { marginPerLot: m1, pointValue: contract.pointValue });
            } else {
              qty = entryQty(eq, paper.cash, st.positionSizePct, lp.price, paper.feeBps);
            }
            if (qty < 1) store.logRun(run.id, { level: "warn", msg: `Entry signal, but cash or size allows less than 1 ${contract.kind === "future" ? "lot" : "share"}` });
            else await marketOrder(provider, contract, "buy", qty, "entry signal", run.id);
          } else if (signal === "sell" && pos) {
            await marketOrder(provider, contract, "sell", pos.qty, "exit signal", run.id);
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
