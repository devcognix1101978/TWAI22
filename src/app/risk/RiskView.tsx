"use client";
import { useState } from "react";
import { Badge, Button, Input, Modal, Panel, StateView, Switch, useToast } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { dayKey } from "@/lib/paper/engine";
import { formatPercent, formatPrice, formatSigned } from "@/lib/format";
import { useMounted } from "@/lib/hooks/useNow";
import { usePaperValuation } from "@/lib/hooks/usePaperValuation";
import { usePaper } from "@/lib/store/paper";

function Gauge({ label, used, limit, unit = "USDT" }: { label: string; used: number; limit: number; unit?: string }) {
  const pct = limit > 0 ? Math.min(used / limit, 1.5) : 0;
  const tone = pct >= 1 ? "bg-bear" : pct >= 0.8 ? "bg-warn" : "bg-bull";
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="num text-fg-secondary">
          {formatPrice(used, 2)} / {formatPrice(limit, 0)} {unit} · {formatPercent(pct, 0, false)}
        </span>
      </div>
      <div className="h-2 rounded-pill bg-surface-3" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.round(used)}>
        <div className={cn("h-2 rounded-pill", tone)} style={{ width: `${Math.min(pct, 1) * 100}%` }} />
      </div>
    </div>
  );
}

export function RiskView() {
  const mounted = useMounted();
  const { state, valuation, prices, now } = usePaperValuation();
  const setKill = usePaper((s) => s.setKill);
  const setLimits = usePaper((s) => s.setLimits);
  const { push } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState<{ maxOrderNotional: string; maxPositionNotional: string; maxDailyLoss: string } | null>(null);
  if (!mounted || now === null) return <StateView state="loading" rows={8} />;

  const positions = Object.values(state.positions).filter((p) => p.qty > 0);
  const exposures = positions.map((p) => ({ symbol: p.symbol, value: p.qty * (prices[p.symbol]?.price ?? p.avgPrice) })).sort((a, b) => b.value - a.value);
  const largest = exposures[0]?.value ?? 0;
  const today = state.dailyRealized[dayKey(now)] ?? 0;
  const lossUsed = Math.max(0, -today);
  const breaches = state.orders.filter((o) => o.status === "rejected" && /limit|Kill|Insufficient|shorting/i.test(o.reason ?? "")).slice(0, 8);
  const L = draft ?? {
    maxOrderNotional: String(state.limits.maxOrderNotional),
    maxPositionNotional: String(state.limits.maxPositionNotional),
    maxDailyLoss: String(state.limits.maxDailyLoss),
  };

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Risk</h1>
        <p className="text-sm text-fg-secondary">Pre-trade limits and surveillance for the paper book. Live broker orders are governed by your broker&apos;s RMS and SEBI rules.</p>
      </div>
      <section aria-labelledby="kill-title" className={cn("panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between", state.killSwitch && "border-bear/60 shadow-[0_0_0_1px_rgb(var(--bearish)/0.4)]")}>
        <div>
          <h2 id="kill-title" className="flex items-center gap-2 text-lg font-semibold">
            Kill switch {state.killSwitch ? <Badge tone="bear">Engaged</Badge> : <Badge tone="bull">Armed · trading allowed</Badge>}
          </h2>
          <p className="text-sm text-fg-secondary">Engaging cancels every working paper order and blocks new ones until released.</p>
        </div>
        <div className="sm:w-[260px]">
          <Switch tone="danger" checked={state.killSwitch} onChange={(on) => (on ? setConfirm(true) : setKill(false))} label="Halt paper trading" />
        </div>
      </section>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Exposure" eyebrow="Marked to live prices">
          <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Gross", formatPrice(valuation.grossExposure, 2)],
              ["% of equity", formatPercent(valuation.equity ? valuation.grossExposure / valuation.equity : 0, 1, false)],
              ["Positions", String(positions.length)],
              ["Today realised", formatSigned(today)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-md border border-line bg-surface-2 px-3 py-2">
                <dt className="eyebrow">{k}</dt>
                <dd className="num mt-0.5 text-[15px]">{v}</dd>
              </div>
            ))}
          </dl>
          {exposures.length === 0 ? (
            <StateView state="empty" compact title="No exposure" description="Open paper positions to see concentration." />
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Exposure by symbol">
              {exposures.map((e) => (
                <li key={e.symbol}>
                  <Gauge label={e.symbol} used={e.value} limit={state.limits.maxPositionNotional} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Limit utilisation" eyebrow="Pre-trade checks">
          <div className="flex flex-col gap-4">
            <Gauge label="Largest position vs max position" used={largest} limit={state.limits.maxPositionNotional} />
            <Gauge label="Today's loss vs daily loss limit" used={lossUsed} limit={state.limits.maxDailyLoss} />
            {valuation.unpriced.length ? <Badge tone="warn">No live price for {valuation.unpriced.join(", ")} — exposure at cost</Badge> : null}
          </div>
          <form
            className="mt-5 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const vals = { maxOrderNotional: Number(L.maxOrderNotional), maxPositionNotional: Number(L.maxPositionNotional), maxDailyLoss: Number(L.maxDailyLoss) };
              if (Object.values(vals).some((v) => !(v > 0))) return push({ tone: "error", title: "Limits must be positive numbers" });
              setLimits(vals);
              setDraft(null);
              push({ tone: "success", title: "Risk limits updated" });
            }}
          >
            <Input label="Max order notional" mono type="number" min={1} value={L.maxOrderNotional} onChange={(e) => setDraft({ ...L, maxOrderNotional: e.target.value })} />
            <Input label="Max position notional" mono type="number" min={1} value={L.maxPositionNotional} onChange={(e) => setDraft({ ...L, maxPositionNotional: e.target.value })} />
            <Input label="Max daily loss" mono type="number" min={1} value={L.maxDailyLoss} onChange={(e) => setDraft({ ...L, maxDailyLoss: e.target.value })} />
            <div className="sm:col-span-3"><Button type="submit" variant="primary" disabled={!draft}>Save limits</Button></div>
          </form>
        </Panel>
      </div>
      <Panel title="Recent risk rejections" eyebrow="Paper" padded={false}>
        {breaches.length === 0 ? (
          <StateView state="empty" compact title="No rejections" description="Orders blocked by a limit or the kill switch are listed here." />
        ) : (
          <ul className="divide-y divide-line">
            {breaches.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
                <span className="num font-semibold">{o.side.toUpperCase()} {o.qty} {o.symbol}</span>
                <span className="text-fg-secondary">{o.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Engage kill switch?"
        description="All working paper orders will be cancelled and new orders blocked until you release it."
        size="sm"
        footer={<><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" icon="power" onClick={() => { setKill(true); setConfirm(false); push({ tone: "warning", title: "Kill switch engaged" }); }}>Engage</Button></>}
      />
    </div>
  );
}
