"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Panel, StateView, Table, type Column } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import { BrokerGate } from "@/components/common/BrokerGate";
import { AccountSummary } from "@/components/paper/AccountSummary";
import { FillsTable } from "@/components/paper/Blotter";
import type { Holding } from "@/lib/brokers/types";
import { formatINR, formatPercent, formatPrice, formatSigned } from "@/lib/format";
import { useMounted } from "@/lib/hooks/useNow";
import { usePaperValuation } from "@/lib/hooks/usePaperValuation";
import { PROVIDER_LABEL, useBroker } from "@/lib/store/broker";
import { cn } from "@/components/ui/cn";

function Allocation() {
  const { state, valuation, prices } = usePaperValuation();
  const rows = Object.values(state.positions)
    .filter((p) => p.qty > 0)
    .map((p) => ({ label: p.symbol, value: p.qty * (prices[p.symbol]?.price ?? p.avgPrice) }));
  rows.push({ label: "Cash (USDT)", value: state.cash });
  const total = rows.reduce((a, r) => a + r.value, 0) || 1;
  return (
    <ul className="flex flex-col gap-3" aria-label="Allocation by holding">
      {rows.sort((a, b) => b.value - a.value).map((r) => {
        const pct = r.value / total;
        return (
          <li key={r.label}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
              <span className="num font-medium">{r.label}</span>
              <span className="num text-fg-secondary">{formatPrice(r.value, 2)} · {formatPercent(pct, 1, false)}</span>
            </div>
            <div className="h-2 rounded-pill bg-surface-3" role="presentation">
              <div className={cn("h-2 rounded-pill", r.label.startsWith("Cash") ? "bg-neutral" : "bg-brand-aqua")} style={{ width: `${Math.max(pct * 100, 0.5)}%` }} />
            </div>
          </li>
        );
      })}
      <li className="text-[12px] text-fg-muted">Total {formatPrice(valuation.equity, 2)} USDT (paper)</li>
    </ul>
  );
}

function DailyPnl() {
  const daily = usePaperValuation().state.dailyRealized;
  const rows = Object.entries(daily).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 14);
  if (rows.length === 0) return <StateView state="empty" compact title="No realised P&L yet" />;
  return (
    <ul className="divide-y divide-line">
      {rows.map(([d, v]) => (
        <li key={d} className="flex justify-between px-4 py-2 text-[13px]">
          <span className="num text-fg-secondary">{d} <span className="text-fg-muted">IST</span></span>
          <span className={cn("num", v > 0 ? "text-bull" : v < 0 ? "text-bear" : "")}>{formatSigned(v)}</span>
        </li>
      ))}
    </ul>
  );
}

function ProviderName() {
  const p = useBroker((s) => s.status?.india.provider);
  return <>{p ? PROVIDER_LABEL[p] : "Broker"}</>;
}

function BrokerHoldings() {
  const [state, setState] = useState<{ kind: "loading" } | { kind: "ok"; holdings: Holding[]; at: number } | { kind: "error"; message: string }>({ kind: "loading" });
  const connected = useBroker((s) => Boolean(s.status?.india.connected));
  const provider = useBroker((s) => s.status?.india.provider ?? "kite");
  useEffect(() => {
    if (!connected) return;
    fetch(`/api/broker/${provider}/portfolio`, { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json();
        setState(r.ok ? { kind: "ok", holdings: b.holdings, at: b.fetchedAt } : { kind: "error", message: b.error?.message ?? `HTTP ${r.status}` });
      })
      .catch((e: Error) => setState({ kind: "error", message: e.message }));
  }, [connected, provider]);
  const cols: Column<Holding>[] = [
    { key: "s", header: "Symbol", sortValue: (h) => h.tradingsymbol, cell: (h) => <span className="num font-semibold">{h.tradingsymbol}</span> },
    { key: "q", header: "Qty", align: "right", cell: (h) => <span className="num">{h.quantity}</span> },
    { key: "a", header: "Avg ₹", align: "right", hideBelow: "sm", cell: (h) => <span className="num">{formatINR(h.averagePrice)}</span> },
    { key: "l", header: "LTP ₹", align: "right", cell: (h) => <span className="num">{formatINR(h.lastPrice)}</span> },
    { key: "p", header: "P&L ₹", align: "right", sortValue: (h) => h.pnl, cell: (h) => <span className={cn("num", h.pnl >= 0 ? "text-bull" : "text-bear")}>{formatSigned(h.pnl)}</span> },
  ];
  if (state.kind === "loading") return <StateView state="loading" rows={4} />;
  if (state.kind === "error") return <StateView state="error" description={state.message} />;
  return (
    <div>
      <div className="flex justify-end px-3 py-1.5"><AsOf ts={state.at} staleAfterMs={300_000} /></div>
      <Table columns={cols} rows={state.holdings} rowKey={(h) => `${h.exchange}:${h.tradingsymbol}`} caption={`${PROVIDER_LABEL[provider]} holdings`} empty={`No holdings in your ${PROVIDER_LABEL[provider]} account.`} />
    </div>
  );
}

export function PortfolioView() {
  const mounted = useMounted();
  if (!mounted) return <StateView state="loading" rows={8} />;
  return (
    <div className="mx-auto flex max-w-[1700px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Portfolio</h1>
          <p className="text-sm text-fg-secondary">Paper book marked to live prices, plus your broker holdings when connected.</p>
        </div>
        <Link href="/paper"><Button icon="ticket">Open paper trading</Button></Link>
      </div>
      <AccountSummary />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="Allocation" eyebrow="Paper" className="xl:col-span-1"><Allocation /></Panel>
        <Panel title="Realised P&L by day" eyebrow="Paper" padded={false}><DailyPnl /></Panel>
        <Panel title="Recent fills" eyebrow="Paper" padded={false}><FillsTable limit={8} /></Panel>
      </div>
      <Panel title="Broker holdings" eyebrow={<span className="inline-flex items-center gap-2"><ProviderName /> <Badge tone="neutral">Live account</Badge></span>} padded={false}>
        <BrokerGate what="Your broker holdings">
          <BrokerHoldings />
        </BrokerGate>
      </Panel>
    </div>
  );
}
