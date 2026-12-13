"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Input, Panel, PriceCell, Select, StateView, Table, Tabs, tabPanelProps, type Column, useToast } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { AsOf } from "@/components/common/AsOf";
import { BrokerGate } from "@/components/common/BrokerGate";
import { indiaSymbols } from "@/lib/data/india-history";
import { formatDateTime, formatINR, formatPercent, formatSigned } from "@/lib/format";
import { useNow } from "@/lib/hooks/useNow";
import { uid } from "@/lib/id";
import { intervalLabel } from "@/lib/market/types";
import { STALE_PRICE_MS, valuePortfolio, type Fill, type LivePrice, type OrderType, type PaperOrder, type Position, type Side } from "@/lib/paper/engine";
import { indiaLivePrice, isSessionOpen, parseExchangeTime, isTradableIndia, type PaperExchange } from "@/lib/paper/india";
import { PROVIDER_LABEL, useBroker } from "@/lib/store/broker";
import { useIndiaQuotes } from "@/lib/store/indiaQuotes";
import { usePaperIndia, type StrategyRun } from "@/lib/store/paperIndia";
import { useSettings } from "@/lib/store/settings";
import { useStrategies } from "@/lib/store/strategies";
import { conditionLabel, isIndiaVenue } from "@/lib/strategy/types";

/** Live (fresh) prices for order handling, and last-traded marks for valuation. */
function usePrices() {
  const quotes = useIndiaQuotes((s) => s.quotes);
  const receivedAt = useIndiaQuotes((s) => s.receivedAt);
  return useMemo(() => {
    const live: Record<string, LivePrice> = {};
    const marks: Record<string, LivePrice> = {};
    for (const [k, q] of Object.entries(quotes)) {
      const lp = indiaLivePrice(q, receivedAt[k] ?? 0);
      if (lp) live[k] = lp;
      if (q.lastPrice > 0) marks[k] = { price: q.lastPrice, ts: receivedAt[k] ?? 0 };
    }
    return { live, marks };
  }, [quotes, receivedAt]);
}

function Summary() {
  const state = usePaperIndia((s) => s.state);
  const { marks } = usePrices();
  const now = useNow(1000) ?? Date.now();
  const v = valuePortfolio(state, marks, now);
  const ret = v.equity / state.startingCash - 1;
  const open = isSessionOpen(now);
  const items: [string, string, "bull" | "bear" | null, string][] = [
    ["Equity", formatINR(v.equity), null, `${formatPercent(ret)} since start`],
    ["Cash", formatINR(state.cash), null, "₹ (paper)"],
    ["Unrealised P&L", formatSigned(v.unrealizedPnl), v.unrealizedPnl > 0 ? "bull" : v.unrealizedPnl < 0 ? "bear" : null, "marked to last traded price"],
    ["Realised P&L", formatSigned(v.realizedPnl), v.realizedPnl > 0 ? "bull" : v.realizedPnl < 0 ? "bear" : null, "after fees"],
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <Badge tone={open ? "bull" : "neutral"}>{open ? "NSE/BSE session open" : "NSE/BSE closed"}</Badge>
        <span className="text-fg-muted">Regular session Mon–Fri 09:15–15:30 IST. Market orders need a trade in the last 2 minutes.</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {items.map(([k, val, tone, hint]) => (
          <div key={k} className="panel px-3 py-2.5">
            <dt className="eyebrow">{k}</dt>
            <dd className={cn("num mt-1 text-lg font-semibold", tone === "bull" && "text-bull", tone === "bear" && "text-bear")}>{val}</dd>
            <dd className="text-[11px] text-fg-muted">{hint}</dd>
          </div>
        ))}
      </dl>
      {v.unpriced.length ? <Badge tone="warn" className="self-start">Marked at cost (no quote yet): {v.unpriced.join(", ")}</Badge> : null}
    </div>
  );
}

