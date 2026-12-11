"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { LineChart, PriceChart, type ChartMarker } from "@/components/charts/PriceChart";
import { Badge, Button, Input, Panel, Select, StateView, Table, type Column } from "@/components/ui";
import { runBacktest, type BacktestResult, type Trade } from "@/lib/backtest/engine";
import { fetchKlineHistory } from "@/lib/data/binance";
import { fetchIndiaHistory, type IndiaExchange } from "@/lib/data/india-history";
import { formatDateTime, formatDuration, formatPercent, formatPrice } from "@/lib/format";
import { isIntraday, intervalLabel, type Candle } from "@/lib/market/types";
import { useMounted } from "@/lib/hooks/useNow";
import { useActivity } from "@/lib/store/activity";
import { useBroker } from "@/lib/store/broker";
import { useMarket } from "@/lib/store/market";
import { useSettings } from "@/lib/store/settings";
import { useStrategies } from "@/lib/store/strategies";
import { warmupBars } from "@/lib/strategy/evaluate";
import { conditionLabel, isIndiaVenue, type Strategy } from "@/lib/strategy/types";
import { PROVIDER_LABEL } from "@/lib/store/broker";
import { cn } from "@/components/ui/cn";

const BAR_OPTIONS = [500, 1000, 2000, 3000, 5000];

interface Run {
  strategy: Strategy;
  candles: Candle[];
  result: BacktestResult;
  ms: number;
  fetchedAt: number;
  /** Where the candles came from, e.g. "Binance klines" or "Angel One SmartAPI · NSE:RELIANCE-EQ". */
  source: string;
}

function Metric({ label, value, tone, hint }: { label: string; value: string; tone?: "bull" | "bear"; hint?: string }) {
  return (
    <div className="panel px-3 py-2.5">
      <dt className="eyebrow">{label}</dt>
      <dd className={cn("num mt-1 text-lg font-semibold", tone === "bull" && "text-bull", tone === "bear" && "text-bear")}>{value}</dd>
      {hint ? <dd className="text-[11px] text-fg-muted">{hint}</dd> : null}
    </div>
  );
}

