"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { PriceChart, type Overlay, type PriceChartHandle } from "@/components/charts/PriceChart";
import { Badge, Button, ChangeCell, IconButton, Panel, PriceCell, StateView, Switch, Tabs } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import { fetchKlines, parseDepth, type DepthSnapshot, type KlineMsg } from "@/lib/data/binance";
import { getBinanceFeed } from "@/lib/data/binance-feed";
import { formatCompact, formatPrice } from "@/lib/format";
import { ema } from "@/lib/indicators";
import { CRYPTO_INTERVALS, INTERVALS, isIntraday, type Candle, type Interval } from "@/lib/market/types";
import { useMounted } from "@/lib/hooks/useNow";
import { changePct, useMarket } from "@/lib/store/market";
import { useSettings } from "@/lib/store/settings";

export function CryptoSymbol({ symbol }: { symbol: string }) {
  const [interval, setInterval_] = useState<Interval>("15m");
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [showEma, setShowEma] = useState(true);
  const [depth, setDepth] = useState<{ d: DepthSnapshot; at: number } | null>(null);
  const chartRef = useRef<PriceChartHandle>(null);
  const t = useMarket((s) => s.tickers[symbol]);
  const meta = useMarket((s) => s.meta[symbol]);
  const d = meta?.priceDecimals ?? 2;
  const watch = useSettings((s) => s.watchlist);
  const toggle = useSettings((s) => s.toggleWatch);
  const mounted = useMounted();

  useEffect(() => {
    let alive = true;
    setCandles(null);
    setError(null);
    fetchKlines(symbol, interval, { limit: 500 })
      .then((c) => alive && setCandles(c))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [symbol, interval, reload]);

  // Live kline updates
  useEffect(() => {
    if (!candles) return;
    const feed = getBinanceFeed();
    return feed.subscribe(`${symbol}@kline_${interval}`, (raw) => {
      const k = (raw as KlineMsg).k;
      chartRef.current?.update({ time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v });
    });
  }, [symbol, interval, candles]);

  // Order book (top 10, 1s)
  useEffect(() => {
    const feed = getBinanceFeed();
    return feed.subscribe(`${symbol}@depth10`, (raw) => setDepth({ d: parseDepth(raw as Parameters<typeof parseDepth>[0]), at: Date.now() }));
  }, [symbol]);

  const overlays: Overlay[] = useMemo(() => {
    if (!candles || !showEma) return [];
    const closes = candles.map((c) => c.close);
    const e20 = ema(closes, 20);
    const e50 = ema(closes, 50);
    return [
      { id: "ema20", title: "EMA 20", color: "violet", values: candles.map((c, i) => ({ time: c.time, value: e20[i]! })) },
      { id: "ema50", title: "EMA 50", color: "lime", values: candles.map((c, i) => ({ time: c.time, value: e50[i]! })) },
    ];
  }, [candles, showEma]);

  const on = mounted && watch.includes(symbol);
  const base = meta?.base ?? symbol.replace(/USDT$/, "");
  const quote = meta?.quote ?? "USDT";

  return (
    <div className="mx-auto flex max-w-[1700px] flex-col gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="text-[12px] text-fg-muted">
            <Link href="/markets?tab=crypto" className="hover:text-fg">Markets</Link> / Crypto
          </nav>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="num text-2xl font-semibold">
              {base}
              <span className="text-fg-muted">/{quote}</span>
            </h1>
            <Badge tone="aqua">Binance spot</Badge>
            {meta ? <Badge tone="neutral">Tick {meta.tickSize}</Badge> : null}
            <IconButton icon="star" size="sm" label={on ? "Remove from watchlist" : "Add to watchlist"} aria-pressed={on} onClick={() => toggle(symbol)} className={on ? "text-brand-lime-text [&_path]:fill-current" : undefined} />
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <div className="flex flex-col items-start md:items-end">
            {t ? <PriceCell value={t.price} decimals={d} size="xl" reference={t.open24h} /> : <span className="num text-2xl text-fg-muted">—</span>}
            <AsOf ts={t?.receivedAt} />
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
        {[
          ["24h change", <ChangeCell key="c" value={changePct(t)} />],
          ["24h high", <span key="h" className="num">{formatPrice(t?.high24h, d)}</span>],
          ["24h low", <span key="l" className="num">{formatPrice(t?.low24h, d)}</span>],
          [`24h vol (${base})`, <span key="v" className="num">{formatCompact(t?.volume24h)}</span>],
          [`24h vol (${quote})`, <span key="q" className="num">{formatCompact(t?.quoteVolume24h)}</span>],
          ["Status", <span key="s" className="num">{meta?.status ?? "—"}</span>],
        ].map(([k, v]) => (
          <div key={String(k)} className="panel px-3 py-2">
            <dt className="eyebrow">{k}</dt>
            <dd className="mt-0.5 text-[14px] text-fg">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel
          title="Price"
          padded={false}
          actions={
            <>
              <Tabs idBase="ivl" size="sm" label="Interval" controlsPanels={false} items={INTERVALS.filter((i) => CRYPTO_INTERVALS.includes(i.id)).map((i) => ({ id: i.id, label: i.label }))} value={interval} onChange={(v) => setInterval_(v as Interval)} />
              <div className="w-[150px]">
                <Switch checked={showEma} onChange={setShowEma} label="EMA 20/50" />
              </div>
            </>
          }
        >
          <div className="p-2">
            {error ? (
              <StateView state="error" title="Could not load candles" description={error} action={<Button onClick={() => setReload((n) => n + 1)}>Retry</Button>} />
            ) : !candles ? (
              <StateView state="loading" rows={10} />
            ) : (
              <PriceChart ref={chartRef} candles={candles} decimals={d} overlays={overlays} ariaLabel={`${symbol} ${interval} candlestick chart, ${candles.length} bars`} height={540} intraday={isIntraday(interval)} />
            )}
          </div>
        </Panel>
        <Panel title="Order book" eyebrow="Top 10 · Binance" padded={false} actions={<AsOf ts={depth?.at} staleAfterMs={5000} />}>
          {!depth ? <StateView state="loading" rows={10} /> : <DepthTable depth={depth.d} decimals={d} qtyDecimals={meta?.qtyDecimals ?? 4} />}
        </Panel>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`/paper?symbol=${symbol}`}><Button variant="primary" icon="ticket">Paper trade {base}</Button></Link>
        <Link href={`/research?symbol=${symbol}`}><Button icon="flask">Research {base}</Button></Link>
      </div>
    </div>
  );
}

function DepthTable({ depth, decimals, qtyDecimals }: { depth: DepthSnapshot; decimals: number; qtyDecimals: number }) {
  const max = Math.max(...depth.bids.map((b) => b.qty), ...depth.asks.map((a) => a.qty), 1e-12);
  const spread = depth.asks[0] && depth.bids[0] ? depth.asks[0].price - depth.bids[0].price : null;
  const row = (side: "bid" | "ask", p: number, q: number) => (
    <tr key={`${side}${p}`} className="relative">
      <td className={`num relative px-3 py-1 text-[12.5px] ${side === "bid" ? "text-bull" : "text-bear"}`}>
        <span aria-hidden className={`absolute inset-y-0.5 right-0 ${side === "bid" ? "bg-bull/10" : "bg-bear/10"}`} style={{ width: `${(q / max) * 100}%` }} />
        <span className="relative">{formatPrice(p, decimals)}</span>
      </td>
      <td className="num px-3 py-1 text-right text-[12.5px] text-fg-secondary">{formatPrice(q, Math.min(qtyDecimals, 5))}</td>
    </tr>
  );
  return (
    <table className="w-full">
      <caption className="sr-only">Order book: asks then bids</caption>
      <thead>
        <tr>
          <th scope="col" className="eyebrow px-3 py-1.5 text-left">Price</th>
          <th scope="col" className="eyebrow px-3 py-1.5 text-right">Qty</th>
        </tr>
      </thead>
      <tbody>
        {[...depth.asks].reverse().map((a) => row("ask", a.price, a.qty))}
        <tr>
          <td colSpan={2} className="num border-y border-line bg-surface-2 px-3 py-1 text-center text-[11px] text-fg-muted">
            Spread {spread === null ? "—" : formatPrice(spread, decimals)}
          </td>
        </tr>
        {depth.bids.map((b) => row("bid", b.price, b.qty))}
      </tbody>
    </table>
  );
}