function Ticket() {
  const [exchange, setExchange] = useState<PaperExchange>("NSE");
  const symbols = indiaSymbols(exchange).filter((s) => isTradableIndia(exchange, s));
  const [symbol, setSymbol] = useState(symbols[0] ?? "RELIANCE");
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<OrderType>("market");
  const [qty, setQty] = useState("");
  const [px, setPx] = useState("");
  const key = `${exchange}:${symbol}`;
  const setFocus = useIndiaQuotes((s) => s.setFocus);
  const quote = useIndiaQuotes((s) => s.quotes[key]);
  const at = useIndiaQuotes((s) => s.receivedAt[key]);
  const submit = usePaperIndia((s) => s.submit);
  const kill = usePaperIndia((s) => s.state.killSwitch);
  const { push } = useToast();
  const now = useNow(1000) ?? Date.now();

  useEffect(() => {
    setFocus(key);
    return () => setFocus(null);
  }, [key, setFocus]);
  useEffect(() => {
    if (!symbols.includes(symbol)) setSymbol(symbols[0] ?? "");
  }, [exchange]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPx(""), [key, type]);

  const live = indiaLivePrice(quote, at ?? 0);
  const fresh = live && now - live.ts <= STALE_PRICE_MS;
  const q = Math.floor(Number(qty));
  const ref = type === "market" ? quote?.lastPrice : Number(px);
  const notional = q > 0 && ref ? q * ref : null;

  const onSubmit = () => {
    const id = uid("pi_");
    submit({ id, symbol: key, side, type, qty: q, limitPrice: type === "limit" ? Number(px) : undefined, stopPrice: type === "stop" ? Number(px) : undefined }, live);
    const o = usePaperIndia.getState().state.orders.find((x) => x.id === id);
    if (!o) return;
    if (o.status === "rejected") push({ tone: "error", title: "Order rejected", body: o.reason });
    else if (o.status === "filled") push({ tone: "success", title: `${side === "buy" ? "Bought" : "Sold"} ${q} ${key}`, body: `Filled at ${formatINR(o.fillPrice)} (paper)` });
    else push({ tone: "info", title: "Order working", body: `${type.toUpperCase()} ${side} ${q} ${key} @ ₹${px}` });
    setQty("");
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSubmit(); }} aria-label="India paper order ticket">
      <div className="grid grid-cols-[90px_minmax(0,1fr)] gap-2">
        <Select label="Exchange" value={exchange} onChange={(e) => setExchange(e.target.value as PaperExchange)} options={[{ value: "NSE", label: "NSE" }, { value: "BSE", label: "BSE" }]} />
        <Select label="Stock" value={symbol} onChange={(e) => setSymbol(e.target.value)} options={symbols.map((s) => ({ value: s, label: s }))} />
      </div>
      <div className="rounded-md border border-line bg-surface-2 px-3 py-2">
        <p className="eyebrow">Last traded price</p>
        {quote ? <PriceCell value={quote.lastPrice} decimals={2} size="lg" className="-ml-1" /> : <span className="num block text-lg text-fg-muted">—</span>}
        <AsOf ts={Number.isFinite(parseExchangeTime(quote?.lastTradeTime)) ? parseExchangeTime(quote?.lastTradeTime) : undefined} staleAfterMs={120_000} className="block" />
      </div>
      <div role="radiogroup" aria-label="Side" className="grid grid-cols-2 gap-2">
        {(["buy", "sell"] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => setSide(s)}
            className={cn("h-10 rounded-md border text-sm font-semibold uppercase tracking-wide transition-colors",
              side === s ? (s === "buy" ? "border-bull bg-bull/10 text-bull" : "border-bear bg-bear/10 text-bear") : "border-line text-fg-secondary hover:bg-surface-2")}>
            {s}
          </button>
        ))}
      </div>
      <Tabs idBase="iotype" label="Order type" size="sm" controlsPanels={false} items={[{ id: "market", label: "Market" }, { id: "limit", label: "Limit" }, { id: "stop", label: "Stop" }]} value={type} onChange={(v) => setType(v as OrderType)} />
      <div className="grid grid-cols-2 gap-2">
        <Input label="Quantity (shares)" mono type="number" inputMode="numeric" step={1} min={1} value={qty} onChange={(e) => setQty(e.target.value)} required />
        {type !== "market" ? (
          <Input label={type === "limit" ? "Limit price (₹)" : "Stop price (₹)"} mono type="number" inputMode="decimal" step={0.05} min={0} value={px} onChange={(e) => setPx(e.target.value)} placeholder={quote ? quote.lastPrice.toFixed(2) : ""} required />
        ) : (
          <div className="flex flex-col justify-end pb-2 text-[12px] text-fg-muted">Fills at live price ± slippage</div>
        )}
      </div>
      <p className="num text-[12px] text-fg-secondary">Est. value: {notional ? formatINR(notional) : "—"}</p>
      {kill ? <Badge tone="bear">Kill switch engaged — orders blocked</Badge> : null}
      {type === "market" && !fresh ? <p className="text-[12px] text-warn">No live trade right now (market closed or symbol idle), so market orders will be rejected. Limit and stop orders can wait for the open.</p> : null}
      <Button type="submit" variant="primary" disabled={!(q > 0) || (type !== "market" && !(Number(px) > 0))}>Place paper {side} order</Button>
      <p className="text-[11px] text-fg-muted">Paper only. Priced from your broker&apos;s live quotes; no order is sent to the exchange.</p>
    </form>
  );
}

