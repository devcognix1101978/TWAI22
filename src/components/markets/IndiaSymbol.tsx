"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PriceChart } from "@/components/charts/PriceChart";
import { Badge, Panel, PriceCell, StateView, ChangeCell } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import { BrokerGate } from "@/components/common/BrokerGate";
import type { Candle } from "@/lib/market/types";
import { formatCompact, formatINR } from "@/lib/format";
import { useKiteInstruments, useKiteQuotes } from "@/lib/hooks/useKite";
import { PROVIDER_LABEL, useBroker } from "@/lib/store/broker";

function Inner({ venue, symbol }: { venue: "nse" | "bse" | "mcx"; symbol: string }) {
  const exchange = venue.toUpperCase() as "NSE" | "BSE" | "MCX";
  const inst = `${exchange}:${symbol}`;
  const connected = useBroker((s) => Boolean(s.status?.india.connected));
  const provider = useBroker((s) => s.status?.india.provider ?? "kite");
  const instruments = useMemo(() => [inst], [inst]);
  const { state, tickAt } = useKiteQuotes(instruments, connected, 3000);
  const meta = useKiteInstruments(exchange, { symbols: [symbol] }, connected);
  const token = meta.kind === "ok" ? meta.instruments[0]?.token : undefined;
  const tick = meta.kind === "ok" ? meta.instruments[0]?.tickSize : undefined;
  const [hist, setHist] = useState<{ kind: "loading" } | { kind: "ok"; candles: Candle[] } | { kind: "error"; message: string; code?: string }>({ kind: "loading" });
  useEffect(() => {
    if (!token) return;
    let alive = true;
    const url =
      provider === "angel"
        ? `/api/broker/angel/historical?exchange=${exchange}&token=${token}&interval=day&days=365`
        : `/api/broker/kite/historical?token=${token}&interval=day&days=365`;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json();
        if (!alive) return;
        if (!r.ok) setHist({ kind: "error", message: b.error?.message ?? `HTTP ${r.status}`, code: b.error?.code });
        else setHist({ kind: "ok", candles: b.candles });
      })
      .catch((e: Error) => alive && setHist({ kind: "error", message: e.message }));
    return () => {
      alive = false;
    };
  }, [token, provider, exchange]);
  const q = state.kind === "ok" ? state.quotes[inst] : undefined;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge tone="lime">{PROVIDER_LABEL[provider]}</Badge>
          {tick ? <Badge tone="neutral">Tick {tick}</Badge> : null}
        </div>
        <div className="flex flex-col items-end">
          {q ? <PriceCell value={q.lastPrice} reference={q.close} size="xl" /> : <span className="num text-2xl text-fg-muted">—</span>}
          <AsOf ts={tickAt ?? (state.kind === "ok" ? state.fetchedAt : null)} staleAfterMs={15_000} />
        </div>
      </div>
      {state.kind === "error" ? <StateView state="error" description={state.message} /> : null}
      {q ? (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Change", <ChangeCell key="c" value={q.close ? q.lastPrice / q.close - 1 : null} />],
            ["Open", formatINR(q.open)],
            ["High", formatINR(q.high)],
            ["Low", formatINR(q.low)],
            ["Prev close", formatINR(q.close)],
            ["Volume", q.volume === null ? "—" : formatCompact(q.volume)],
          ].map(([k, v]) => (
            <div key={String(k)} className="panel px-3 py-2">
              <dt className="eyebrow">{k}</dt>
              <dd className="num mt-0.5 text-[14px]">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Daily candles · 1y" padded={false}>
          <div className="p-2">
            {!token ? (
              <StateView state={meta.kind === "error" ? "error" : "loading"} description={meta.kind === "error" ? meta.message : undefined} />
            ) : hist.kind === "loading" ? (
              <StateView state="loading" rows={8} />
            ) : hist.kind === "error" ? (
              <StateView
                state={/permission|subscription|insufficient/i.test(hist.message) ? "permission-denied" : "error"}
                description={provider === "kite" ? `${hist.message} (Kite historical data needs the paid Kite Connect plan.)` : hist.message}
              />
            ) : (
              <PriceChart candles={hist.candles} intraday={false} ariaLabel={`${inst} daily candlestick chart`} />
            )}
          </div>
        </Panel>
        <Panel title="Market depth" eyebrow={`Top 5 · ${PROVIDER_LABEL[provider]}`} padded={false}>
          {q?.depth ? (
            <table className="w-full">
              <caption className="sr-only">Bid and ask depth</caption>
              <thead>
                <tr>
                  <th scope="col" className="eyebrow px-3 py-1.5 text-left">Bid</th>
                  <th scope="col" className="eyebrow px-3 py-1.5 text-right">Qty</th>
                  <th scope="col" className="eyebrow px-3 py-1.5 text-left">Ask</th>
                  <th scope="col" className="eyebrow px-3 py-1.5 text-right">Qty</th>
                </tr>
              </thead>
              <tbody>
                {q.depth.buy.map((b, i) => (
                  <tr key={i}>
                    <td className="num px-3 py-1 text-bull">{formatINR(b.price)}</td>
                    <td className="num px-3 py-1 text-right">{b.quantity}</td>
                    <td className="num px-3 py-1 text-bear">{formatINR(q.depth!.sell[i]?.price)}</td>
                    <td className="num px-3 py-1 text-right">{q.depth!.sell[i]?.quantity ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <StateView state={state.kind === "loading" ? "loading" : "empty"} compact title="No depth available" description="Depth arrives with full-mode quotes." />
          )}
        </Panel>
      </div>
    </div>
  );
}

export function IndiaSymbol({ venue, symbol }: { venue: "nse" | "bse" | "mcx"; symbol: string }) {
  const tab = venue === "mcx" ? "commodities" : "india";
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div>
        <nav aria-label="Breadcrumb" className="text-[12px] text-fg-muted">
          <Link href={`/markets?tab=${tab}`} className="hover:text-fg">Markets</Link> / {venue.toUpperCase()}
        </nav>
        <h1 className="num mt-1 text-2xl font-semibold">
          {symbol} <span className="text-fg-muted">· {venue.toUpperCase()}</span>
        </h1>
      </div>
      <Panel padded={false}>
        <BrokerGate what={`${venue.toUpperCase()} data for ${symbol}`}>
          <div className="p-4">
            <Inner venue={venue} symbol={symbol} />
          </div>
        </BrokerGate>
      </Panel>
    </div>
  );
}
