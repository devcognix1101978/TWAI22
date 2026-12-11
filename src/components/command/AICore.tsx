"use client";
import Link from "next/link";
import type { AgentState } from "@/lib/agents";
import { useAgents } from "@/lib/hooks/useAgents";
import { PROVIDER_LABEL, useBroker } from "@/lib/store/broker";
import { Badge, StatusDot, Skeleton, cn } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { AGENT_STATE_LABEL } from "@/components/common/states";

const ORDER: AgentState[] = ["connected", "processing", "idle", "degraded", "error", "not_configured"];

function CoreEmblem({ state }: { state: AgentState }) {
  const tone =
    state === "connected" ? "text-brand-aqua" : state === "error" ? "text-bear" : state === "degraded" ? "text-warn" : "text-brand-violet";
  return (
    <div className="relative h-28 w-28 shrink-0 sm:h-32 sm:w-32" aria-hidden>
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="core-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8B5CF6" />
            <stop offset="0.55" stopColor="#00E5C3" />
            <stop offset="1" stopColor="#B4FF5C" />
          </linearGradient>
          <radialGradient id="core-r">
            <stop offset="0" stopColor="#8B5CF6" stopOpacity="0.35" />
            <stop offset="1" stopColor="#8B5CF6" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="58" fill="url(#core-r)" />
        <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="2 6" className={tone} />
        <g className="origin-center motion-safe:animate-[spin-slow_24s_linear_infinite]" style={{ transformOrigin: "60px 60px" }}>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <circle key={i} cx={60 + Math.cos(a) * 52} cy={60 + Math.sin(a) * 52} r="2.6" fill="url(#core-g)" />;
          })}
        </g>
        <path d="M60 22l33 19v38L60 98 27 79V41z" fill="none" stroke="url(#core-g)" strokeWidth="2.5" />
        <path d="M60 38l19 11v22L60 82 41 71V49z" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeOpacity="0.5" className={tone} />
        <circle cx="60" cy="60" r="6" fill="url(#core-g)" />
      </svg>
    </div>
  );
}

export function AICore() {
  const data = useAgents();
  const status = useBroker((s) => s.status);
  const kite = status?.india;
  const live =
    !status
      ? { label: "Checking", tone: "neutral" as const }
      : !kite?.configured
        ? { label: "Not configured", tone: "neutral" as const }
        : !kite.connected
          ? { label: "Login required", tone: "warn" as const }
          : kite.liveOrdersEnabled
            ? { label: "Enabled", tone: "bull" as const }
            : { label: "Orders disabled", tone: "info" as const };

  return (
    <section aria-labelledby="core-title" className="panel relative overflow-hidden">
      <div className="hairline-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden />
      <div className="relative flex flex-col gap-5 p-4 sm:flex-row sm:items-center sm:p-6">
        <CoreEmblem state={data?.core.state ?? "processing"} />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Central orchestration</p>
          <h2 id="core-title" className="mt-0.5 text-xl font-semibold sm:text-2xl">
            TradingWave AI Core
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {data ? <StatusDot state={data.core.state} /> : <Skeleton className="h-4 w-24" />}
            <p className="text-sm text-fg-secondary">{data?.core.headline ?? "Starting subsystems…"}</p>
          </div>
          {data ? (
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Agent states">
              {ORDER.filter((s) => data.core.counts[s] > 0).map((s) => (
                <li key={s}>
                  <span className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface-2 px-2 py-0.5 text-[12px] text-fg-secondary">
                    <span className="num font-semibold text-fg">{data.core.counts[s]}</span> {AGENT_STATE_LABEL[s].toLowerCase()}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="relative border-t border-line bg-surface-2/60 px-4 py-3 sm:px-6">
        <p className="eyebrow mb-2">Unified Trading Engine</p>
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <EngineMode n={1} name="Research" detail="Backtests & quant tools on real candles" href="/research" badge={<Badge tone="aqua">Available</Badge>} />
          <EngineMode n={2} name="Paper Trading" detail="Simulated fills at live Binance prices" href="/paper" badge={<Badge tone="aqua">Available</Badge>} />
          <EngineMode n={3} name="Live Execution" detail={`Your broker account (${kite?.provider ? PROVIDER_LABEL[kite.provider] : "Angel One or Kite"})`} href="/settings" badge={<Badge tone={live.tone}>{live.label}</Badge>} />
        </ol>
      </div>
    </section>
  );
}

function EngineMode({ n, name, detail, href, badge }: { n: number; name: string; detail: string; href: string; badge: React.ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className={cn("group flex h-full items-start gap-3 rounded-md border border-line bg-surface-1 p-3 transition-colors hover:border-line-strong")}
      >
        <span className="num mt-0.5 text-[11px] text-fg-muted">0{n}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-fg">{name}</span>
            {badge}
          </span>
          <span className="mt-0.5 block text-[12px] text-fg-muted">{detail}</span>
        </span>
        <Icon name="chevronRight" size={16} className="mt-0.5 text-fg-muted transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}
