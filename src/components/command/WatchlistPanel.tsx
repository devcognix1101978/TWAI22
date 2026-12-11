"use client";
import Link from "next/link";
import { Panel, PriceCell, ChangeCell, Skeleton, Button, StateView } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import { useMounted } from "@/lib/hooks/useNow";
import { useMarket, changePct } from "@/lib/store/market";
import { useSettings } from "@/lib/store/settings";
import { PROVIDER_LABEL, PROVIDER_LOGIN_HREF, useBroker } from "@/lib/store/broker";
import { formatCompact } from "@/lib/format";

export function WatchlistPanel() {
  const mounted = useMounted();
  const list = useSettings((s) => s.watchlist);
  const tickers = useMarket((s) => s.tickers);
  const meta = useMarket((s) => s.meta);
  const lastTs = Math.max(0, ...list.map((s) => tickers[s]?.receivedAt ?? 0)) || null;
  return (
    <Panel
      title="Watchlist"
      eyebrow="Crypto · Binance spot (live)"
      padded={false}
      actions={<AsOf ts={lastTs} />}
      footer={<Link href="/markets?tab=crypto" className="text-brand-aqua-text hover:underline">Edit in Markets →</Link>}
    >
      {!mounted ? (
        <div className="p-4"><Skeleton className="h-40 w-full" /></div>
      ) : list.length === 0 ? (
        <StateView state="empty" compact title="Watchlist is empty" description="Star symbols in Markets to pin them here." />
      ) : (
        <ul className="divide-y divide-line">
          {list.map((sym) => {
            const t = tickers[sym];
            const d = meta[sym]?.priceDecimals ?? 2;
            return (
              <li key={sym}>
                <Link href={`/markets/crypto-${sym}`} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                  <span className="min-w-0">
                    <span className="num block text-[13px] font-semibold text-fg">{sym.replace(/USDT$/, "")}<span className="text-fg-muted">/USDT</span></span>
                    <span className="num block text-[11px] text-fg-muted">Vol {t ? formatCompact(t.quoteVolume24h) : "—"}</span>
                  </span>
                  {t ? <PriceCell value={t.price} decimals={d} /> : <Skeleton className="h-4 w-20" label={`Waiting for ${sym}`} />}
                  <span className="w-[72px] text-right">{t ? <ChangeCell value={changePct(t)} /> : null}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function IndiaWatchPanel() {
  const status = useBroker((s) => s.status);
  if (!status) return (
    <Panel title="India · NSE / BSE" eyebrow="Equities" ><Skeleton className="h-20 w-full" /></Panel>
  );
  const k = status.india;
  const label = k.provider ? PROVIDER_LABEL[k.provider] : "broker";
  return (
    <Panel title="India · NSE / BSE / MCX" eyebrow="Via your broker" padded={false}>
      {!k.configured ? (
        <StateView
          state="not-configured"
          compact
          title="Broker not configured"
          description="Indian market data comes only from your own broker API (Angel One or Kite). No quotes are shown until it is connected."
          action={<Link href="/settings#broker"><Button size="sm" variant="primary" icon="plug">Connect broker</Button></Link>}
        />
      ) : !k.connected ? (
        <StateView
          state="disconnected"
          compact
          title={`${label} sign-in required`}
          description={k.provider === "angel" ? "Angel One sessions end at midnight IST." : "Kite access tokens expire daily at 06:00 IST."}
          action={<a href={k.provider ? PROVIDER_LOGIN_HREF[k.provider] : "/settings#broker"}><Button size="sm" variant="primary" icon="plug">{`Sign in to ${label}`}</Button></a>}
        />
      ) : (
        <StateView state="empty" compact title={`${label} · ${k.userName ?? "connected"}`} description="Open Markets for live NSE, BSE and MCX quotes." action={<Link href="/markets?tab=india"><Button size="sm">Open India markets</Button></Link>} />
      )}
    </Panel>
  );
}