const STATUS_TONE = { open: "info", filled: "bull", cancelled: "neutral", rejected: "bear" } as const;

function Blotter() {
  const state = usePaperIndia((s) => s.state);
  const cancel = usePaperIndia((s) => s.cancel);
  const submit = usePaperIndia((s) => s.submit);
  const tz = useSettings((s) => s.tz);
  const { live, marks } = usePrices();
  const { push } = useToast();
  const [tab, setTab] = useState("positions");
  const positions = Object.values(state.positions).filter((p) => p.qty > 0);
  const open = state.orders.filter((o) => o.status === "open");
  const hist = state.orders.filter((o) => o.status !== "open");
  const mark = (p: Position) => marks[p.symbol]?.price ?? null;
  const posCols: Column<Position>[] = [
    { key: "s", header: "Symbol", sortValue: (p) => p.symbol, cell: (p) => <Link href={`/markets/${p.symbol.slice(0, 3).toLowerCase()}-${encodeURIComponent(p.symbol.slice(4))}`} className="num font-semibold hover:text-brand-aqua-text">{p.symbol}</Link> },
    { key: "q", header: "Qty", align: "right", cell: (p) => <span className="num">{p.qty}</span> },
    { key: "a", header: "Avg", align: "right", hideBelow: "sm", cell: (p) => <span className="num">{formatINR(p.avgPrice)}</span> },
    { key: "m", header: "LTP", align: "right", cell: (p) => { const m = mark(p); return m === null ? <Badge tone="warn">no quote</Badge> : <PriceCell value={m} decimals={2} reference={p.avgPrice} />; } },
    { key: "u", header: "Unrealised", align: "right", sortValue: (p) => p.qty * ((mark(p) ?? p.avgPrice) - p.avgPrice), cell: (p) => { const m = mark(p) ?? p.avgPrice; const u = p.qty * (m - p.avgPrice); return <span className={cn("num", u > 0 ? "text-bull" : u < 0 ? "text-bear" : "")}>{formatSigned(u)} <span className="text-[11px]">({formatPercent(m / p.avgPrice - 1)})</span></span>; } },
    { key: "x", header: <span className="sr-only">Actions</span>, align: "right", cell: (p) => (
      <Button size="sm" variant="outline" onClick={() => {
        const id = uid("pi_");
        submit({ id, symbol: p.symbol, side: "sell", type: "market", qty: p.qty }, live[p.symbol] ?? null);
        const o = usePaperIndia.getState().state.orders.find((x) => x.id === id);
        push(o?.status === "filled" ? { tone: "success", title: `Closed ${p.symbol}`, body: `at ${formatINR(o.fillPrice)}` } : { tone: "error", title: "Close rejected", body: o?.reason });
      }}>Close</Button>
    ) },
  ];
  const ordCols: Column<PaperOrder>[] = [
    { key: "t", header: "Time", sortValue: (o) => o.updatedAt, cell: (o) => <span className="num text-[12px]">{formatDateTime(o.updatedAt, tz, true)}</span> },
    { key: "s", header: "Symbol", cell: (o) => <span className="num font-semibold">{o.symbol}</span> },
    { key: "side", header: "Side", cell: (o) => <span className={cn("num font-semibold uppercase", o.side === "buy" ? "text-bull" : "text-bear")}>{o.side}</span> },
    { key: "type", header: "Type", hideBelow: "sm", cell: (o) => <span className="num uppercase">{o.type}</span> },
    { key: "q", header: "Qty", align: "right", cell: (o) => <span className="num">{o.qty}</span> },
    { key: "p", header: "Price", align: "right", hideBelow: "md", cell: (o) => <span className="num">{formatINR(o.fillPrice ?? o.limitPrice ?? o.stopPrice ?? null)}</span> },
    { key: "st", header: "Status", cell: (o) => <span title={o.reason}><Badge tone={STATUS_TONE[o.status]}>{o.status}</Badge></span> },
    { key: "r", header: "Note", hideBelow: "lg", cell: (o) => <span className="text-[12px] text-fg-muted">{o.reason ?? ""}</span> },
    { key: "x", header: <span className="sr-only">Actions</span>, align: "right", cell: (o) => (o.status === "open" ? <Button size="sm" variant="ghost" onClick={() => cancel(o.id)}>Cancel</Button> : null) },
  ];
  const fillCols: Column<Fill>[] = [
    { key: "t", header: "Time", sortValue: (f) => f.time, cell: (f) => <span className="num text-[12px]">{formatDateTime(f.time, tz, true)}</span> },
    { key: "s", header: "Symbol", cell: (f) => <span className="num font-semibold">{f.symbol}</span> },
    { key: "side", header: "Side", cell: (f) => <span className={cn("num font-semibold uppercase", f.side === "buy" ? "text-bull" : "text-bear")}>{f.side}</span> },
    { key: "q", header: "Qty", align: "right", cell: (f) => <span className="num">{f.qty}</span> },
    { key: "p", header: "Price", align: "right", cell: (f) => <span className="num">{formatINR(f.price)}</span> },
    { key: "f", header: "Charges", align: "right", hideBelow: "md", cell: (f) => <span className="num">{formatINR(f.fee)}</span> },
    { key: "r", header: "Realised", align: "right", sortValue: (f) => f.realizedPnl, cell: (f) => <span className={cn("num", f.realizedPnl > 0 ? "text-bull" : f.realizedPnl < 0 ? "text-bear" : "")}>{formatSigned(f.realizedPnl)}</span> },
  ];
  return (
    <div>
      <div className="px-3 pt-3">
        <Tabs idBase="iblot" label="India paper blotter" size="sm" value={tab} onChange={setTab}
          items={[{ id: "positions", label: `Positions (${positions.length})` }, { id: "open", label: `Working (${open.length})` }, { id: "history", label: `Orders (${hist.length})` }, { id: "fills", label: `Fills (${state.fills.length})` }]} />
      </div>
      <div {...tabPanelProps("iblot", tab)} className="mt-2 outline-none">
        {tab === "positions" ? <Table columns={posCols} rows={positions} rowKey={(p) => p.symbol} caption="Open India paper positions" empty="No open positions." /> : null}
        {tab === "open" ? <Table columns={ordCols} rows={open} rowKey={(o) => o.id} caption="Working India paper orders" dense maxHeight={360} initialSort={{ key: "t", dir: "desc" }} empty="No working orders." /> : null}
        {tab === "history" ? <Table columns={ordCols} rows={hist} rowKey={(o) => o.id} caption="India paper order history" dense maxHeight={360} initialSort={{ key: "t", dir: "desc" }} empty="No orders yet." /> : null}
        {tab === "fills" ? <Table columns={fillCols} rows={state.fills} rowKey={(f) => `${f.orderId}-${f.time}`} caption="India paper fills" dense maxHeight={360} initialSort={{ key: "t", dir: "desc" }} empty="No fills yet." /> : null}
      </div>
    </div>
  );
}

