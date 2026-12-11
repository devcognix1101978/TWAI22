"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Table, type Column, PriceCell, ChangeCell, StateView, Button } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import type { BrokerQuote } from "@/lib/brokers/types";
import { formatCompact } from "@/lib/format";
import { useKiteInstruments, useKiteQuotes } from "@/lib/hooks/useKite";
import { PROVIDER_LOGIN_HREF, useBroker } from "@/lib/store/broker";

function QuoteTable({ instruments, caption, venue }: { instruments: string[]; caption: string; venue: "nse" | "bse" | "mcx" }) {
  const connected = useBroker((s) => Boolean(s.status?.india.connected));
  const provider = useBroker((s) => s.status?.india.provider ?? "kite");
  const { state, tickAt } = useKiteQuotes(instruments, connected);
  const rows = useMemo(() => (state.kind === "ok" ? instruments.map((i) => state.quotes[i]).filter((q): q is BrokerQuote => Boolean(q)) : []), [state, instruments]);
  const cols: Column<BrokerQuote>[] = [
    {
      key: "sym",
      header: "Instrument",
      cell: (q) => {
        const sym = q.instrument.split(":")[1] ?? q.instrument;
        return (
          <Link className="num font-semibold text-fg hover:text-brand-aqua-text" href={`/markets/${venue}-${encodeURIComponent(sym)}`}>
            {sym}
          </Link>
        );
      },
      sortValue: (q) => q.instrument,
    },
    { key: "ltp", header: "LTP ₹", align: "right", cell: (q) => <PriceCell value={q.lastPrice} reference={q.close} />, sortValue: (q) => q.lastPrice },
    { key: "chg", header: "Chg", align: "right", cell: (q) => <ChangeCell value={q.close ? q.lastPrice / q.close - 1 : null} />, sortValue: (q) => (q.close ? q.lastPrice / q.close - 1 : null) },
    { key: "hi", header: "High", align: "right", hideBelow: "md", cell: (q) => <span className="num">{q.high.toFixed(2)}</span> },
    { key: "lo", header: "Low", align: "right", hideBelow: "md", cell: (q) => <span className="num">{q.low.toFixed(2)}</span> },
    { key: "vol", header: "Volume", align: "right", hideBelow: "lg", cell: (q) => <span className="num">{q.volume === null ? "—" : formatCompact(q.volume)}</span>, sortValue: (q) => q.volume },
  ];
  if (state.kind === "loading" || state.kind === "idle") return <StateView state="loading" rows={6} />;
  if (state.kind === "error")
    return state.code === "login_required" ? (
      <StateView state="disconnected" title="Broker session expired" description={state.message} action={<a href={PROVIDER_LOGIN_HREF[provider]}><Button variant="primary">Sign in again</Button></a>} />
    ) : state.code === "http_403" || /permission|insufficient/i.test(state.message) ? (
      <StateView state="permission-denied" description={state.message} />
    ) : (
      <StateView state="error" description={state.message} />
    );
  return (
    <div>
      <div className="flex justify-end px-3 py-1.5">
        <AsOf ts={tickAt ?? state.fetchedAt} staleAfterMs={15_000} />
      </div>
      <Table columns={cols} rows={rows} rowKey={(q) => q.instrument} caption={caption} empty="Broker returned no quotes for these instruments." />
    </div>
  );
}

export function KiteEquityBoard({ instruments, caption, venue }: { instruments: string[]; caption: string; venue: "nse" | "bse" }) {
  return <QuoteTable instruments={instruments} caption={caption} venue={venue} />;
}

export function KiteMcxBoard({ underlyings }: { underlyings: string[] }) {
  const connected = useBroker((s) => Boolean(s.status?.india.connected));
  const inst = useKiteInstruments("MCX", { underlyings }, connected);
  if (inst.kind === "loading" || inst.kind === "idle") return <StateView state="loading" title="Resolving front-month MCX futures" />;
  if (inst.kind === "error") return <StateView state="error" description={inst.message} />;
  if (inst.instruments.length === 0) return <StateView state="empty" description="No active MCX futures found for these underlyings." />;
  return <QuoteTable instruments={inst.instruments.map((i) => `MCX:${i.tradingsymbol}`)} caption="MCX front-month futures" venue="mcx" />;
}
