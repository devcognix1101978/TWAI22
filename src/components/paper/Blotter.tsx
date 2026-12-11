"use client";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, PriceCell, StateView, Table, Tabs, tabPanelProps, type Column, useToast } from "@/components/ui";
import { formatDateTime, formatPercent, formatPrice, formatSigned } from "@/lib/format";
import { uid } from "@/lib/id";
import { STALE_PRICE_MS, type Fill, type PaperOrder, type Position } from "@/lib/paper/engine";
import { usePaperValuation } from "@/lib/hooks/usePaperValuation";
import { useMarket } from "@/lib/store/market";
import { usePaper } from "@/lib/store/paper";
import { useSettings } from "@/lib/store/settings";
import { cn } from "@/components/ui/cn";

export function PositionsTable() {
  const { state, prices, now } = usePaperValuation();
  const meta = useMarket((s) => s.meta);
  const submit = usePaper((s) => s.submit);
  const { push } = useToast();
  const rows = Object.values(state.positions).filter((p) => p.qty > 0);
  const mark = (p: Position) => {
    const lp = prices[p.symbol];
    return lp && now && now - lp.ts <= STALE_PRICE_MS * 4 ? lp.price : null;
  };
  const cols: Column<Position>[] = [
    { key: "s", header: "Symbol", sortValue: (p) => p.symbol, cell: (p) => <Link href={`/markets/crypto-${p.symbol}`} className="num font-semibold hover:text-brand-aqua-text">{p.symbol}</Link> },
    { key: "q", header: "Qty", align: "right", cell: (p) => <span className="num">{formatPrice(p.qty, meta[p.symbol]?.qtyDecimals ?? 5)}</span> },
    { key: "a", header: "Avg", align: "right", hideBelow: "sm", cell: (p) => <span className="num">{formatPrice(p.avgPrice, meta[p.symbol]?.priceDecimals ?? 2)}</span> },
    { key: "m", header: "Mark", align: "right", cell: (p) => { const m = mark(p); return m === null ? <Badge tone="warn">no live price</Badge> : <PriceCell value={m} decimals={meta[p.symbol]?.priceDecimals ?? 2} reference={p.avgPrice} />; } },
    { key: "v", header: "Value", align: "right", hideBelow: "md", sortValue: (p) => p.qty * (mark(p) ?? p.avgPrice), cell: (p) => <span className="num">{formatPrice(p.qty * (mark(p) ?? p.avgPrice), 2)}</span> },
    {
      key: "u", header: "Unrealised", align: "right", sortValue: (p) => p.qty * ((mark(p) ?? p.avgPrice) - p.avgPrice),
      cell: (p) => { const u = p.qty * ((mark(p) ?? p.avgPrice) - p.avgPrice); return <span className={cn("num", u > 0 ? "text-bull" : u < 0 ? "text-bear" : "")}>{formatSigned(u)} <span className="text-[11px]">({formatPercent((mark(p) ?? p.avgPrice) / p.avgPrice - 1)})</span></span>; },
    },
    {
      key: "x", header: <span className="sr-only">Actions</span>, align: "right",
      cell: (p) => (
        <Button size="sm" variant="outline" onClick={() => {
          const lp = prices[p.symbol];
          const id = uid("po_");
          submit({ id, symbol: p.symbol, side: "sell", type: "market", qty: p.qty }, lp ?? null);
          const o = usePaper.getState().state.orders.find((x) => x.id === id);
          push(o?.status === "filled" ? { tone: "success", title: `Closed ${p.symbol}`, body: `at ${formatPrice(o.fillPrice, 2)}` } : { tone: "error", title: "Close rejected", body: o?.reason });
        }}>Close</Button>
      ),
    },
  ];
  return <Table columns={cols} rows={rows} rowKey={(p) => p.symbol} caption="Open paper positions" empty="No open positions." />;
}

const STATUS_TONE = { open: "info", filled: "bull", cancelled: "neutral", rejected: "bear" } as const;