export function BacktestView() {
  const params = useSearchParams();
  const mounted = useMounted();
  const strategies = useStrategies((s) => s.strategies);
  const tz = useSettings((s) => s.tz);
  const job = useActivity((s) => s.backtest);
  const setJob = useActivity((s) => s.set);
  const gemini = useBroker((s) => s.status?.gemini);
  const india = useBroker((s) => s.status?.india);
  const meta = useMarket((s) => s.meta);
  const [id, setId] = useState<string>("");
  const [bars, setBars] = useState(2000);
  const [capital, setCapital] = useState(10_000);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [explain, setExplain] = useState<{ state: "idle" | "loading" | "done" | "error"; text?: string }>({ state: "idle" });

  useEffect(() => {
    if (!mounted) return;
    const want = params.get("id");
    if (want && strategies.some((s) => s.id === want)) setId(want);
    else if (!id && strategies[0]) setId(strategies[0].id);
  }, [mounted, params, strategies, id]);

  const strategy = strategies.find((s) => s.id === id);

  const start = async () => {
    if (!strategy) return;
    setError(null);
    setExplain({ state: "idle" });
    const t0 = performance.now();
    const total = bars + warmupBars([...strategy.entry, ...strategy.exit]);
    setJob("backtest", { state: "running", startedAt: Date.now(), message: `Fetching ${total} ${strategy.interval} candles for ${strategy.symbol}` });
    try {
      const venue = strategy.venue ?? "crypto";
      let candles: Candle[];
      let source: string;
      if (isIndiaVenue(venue)) {
        if (!india?.provider || !india.configured) throw new Error("No India broker is configured. Connect Angel One or Kite in Settings.");
        if (!india.connected) throw new Error(`Sign in to ${PROVIDER_LABEL[india.provider]} in Settings to fetch Indian market history.`);
        const exchange = venue.toUpperCase() as IndiaExchange;
        const got = await fetchIndiaHistory(india.provider, exchange, strategy.symbol, strategy.interval, total);
        candles = got.candles;
        source = `${PROVIDER_LABEL[india.provider]} · ${exchange}:${got.instrument.tradingsymbol} · ${got.days}d window${got.capped ? " (broker max)" : ""}`;
      } else {
        candles = await fetchKlineHistory(strategy.symbol, strategy.interval, total);
        source = "Binance klines";
      }
      if (candles.length < 50) throw new Error(`Only ${candles.length} candles available for ${strategy.symbol} ${strategy.interval}. Try a longer interval.`);
      setJob("backtest", { message: `Simulating ${candles.length} bars` });
      const result = runBacktest(candles, strategy, { initialCapital: capital, venue });
      const ms = performance.now() - t0;
      setRun({ strategy, candles, result, ms, fetchedAt: Date.now(), source });
      setJob("backtest", { state: "done", finishedAt: Date.now(), message: `${strategy.symbol} ${strategy.interval} · ${result.metrics.trades} trades` });
    } catch (e) {
      setError((e as Error).message);
      setJob("backtest", { state: "error", finishedAt: Date.now(), message: (e as Error).message });
    }
  };

  const markers: ChartMarker[] = useMemo(
    () =>
      run
        ? run.result.trades.flatMap((t) => [
            { time: t.entryTime, position: "belowBar" as const, shape: "arrowUp" as const, color: "bull" as const, text: "B" },
            { time: t.exitTime, position: "aboveBar" as const, shape: "arrowDown" as const, color: t.pnl >= 0 ? ("violet" as const) : ("bear" as const), text: t.exitReason === "stop" ? "SL" : t.exitReason === "target" ? "TP" : "S" },
          ])
        : [],
    [run],
  );

  const d = run && !isIndiaVenue(run.strategy.venue) ? meta[run.strategy.symbol]?.priceDecimals ?? 2 : 2;
  const tradeCols: Column<Trade>[] = [
    { key: "in", header: "Entry", sortValue: (t) => t.entryTime, cell: (t) => <span className="num text-[12px]">{formatDateTime(t.entryTime * 1000, tz)}</span> },
    { key: "out", header: "Exit", hideBelow: "md", sortValue: (t) => t.exitTime, cell: (t) => <span className="num text-[12px]">{formatDateTime(t.exitTime * 1000, tz)}</span> },
    { key: "pin", header: "In", align: "right", hideBelow: "sm", cell: (t) => <span className="num">{formatPrice(t.entryPrice, d)}</span> },
    { key: "pout", header: "Out", align: "right", hideBelow: "sm", cell: (t) => <span className="num">{formatPrice(t.exitPrice, d)}</span> },
    { key: "why", header: "Exit", hideBelow: "lg", cell: (t) => <Badge tone={t.exitReason === "stop" ? "bear" : t.exitReason === "target" ? "bull" : "neutral"}>{t.exitReason}</Badge> },
    { key: "ret", header: "Return", align: "right", sortValue: (t) => t.returnPct, cell: (t) => <span className={cn("num", t.pnl >= 0 ? "text-bull" : "text-bear")}>{formatPercent(t.returnPct)}</span> },
    { key: "pnl", header: "P&L", align: "right", sortValue: (t) => t.pnl, cell: (t) => <span className={cn("num", t.pnl >= 0 ? "text-bull" : "text-bear")}>{t.pnl >= 0 ? "+" : "−"}{formatPrice(Math.abs(t.pnl), 2)}</span> },
  ];

  const askGemini = async () => {
    if (!run) return;
    setExplain({ state: "loading" });
    const m = run.result.metrics;
    const res = await fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        strategy: { name: run.strategy.name, symbol: run.strategy.symbol, interval: run.strategy.interval, entry: run.strategy.entry.map(conditionLabel), exit: run.strategy.exit.map(conditionLabel), stopLossPct: run.strategy.stopLossPct, takeProfitPct: run.strategy.takeProfitPct },
        period: { from: new Date(run.result.firstTime * 1000).toISOString(), to: new Date(run.result.lastTime * 1000).toISOString(), bars: run.result.bars },
        metrics: m,
      }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) setExplain({ state: "error", text: body?.error?.message ?? "Request failed" });
    else setExplain({ state: "done", text: body.text });
  };

  if (!mounted) return <StateView state="loading" rows={8} />;
  if (strategies.length === 0)
    return (
      <div className="mx-auto max-w-[900px]">
        <h1 className="mb-4 text-2xl font-semibold">Backtest</h1>
        <Panel>
          <StateView state="empty" title="No saved strategies" description="Backtests run a saved strategy on real historical candles from Binance or your India broker." action={<Link href="/strategies"><Button variant="primary" icon="plus">Create a strategy</Button></Link>} />
        </Panel>
      </div>
    );

  const m = run?.result.metrics;
  return (
    <div className="mx-auto flex max-w-[1700px] flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Backtest</h1>
        <p className="text-sm text-fg-secondary">Historical simulation on real candles: Binance spot for crypto, your signed-in broker for NSE, BSE and MCX. Fills at next bar open, fees and slippage applied.</p>
      </div>
      <Panel padded>
        <form className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); start(); }}>
          <Select label="Strategy" value={id} onChange={(e) => setId(e.target.value)} options={strategies.map((s) => ({ value: s.id, label: `${s.name} · ${isIndiaVenue(s.venue) ? `${s.venue.toUpperCase()}:` : ""}${s.symbol} ${intervalLabel(s.interval)}` }))} />
          <Select label="History (bars)" value={String(bars)} onChange={(e) => setBars(Number(e.target.value))} options={BAR_OPTIONS.map((b) => ({ value: String(b), label: `${b} bars` }))} />
          <Input label={strategy && isIndiaVenue(strategy.venue) ? "Initial capital (₹)" : "Initial capital (USDT)"} mono type="number" min={100} step={100} value={capital} onChange={(e) => setCapital(Math.max(100, Number(e.target.value) || 0))} />
          <Button type="submit" variant="primary" icon="play" loading={job.state === "running"} disabled={!strategy}>Run backtest</Button>
        </form>
        {strategy ? <p className="mt-3 text-[12px] text-fg-muted">Entry: {strategy.entry.map(conditionLabel).join(" AND ")} · Exit: {strategy.exit.length ? strategy.exit.map(conditionLabel).join(" OR ") : "none"}{strategy.stopLossPct ? ` · SL ${strategy.stopLossPct}%` : ""}{strategy.takeProfitPct ? ` · TP ${strategy.takeProfitPct}%` : ""}</p> : null}
      </Panel>

      {job.state === "running" ? <Panel><StateView state="loading" title={job.message ?? "Running"} rows={6} /><p className="text-center text-sm text-fg-secondary" aria-live="polite">{job.message}</p></Panel> : null}
      {error ? <Panel><StateView state="error" title="Backtest failed" description={error} action={<Button onClick={start}>Retry</Button>} /></Panel> : null}

      {run && m && job.state !== "running" ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-fg-muted">
            <Badge tone="aqua">Real data</Badge>
            <span className="num">
              {run.strategy.symbol} {intervalLabel(run.strategy.interval)} · {run.result.bars} bars · {formatDateTime(run.result.firstTime * 1000, tz)} → {formatDateTime(run.result.lastTime * 1000, tz)} · {run.source} fetched {formatDateTime(run.fetchedAt, tz, true)} · computed in {formatDuration(run.ms)}
            </span>
            {m.trades < 10 ? <Badge tone="warn">Small sample: {m.trades} trades</Badge> : null}
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <Metric label="Total return" value={formatPercent(m.totalReturn)} tone={m.totalReturn >= 0 ? "bull" : "bear"} hint={`${formatPrice(m.startEquity, 0)} → ${formatPrice(m.endEquity, 0)}`} />
            <Metric label="CAGR" value={formatPercent(m.cagr)} tone={m.cagr >= 0 ? "bull" : "bear"} hint={`${m.years.toFixed(2)} years`} />
            <Metric label="Max drawdown" value={formatPercent(-m.maxDrawdown)} tone="bear" />
            <Metric label="Sharpe" value={m.sharpe.toFixed(2)} hint={`Sortino ${m.sortino.toFixed(2)} · rf 0`} />
            <Metric label="Win rate" value={formatPercent(m.winRate, 1, false)} hint={`${m.trades} trades`} />
            <Metric label="Profit factor" value={Number.isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : "∞"} />
            <Metric label="Avg trade" value={formatPercent(m.avgTradeReturn)} tone={m.avgTradeReturn >= 0 ? "bull" : "bear"} />
            <Metric label="Exposure" value={formatPercent(m.exposure, 1, false)} hint="time in market" />
            <Metric label="Buy & hold" value={formatPercent(m.buyHoldReturn)} tone={m.buyHoldReturn >= 0 ? "bull" : "bear"} hint="same window" />
            <Metric label="Fees paid" value={formatPrice(m.totalFees, 2)} hint={`${run.strategy.feeBps} bps + ${run.strategy.slippageBps} bps slip`} />
          </dl>
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
            <Panel title="Equity curve" padded>
              <LineChart points={run.result.equity.map((e) => ({ time: e.time, value: e.equity }))} baseline={m.startEquity} ariaLabel={`Equity curve from ${formatPrice(m.startEquity, 0)} to ${formatPrice(m.endEquity, 0)}`} height={300} color="violet" />
            </Panel>
            <Panel title="Price & trades" padded>
              <PriceChart candles={run.candles} markers={markers} height={300} showVolume={false} decimals={d} ariaLabel={`${run.strategy.symbol} price with ${m.trades} trades marked`} intraday={isIntraday(run.strategy.interval)} />
            </Panel>
          </div>
          <Panel title="Explain these results" eyebrow="Optional · Gemini" padded>
            {!gemini?.configured ? (
              <StateView state="not-configured" compact title="LLM explanations not configured" description="Set GEMINI_API_KEY on the server to get a plain-language summary. Metrics above are computed locally and never depend on it." />
            ) : explain.state === "done" ? (
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-fg-secondary">{explain.text}<p className="mt-2 text-[11px] text-fg-muted">Generated by {gemini.model} from the metrics above. Not investment advice.</p></div>
            ) : explain.state === "error" ? (
              <StateView state="error" compact description={explain.text} action={<Button onClick={askGemini}>Retry</Button>} />
            ) : (
              <Button icon="sparkle" loading={explain.state === "loading"} onClick={askGemini}>Explain with {gemini.model}</Button>
            )}
          </Panel>
          <Panel title="Trades" eyebrow={`${m.trades} closed`} padded={false}>
            <Table columns={tradeCols} rows={run.result.trades} rowKey={(t) => `${t.entryTime}-${t.exitTime}`} caption="Backtest trades" maxHeight={420} dense initialSort={{ key: "in", dir: "desc" }} empty="The strategy did not trigger any trades in this window." />
          </Panel>
        </>
      ) : null}
      {!run && job.state !== "running" && !error ? (
        <Panel><StateView state="empty" title="Ready" description="Choose a strategy and run it on real candles." /></Panel>
      ) : null}
    </div>
  );
}
