"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LineChart } from "@/components/charts/PriceChart";
import { Badge, Panel, StateView } from "@/components/ui";
import { FX_PAIRS, fetchFxSeries, fxDecimals } from "@/lib/data/frankfurter";
import { formatPercent, formatPrice } from "@/lib/format";

export function FxSymbol({ pair }: { pair: string }) {
  const base = pair.slice(0, 3);
  const quote = pair.slice(3, 6);
  const known = FX_PAIRS.some((p) => p.base === base && p.quote === quote) || /^[A-Z]{6}$/.test(pair);
  const [series, setSeries] = useState<{ date: string; value: number }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!known) return;
    let alive = true;
    fetchFxSeries(base, quote, 365)
      .then((s) => alive && setSeries(s))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [base, quote, known]);
  const d = fxDecimals(quote);
  const last = series?.[series.length - 1];
  const first = series?.[0];
  const hi = series ? Math.max(...series.map((s) => s.value)) : null;
  const lo = series ? Math.min(...series.map((s) => s.value)) : null;
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      <div>
        <nav aria-label="Breadcrumb" className="text-[12px] text-fg-muted">
          <Link href="/markets?tab=forex" className="hover:text-fg">Markets</Link> / Forex
        </nav>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="num text-2xl font-semibold">{base}/{quote}</h1>
          <Badge tone="info">ECB reference rate</Badge>
          <Badge tone="warn">Daily · not tradable</Badge>
        </div>
      </div>
      {!known ? (
        <StateView state="empty" title="Unknown pair" />
      ) : error ? (
        <StateView state="error" description={error} />
      ) : !series ? (
        <StateView state="loading" rows={10} />
      ) : series.length === 0 ? (
        <StateView state="empty" title="No fixings returned" description="The ECB does not publish this pair." />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {[
              ["Last fixing", `${formatPrice(last!.value, d)}`, last!.date],
              ["1y change", formatPercent(last!.value / first!.value - 1), `since ${first!.date}`],
              ["1y high", formatPrice(hi, d), ""],
              ["1y low", formatPrice(lo, d), ""],
            ].map(([k, v, s]) => (
              <div key={k} className="panel px-3 py-2">
                <dt className="eyebrow">{k}</dt>
                <dd className="num mt-0.5 text-[15px] text-fg">{v}</dd>
                {s ? <dd className="num text-[11px] text-fg-muted">{s}</dd> : null}
              </div>
            ))}
          </dl>
          <Panel title="Daily ECB fixings · 1 year" padded>
            <LineChart
              points={series.map((s) => ({ time: Math.floor(new Date(`${s.date}T14:15:00Z`).getTime() / 1000), value: s.value }))}
              decimals={d}
              height={380}
              ariaLabel={`${base}/${quote} ECB daily reference rate, ${series.length} fixings`}
            />
            <p className="mt-2 text-[12px] text-fg-muted">One point per TARGET business day (~16:00 CET). No intraday data — this is a reference rate, not a market quote.</p>
          </Panel>
        </>
      )}
    </div>
  );
}