export function OrdersPanel() {
  const state = usePaper((s) => s.state);
  const cancel = usePaper((s) => s.cancel);
  const tz = useSettings((s) => s.tz);
  const meta = useMarket((s) => s.meta);
  const [tab, setTab] = useState("open");
  const open = state.orders.filter((o) => o.status === "open");
  const hist = state.orders.filter((o) => o.status !== "open");
  const cols: Column<PaperOrder>[] = [
    { key: "t", header: "Time", sortValue: (o) => o.updatedAt, cell: (o) => <span className="num text-[12px]">{formatDateTime(o.updatedAt, tz, true)}</span> },
    { key: "s", header: "Symbol", cell: (o) => <span className="num font-semibold">{o.symbol}</span> },
    { key: "side", header: "Side", cell: (o) => <span className={cn("num font-semibold uppercase", o.side === "buy" ? "text-bull" : "text-bear")}>{o.side}</span> },
    { key: "type", header: "Type", hideBelow: "sm", cell: (o) => <span className="num uppercase">{o.type}</span> },
    { key: "q", header: "Qty", align: "right", cell: (o) => <span className="num">{o.qty}</span> },
    { key: "p", header: "Price", align: "right", hideBelow: "md", cell: (o) => <span className="num">{formatPrice(o.fillPrice ?? o.limitPrice ?? o.stopPrice ?? null, meta[o.symbol]?.priceDecimals ?? 2)}</span> },
    { key: "st", header: "Status", cell: (o) => <span title={o.reason}><Badge tone={STATUS_TONE[o.status]}>{o.status}</Badge></span> },
    { key: "r", header: "Note", hideBelow: "lg", cell: (o) => <span className="text-[12px] text-fg-muted">{o.reason ?? ""}</span> },
    { key: "x", header: <span className="sr-only">Actions</span>, align: "right", cell: (o) => (o.status === "open" ? <Button size="sm" variant="ghost" onClick={() => cancel(o.id)}>Cancel</Button> : null) },
  ];
  return (
    <div>
      <div className="px-3 pt-3">
        <Tabs idBase="ord" label="Orders" size="sm" items={[{ id: "open", label: `Working (${open.length})` }, { id: "history", label: `History (${hist.length})` }]} value={tab} onChange={setTab} />
      </div>
      <div {...tabPanelProps("ord", tab)} className="mt-2 outline-none">
        <Table columns={cols} rows={tab === "open" ? open : hist} rowKey={(o) => o.id} caption={tab === "open" ? "Working paper orders" : "Paper order history"} maxHeight={360} dense initialSort={{ key: "t", dir: "desc" }} empty={tab === "open" ? "No working orders." : "No order history yet."} />
      </div>
    </div>
  );
}

export function FillsTable({ limit }: { limit?: number }) {
  const fills = usePaper((s) => s.state.fills);
  const tz = useSettings((s) => s.tz);
  const rows = limit ? fills.slice(0, limit) : fills;
  const cols: Column<Fill>[] = [
    { key: "t", header: "Time", sortValue: (f) => f.time, cell: (f) => <span className="num text-[12px]">{formatDateTime(f.time, tz, true)}</span> },
    { key: "s", header: "Symbol", cell: (f) => <span className="num font-semibold">{f.symbol}</span> },
    { key: "side", header: "Side", cell: (f) => <span className={cn("num font-semibold uppercase", f.side === "buy" ? "text-bull" : "text-bear")}>{f.side}</span> },
    { key: "q", header: "Qty", align: "right", cell: (f) => <span className="num">{f.qty}</span> },
    { key: "p", header: "Price", align: "right", cell: (f) => <span className="num">{formatPrice(f.price, 2)}</span> },
    { key: "f", header: "Fee", align: "right", hideBelow: "md", cell: (f) => <span className="num">{formatPrice(f.fee, 4)}</span> },
    { key: "r", header: "Realised", align: "right", sortValue: (f) => f.realizedPnl, cell: (f) => <span className={cn("num", f.realizedPnl > 0 ? "text-bull" : f.realizedPnl < 0 ? "text-bear" : "")}>{formatSigned(f.realizedPnl)}</span> },
  ];
  if (fills.length === 0) return <StateView state="empty" compact title="No fills yet" description="Fills appear when paper orders execute against live prices." />;
  return <Table columns={cols} rows={rows} rowKey={(f) => `${f.orderId}-${f.time}`} caption="Paper fills" maxHeight={360} dense initialSort={{ key: "t", dir: "desc" }} />;
}
