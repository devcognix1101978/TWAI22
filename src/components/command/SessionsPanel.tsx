"use client";
import { useMemo } from "react";
import { Panel, Skeleton, StatusDot, Tooltip, Badge } from "@/components/ui";
import { formatAge, formatTime } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks/useNow";
import { isTradingState, sessionStatus, type SessionExchange } from "@/lib/sessions/sessions";
import { HOLIDAY_SOURCES } from "@/lib/sessions/holidays";
import { useSettings } from "@/lib/store/settings";

const ROWS: { ex: SessionExchange; name: string; sub: string; source?: string }[] = [
  { ex: "NSE", name: "NSE", sub: "Equity · Mumbai", source: HOLIDAY_SOURCES.nse },
  { ex: "BSE", name: "BSE", sub: "Equity · Mumbai", source: HOLIDAY_SOURCES.bse },
  { ex: "MCX", name: "MCX", sub: "Commodities", source: HOLIDAY_SOURCES.mcx },
  { ex: "FX", name: "Global FX", sub: "OTC spot · 24×5" },
  { ex: "CRYPTO", name: "Crypto", sub: "Binance spot · 24/7" },
];

export function SessionsPanel() {
  const now = useNow(1000);
  const mounted = useMounted();
  const tz = useSettings((s) => s.tz);
  const minute = now ? Math.floor(now / 60_000) : null;
  const statuses = useMemo(
    () => (minute === null ? null : ROWS.map((r) => ({ ...r, s: sessionStatus(r.ex, minute * 60_000 + 1) }))),
    [minute],
  );
  return (
    <Panel
      title="Market sessions"
      eyebrow="Exchange clocks"
      footer="Timings from official exchange schedules (IST). Holidays: NSE/BSE/MCX 2026 circulars."
      padded={false}
    >
      <ul className="divide-y divide-line">
        {ROWS.map((r, i) => {
          const st = statuses?.[i]?.s;
          return (
            <li key={r.ex} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-[14px] font-semibold">{r.name}</span>
                  {st && !st.calendarVerified ? (
                    <Tooltip content="This year's holiday list is not yet published by the exchange; weekends only.">
                      <button type="button" className="rounded-pill">
                        <Badge tone="warn">Unverified</Badge>
                      </button>
                    </Tooltip>
                  ) : null}
                </div>
                <p className="truncate text-[12px] text-fg-muted" title={st?.detail}>
                  {st?.detail ?? r.sub}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                {st ? <StatusDot state={st.state} label={st.label} /> : <Skeleton className="h-3.5 w-14" />}
                <span className="num text-[11px] text-fg-muted">
                  {mounted && st && now
                    ? st.nextChange
                      ? `${st.nextState && isTradingState(st.nextState) ? "opens" : "closes"} in ${formatAge(st.nextChange - now)}`
                      : "continuous"
                    : "\u00a0"}
                </span>
                {mounted && st?.nextChange ? (
                  <span className="sr-only">at {formatTime(st.nextChange, tz, false)}</span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
