"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { LineChart, PriceChart, type Overlay } from "@/components/charts/PriceChart";
import { Badge, Button, Panel, Select, StateView } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { CRYPTO_UNIVERSE, fetchKlineHistory } from "@/lib/data/binance";
import { formatDateTime, formatPercent, formatPrice } from "@/lib/format";
import {
  annualizedVolatility, atr, bollinger, correlation, excessKurtosis, histogram, logReturns, maxDrawdown, mean, rsi, skewness, sma,
} from "@/lib/indicators";
import { CRYPTO_INTERVALS, INTERVALS, isIntraday, barsPerYear, type Candle, type Interval } from "@/lib/market/types";
import { useActivity } from "@/lib/store/activity";
import { useMarket } from "@/lib/store/market";
import { useSettings } from "@/lib/store/settings";

const CORR_SET = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT"];

function Histogram({ data }: { data: { from: number; to: number; count: number }[] }) {
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <div>
      <div className="flex h-40 items-end gap-[2px]" role="img" aria-label={`Histogram of ${data.reduce((a, d) => a + d.count, 0)} log returns in ${data.length} bins`}>
        {data.map((d, i) => (
          <div key={i} className={cn("flex-1 rounded-t-[2px]", d.to <= 0 ? "bg-bear/70" : d.from >= 0 ? "bg-bull/70" : "bg-neutral/70")} style={{ height: `${(d.count / max) * 100}%` }} title={`${formatPercent(d.from)} … ${formatPercent(d.to)}: ${d.count}`} />
        ))}
      </div>
      <div className="num mt-1 flex justify-between text-[11px] text-fg-muted">
        <span>{formatPercent(data[0]?.from ?? 0)}</span>
        <span>0</span>
        <span>{formatPercent(data[data.length - 1]?.to ?? 0)}</span>
      </div>
    </div>
  );
}