const EVENT_TONE = { info: "text-fg-muted", trade: "text-brand-aqua-text", warn: "text-warn", error: "text-bear" } as const;

function Runner() {
  const strategies = useStrategies((s) => s.strategies);
  const runs = usePaperIndia((s) => s.runs);
  const startRun = usePaperIndia((s) => s.startRun);
  const stopRun = usePaperIndia((s) => s.stopRun);
  const removeRun = usePaperIndia((s) => s.removeRun);
  const tz = useSettings((s) => s.tz);
  const eligible = strategies.filter((s) => isIndiaVenue(s.venue) && isTradableIndia(s.venue.toUpperCase(), s.symbol));
  const blocked = strategies.filter((s) => isIndiaVenue(s.venue) && !isTradableIndia(s.venue.toUpperCase(), s.symbol));
  const [pick, setPick] = useState("");
  const chosen = eligible.find((s) => s.id === pick) ?? eligible[0];
  const running = new Set(runs.filter((r) => r.status === "running").map((r) => r.strategyId));

  const start = () => {
    if (!chosen) return;
    const run: StrategyRun = { id: uid("run_"), strategyId: chosen.id, key: `${chosen.venue.toUpperCase()}:${chosen.symbol}`, status: "running", startedAt: Date.now(), lastBarTime: null, lastCheckAt: null, events: [{ t: Date.now(), level: "info", msg: "Started" }] };
    startRun(run);
  };

  return (
    <div className="flex flex-col gap-3">
      {eligible.length === 0 ? (
        <StateView state="empty" compact title="No Indian stock strategies yet"
          description={blocked.length ? "Your Indian strategies are on indices (NIFTY 50, NIFTY BANK, SENSEX), which can't be bought. Make one on a stock to paper-trade it." : "Create a strategy on an NSE or BSE stock to run it here on live prices."}
          action={<Link href="/strategies"><Button variant="primary" icon="plus">New strategy</Button></Link>} />
      ) : (
        <form className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); start(); }}>
          <Select label="Strategy" value={chosen?.id ?? ""} onChange={(e) => setPick(e.target.value)} options={eligible.map((s) => ({ value: s.id, label: `${s.name} · ${s.venue.toUpperCase()}:${s.symbol} ${intervalLabel(s.interval)}` }))} />
          <Button type="submit" variant="primary" icon="play" disabled={!chosen || running.has(chosen.id)}>{chosen && running.has(chosen.id) ? "Running" : "Start"}</Button>
        </form>
      )}
      {chosen ? <p className="text-[12px] text-fg-muted">Entry: {chosen.entry.map(conditionLabel).join(" AND ")} · Exit: {chosen.exit.length ? chosen.exit.map(conditionLabel).join(" OR ") : "none"}{chosen.stopLossPct ? ` · SL ${chosen.stopLossPct}%` : ""}{chosen.takeProfitPct ? ` · TP ${chosen.takeProfitPct}%` : ""} · size {chosen.positionSizePct}% of equity</p> : null}
      <p className="text-[12px] text-fg-muted">Signals are checked when each bar closes and fill at the live price; stop-loss and take-profit are checked on every quote. The runner works only while a TWAI tab is open.</p>
      {runs.length ? (
        <ul className="flex flex-col gap-2">
          {runs.map((r) => {
            const st = strategies.find((s) => s.id === r.strategyId);
            return (
              <li key={r.id} className="rounded-md border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{st?.name ?? "Deleted strategy"} <span className="num text-fg-muted">· {r.key} {st ? intervalLabel(st.interval) : ""}</span></p>
                    <p className="text-[11px] text-fg-muted">Started {formatDateTime(r.startedAt, tz)}{r.lastCheckAt ? ` · last check ${formatDateTime(r.lastCheckAt, tz, true)}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={r.status === "running" ? "aqua" : "neutral"}>{r.status}</Badge>
                    {r.status === "running" ? <Button size="sm" variant="outline" onClick={() => stopRun(r.id, "Stopped by you")}>Stop</Button> : <Button size="sm" variant="ghost" onClick={() => removeRun(r.id)}>Remove</Button>}
                  </div>
                </div>
                {r.events.length ? (
                  <ol className="mt-2 max-h-40 overflow-auto text-[12px]" aria-label={`Activity for ${st?.name ?? r.key}`}>
                    {r.events.map((e, i) => (
                      <li key={i} className={cn("num", EVENT_TONE[e.level])}>{formatDateTime(e.t, tz, true)} · {e.msg}</li>
                    ))}
                  </ol>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function IndiaPaper() {
  const provider = useBroker((s) => s.status?.india.provider);
  const error = useIndiaQuotes((s) => s.error);
  return (
    <BrokerGate what="India paper trading">
      <div className="flex flex-col gap-4">
        {error ? <StateView state="error" compact title={`${provider ? PROVIDER_LABEL[provider] : "Broker"} quotes failed`} description={error} /> : null}
        <Summary />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <Panel title="Order ticket" eyebrow="NSE · BSE paper"><Ticket /></Panel>
          <div className="flex min-w-0 flex-col gap-4">
            <Panel title="Strategy runner" eyebrow="Live signals · paper fills"><Runner /></Panel>
            <Panel title="Blotter" padded={false}><Blotter /></Panel>
          </div>
        </div>
      </div>
    </BrokerGate>
  );
}
