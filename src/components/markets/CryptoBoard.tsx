"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Table, type Column, PriceCell, ChangeCell, IconButton, StateView, Skeleton } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import { CRYPTO_UNIVERSE } from "@/lib/data/binance";
import { formatCompact, formatPrice } from "@/lib/format";
import { useMounted } from "@/lib/hooks/useNow";
import { changePct, useMarket, type LiveTicker } from "@/lib/store/market";
import { useSettings } from "@/lib/store/settings";
import { useHealth } from "@/lib/store/health";

interface Row {
  symbol: string;
  t: LiveTicker | undefined;
  d: number;
}

export function CryptoBoard({ symbols = CRYPTO_UNIVERSE as readonly string[] }: { symbols?: readonly string[] }) {
  const tickers = useMarket((s) => s.tickers);
  const meta = useMarket((s) => s.meta);
  const watch = useSettings((s) => s.watchlist);
  const toggle = useSettings((s) => s.toggleWatch);
  const mounted = useMounted();
  const ws = useHealth((s) => s.connections["binance-ws"]!);
  const rows: Row[] = useMemo(() => symbols.map((symbol) => ({ symbol, t: tickers[symbol], d: meta[symbol]?.priceDecimals ?? 2 })), [symbols, tickers, meta]);
  const any = rows.some((r) => r.t);
  const last = Math.max(0, ...rows.map((r) => r.t?.receivedAt ?? 0)) || null;

  if (!any) {
    if (ws.status === "error" || ws.status === "disconnected")
      return <StateView state="disconnected" title="Binance stream disconnected" description={`${ws.lastError ?? ""} Retrying automatically — see System for details.`} />;
    return <StateView state="loading" title="Waiting for the first Binance ticks" rows={8} />;
  }

  const cols: Column<Row>[] = [
    {
      key: "star",
      header: <span className="sr-only">Watchlist</span>,
      width: "44px",
      cell: (r) => {
        const on = mounted && watch.includes(r.symbol);
        return (
          <IconButton
            icon="star"
            size="sm"
            label={on ? `Remove ${r.symbol} from watchlist` : `Add ${r.symbol} to watchlist`}
            aria-pressed={on}
            onClick={() => toggle(r.symbol)}
            className={on ? "text-brand-lime-text [&_path]:fill-current" : undefined}
          />
        );
      },
    },
    {
      key: "sym",
      header: "Pair",
      sortValue: (r) => r.symbol,
      cell: (r) => (
        <Link href={`/markets/crypto-${r.symbol}`} className="num font-semibold text-fg hover:text-brand-aqua-text">
          {r.symbol.replace(/USDT$/, "")}
          <span className="text-fg-muted">/USDT</span>
        </Link>
      ),
    },
    { key: "px", header: "Last", align: "right", sortValue: (r) => r.t?.price ?? null, cell: (r) => (r.t ? <PriceCell value={r.t.price} decimals={r.d} /> : <Skeleton className="ml-auto h-4 w-16" />) },
    { key: "chg", header: "24h", align: "right", sortValue: (r) => changePct(r.t), cell: (r) => <ChangeCell value={changePct(r.t)} /> },
    { key: "hi", header: "24h high", align: "right", hideBelow: "md", cell: (r) => <span className="num">{formatPrice(r.t?.high24h, r.d)}</span> },
    { key: "lo", header: "24h low", align: "right", hideBelow: "md", cell: (r) => <span className="num">{formatPrice(r.t?.low24h, r.d)}</span> },
    { key: "vol", header: "Vol (USDT)", align: "right", hideBelow: "lg", sortValue: (r) => r.t?.quoteVolume24h ?? null, cell: (r) => <span className="num">{formatCompact(r.t?.quoteVolume24h)}</span> },
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <p className="text-[12px] text-fg-muted">Binance spot · live miniTicker stream · 24h rolling window</p>
        <AsOf ts={last} />
      </div>
      <Table columns={cols} rows={rows} rowKey={(r) => r.symbol} caption="Crypto spot prices from Binance" />
    </div>
  );
}