export function ResearchView() {
  const params = useSearchParams();
  const initial = params.get("symbol");
  const [symbol, setSymbol] = useState(initial && (CRYPTO_UNIVERSE as readonly string[]).includes(initial) ? initial : "BTCUSDT");
  const [interval, setInterval_] = useState<Interval>("1d");
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [corr, setCorr] = useState<{ symbols: string[]; m: number[][] } | null>(null);
  const [reload, setReload] = useState(0);
  const setJob = useActivity((s) => s.set);
  const tz = useSettings((s) => s.tz);
  const meta = useMarket((s) => s.meta[symbol]);
  const d = meta?.priceDecimals ?? 2;

  useEffect(() => {
    let alive = true;
    setCandles(null);
    setError(null);
    setJob("research", { state: "running", startedAt: Date.now(), message: `Loading ${symbol} ${interval} history` });
    fetchKlineHistory(symbol, interval, 1000)
      .then((c) => {
        if (!alive) return;
        setCandles(c);
        setFetchedAt(Date.now());
        setJob("research", { state: "done", finishedAt: Date.now(), message: `${symbol} ${interval} · ${c.length} bars analysed` });
      })
      .catch((e: Error) => {
        if (!alive) return;
        setError(e.message);
        setJob("research", { state: "error", finishedAt: Date.now(), message: e.message });
      });
    return () => {
      alive = false;
    };
  }, [symbol, interval, reload, setJob]);

  useEffect(() => {
    let alive = true;
    setCorr(null);
    Promise.all(CORR_SET.map((s) => fetchKlineHistory(s, interval, 365)))
      .then((sets) => {
        if (!alive) return;
        const common = sets.map((cs) => new Map(cs.map((c) => [c.time, c.close])));
        const times = Array.from(common[0]!.keys()).filter((t) => common.every((m) => m.has(t))).sort((a, b) => a - b);
        const rets = common.map((m) => logReturns(times.map((t) => m.get(t)!)));
        setCorr({ symbols: CORR_SET, m: rets.map((a) => rets.map((b) => correlation(a, b))) });
      })
      .catch(() => alive && setCorr({ symbols: [], m: [] }));
    return () => {
      alive = false;
    };
  }, [interval]);

  const stats = useMemo(() => {
    if (!candles || candles.length < 30) return null;
    const close = candles.map((c) => c.close);
    const r = logReturns(close);
    const ppy = barsPerYear(interval, "crypto");
    const r14 = rsi(close, 14);
    const s200 = sma(close, 200);
    const a14 = atr(candles.map((c) => c.high), candles.map((c) => c.low), close, 14);
    const last = close[close.length - 1]!;
    const lastSma = s200[s200.length - 1]!;
    return {
      last,
      vol: annualizedVolatility(r, ppy),
      meanRet: mean(r),
      skew: skewness(r),
      kurt: excessKurtosis(r),
      mdd: maxDrawdown(close).maxDrawdown,
      rsi: r14[r14.length - 1]!,
      distSma: Number.isFinite(lastSma) ? last / lastSma - 1 : NaN,
      atrPct: a14[a14.length - 1]! / last,
      hist: histogram(r, 40),
      rsiSeries: candles.map((c, i) => ({ time: c.time, value: r14[i]! })).filter((x) => Number.isFinite(x.value)),
    };
  }, [candles, interval]);

  const overlays: Overlay[] = useMemo(() => {
    if (!candles) return [];
    const bb = bollinger(candles.map((c) => c.close), 20, 2);
    return [
      { id: "u", title: "BB upper", color: "violet", values: candles.map((c, i) => ({ time: c.time, value: bb.upper[i]! })) },
      { id: "m", title: "BB mid", color: "warn", values: candles.map((c, i) => ({ time: c.time, value: bb.mid[i]! })) },
      { id: "l", title: "BB lower", color: "violet", values: candles.map((c, i) => ({ time: c.time, value: bb.lower[i]! })) },
    ];
  }, [candles]);

  return (
    <div className="mx-auto flex max-w-[1700px] flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Research</h1>
          <p className="text-sm text-fg-secondary">Indicator and statistics tools computed in your browser on real Binance candles.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Select label="Symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)} options={CRYPTO_UNIVERSE.map((s) => ({ value: s, label: s }))} wrapperClassName="w-[150px]" />
          <Select label="Interval" value={interval} onChange={(e) => setInterval_(e.target.value as Interval)} options={INTERVALS.filter((i) => CRYPTO_INTERVALS.includes(i.id)).map((i) => ({ value: i.id, label: i.label }))} wrapperClassName="w-[110px]" />
        </div>
      </div>
      {error ? (
        <Panel><StateView state="error" description={error} action={<Button onClick={() => setReload((n) => n + 1)}>Retry</Button>} /></Panel>
      ) : !candles || !stats ? (
        <Panel><StateView state="loading" title="Loading history" rows={10} /></Panel>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-fg-muted">
            <Badge tone="aqua">Real data</Badge>
            <span className="num">{candles.length} bars · {formatDateTime(candles[0]!.time * 1000, tz)} → {formatDateTime(candles[candles.length - 1]!.time * 1000, tz)} · fetched {fetchedAt ? formatDateTime(fetchedAt, tz, true) : "—"}</span>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["Last close", formatPrice(stats.last, d)],
              ["Ann. volatility", formatPercent(stats.vol, 1, false)],
              ["Mean log return / bar", formatPercent(stats.meanRet, 3)],
              ["Max drawdown", formatPercent(-stats.mdd, 1)],
              ["RSI(14)", Number.isFinite(stats.rsi) ? stats.rsi.toFixed(1) : "—"],
              ["vs SMA(200)", Number.isFinite(stats.distSma) ? formatPercent(stats.distSma) : "n/a"],
              ["ATR(14) % of price", formatPercent(stats.atrPct, 2, false)],
              ["Skewness", stats.skew.toFixed(2)],
              ["Excess kurtosis", stats.kurt.toFixed(2)],
              ["Observations", String(candles.length - 1)],
            ].map(([k, v]) => (
              <div key={k} className="panel px-3 py-2.5">
                <dt className="eyebrow">{k}</dt>
                <dd className="num mt-1 text-[15px] font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel title="Price with Bollinger Bands (20, 2σ)" padded>
              <PriceChart candles={candles} overlays={overlays} decimals={d} height={360} ariaLabel={`${symbol} ${interval} price with Bollinger Bands`} intraday={isIntraday(interval)} />
            </Panel>
            <div className="flex flex-col gap-4">
              <Panel title="Return distribution" eyebrow="Log returns per bar" padded>
                <Histogram data={stats.hist} />
              </Panel>
              <Panel title="RSI(14)" padded>
                <LineChart points={stats.rsiSeries} decimals={1} height={150} color="violet" ariaLabel={`${symbol} RSI 14, latest ${stats.rsi.toFixed(1)}`} />
              </Panel>
            </div>
          </div>
        </>
      )}
      <Panel title="Correlation matrix" eyebrow={`Log returns · ${interval} · last 365 bars`} padded>
        {!corr ? (
          <StateView state="loading" rows={4} />
        ) : corr.symbols.length === 0 ? (
          <StateView state="error" compact description="Could not load comparison series." />
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[520px] text-[12px]">
              <caption className="sr-only">Pearson correlation of log returns</caption>
              <thead>
                <tr>
                  <th scope="col" className="p-2"><span className="sr-only">Symbol</span></th>
                  {corr.symbols.map((s) => <th key={s} scope="col" className="p-2 text-right font-medium text-fg-muted">{s.replace("USDT", "")}</th>)}
                </tr>
              </thead>
              <tbody>
                {corr.symbols.map((s, i) => (
                  <tr key={s}>
                    <th scope="row" className="p-2 text-left font-medium text-fg-muted">{s.replace("USDT", "")}</th>
                    {corr.m[i]!.map((v, j) => (
                      <td key={j} className="p-1 text-right">
                        <span className="block rounded-xs px-2 py-1 text-fg" style={{ background: `rgb(var(--brand-violet) / ${Math.max(0, v) * 0.45})` }}>{Number.isFinite(v) ? v.toFixed(2) : "—"}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
