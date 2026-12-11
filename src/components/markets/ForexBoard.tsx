"use client";
import Link from "next/link";
import { Badge, Button, ChangeCell, PriceCell, StateView, Table, type Column } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import { fxDecimals, type FxRate } from "@/lib/data/frankfurter";
import { formatDate } from "@/lib/format";
import { useFx } from "@/lib/store/fx";
import { changePct, useMarket } from "@/lib/store/market";
import { CRYPTO_FX_PAIRS } from "@/lib/data/binance";

export function ForexBoard() {
  const { rates, asOf, fetchedAt, error } = useFx();
  const tickers = useMarket((s) => s.tickers);
  const meta = useMarket((s) => s.meta);
  const cols: Column<FxRate>[] = [
    {
      key: "pair",
      header: "Pair",
      sortValue: (r) => r.pair,
      cell: (r) => (
        <Link href={`/markets/fx-${r.pair}`} className="num font-semibold text-fg hover:text-brand-aqua-text">
          {r.base}/{r.quote}
        </Link>
      ),
    },
    { key: "rate", header: "Reference rate", align: "right", sortValue: (r) => r.rate, cell: (r) => <PriceCell value={r.rate} decimals={fxDecimals(r.quote)} reference={r.prevRate} /> },
    { key: "chg", header: "vs prior fixing", align: "right", sortValue: (r) => (r.prevRate ? r.rate / r.prevRate - 1 : null), cell: (r) => <ChangeCell value={r.prevRate ? r.rate / r.prevRate - 1 : null} /> },
    { key: "date", header: "Fixing date", align: "right", hideBelow: "md", cell: (r) => <span className="num text-fg-secondary">{r.date}</span> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">ECB reference rate</Badge>
            <Badge tone="neutral">Daily</Badge>
            <Badge tone="warn">Not tradable</Badge>
          </div>
          <span className="num text-[11px] text-fg-muted">
            Fixing {asOf ? formatDate(new Date(`${asOf}T14:15:00Z`).getTime(), "Europe/Berlin") : "—"} ~16:00 CET · <AsOf ts={fetchedAt} prefix="fetched" staleAfterMs={3600_000} />
          </span>
        </div>
        {error && rates.length === 0 ? (
          <StateView state="error" title="ECB rates unavailable" description={error} action={<Button onClick={() => window.dispatchEvent(new Event("twai:reload-ecb"))}>Retry</Button>} />
        ) : rates.length === 0 ? (
          <StateView state="loading" rows={8} />
        ) : (
          <Table columns={cols} rows={rates} rowKey={(r) => r.pair} caption="ECB euro foreign exchange reference rates (cross rates)" />
        )}
        <p className="px-3 pt-2 text-[12px] text-fg-muted">
          Source: European Central Bank via Frankfurter. Non-EUR pairs are cross rates computed from EUR fixings. Published once per TARGET
          business day for information only — not prices you can trade at.
        </p>
      </div>
      <div className="rounded-md border border-line">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <h3 className="text-[13px] font-semibold">Live stablecoin proxies</h3>
          <Badge tone="aqua">Live</Badge>
          <Badge tone="neutral">Crypto venue</Badge>
        </div>
        <ul className="divide-y divide-line">
          {CRYPTO_FX_PAIRS.map((s) => {
            const t = tickers[s];
            return (
              <li key={s} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <Link href={`/markets/crypto-${s}`} className="num text-[13px] font-semibold hover:text-brand-aqua-text">
                  {s.replace("USDT", "")}/USDT
                </Link>
                <span className="flex items-center gap-3">
                  {t ? <PriceCell value={t.price} decimals={meta[s]?.priceDecimals ?? 4} /> : <span className="num text-fg-muted">—</span>}
                  <span className="w-[72px] text-right"><ChangeCell value={changePct(t)} /></span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-line px-3 py-2 text-[12px] text-fg-muted">
          Binance spot prices of fiat vs USDT stablecoin. Useful as a live proxy; not interbank FX and USDT ≠ USD exactly.
        </p>
      </div>
    </div>
  );
}
