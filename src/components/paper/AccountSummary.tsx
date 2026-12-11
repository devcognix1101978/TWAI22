"use client";
import { Badge } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { formatPercent, formatPrice, formatSigned } from "@/lib/format";
import { usePaperValuation } from "@/lib/hooks/usePaperValuation";

export function AccountSummary() {
  const { state, valuation: v } = usePaperValuation();
  const ret = v.equity / state.startingCash - 1;
  const items: [string, string, "bull" | "bear" | null, string?][] = [
    ["Equity", formatPrice(v.equity, 2), null, `${formatPercent(ret)} since start`],
    ["Cash", formatPrice(state.cash, 2), null, "USDT (paper)"],
    ["Unrealised P&L", formatSigned(v.unrealizedPnl), v.unrealizedPnl > 0 ? "bull" : v.unrealizedPnl < 0 ? "bear" : null, "marked to live"],
    ["Realised P&L", formatSigned(v.realizedPnl), v.realizedPnl > 0 ? "bull" : v.realizedPnl < 0 ? "bear" : null, "after fees"],
  ];
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {items.map(([k, val, tone, hint]) => (
          <div key={k} className="panel px-3 py-2.5">
            <dt className="eyebrow">{k}</dt>
            <dd className={cn("num mt-1 text-lg font-semibold", tone === "bull" && "text-bull", tone === "bear" && "text-bear")}>{val}</dd>
            {hint ? <dd className="text-[11px] text-fg-muted">{hint}</dd> : null}
          </div>
        ))}
      </dl>
      {v.unpriced.length ? <Badge tone="warn" className="self-start">Marked at cost (no live price): {v.unpriced.join(", ")}</Badge> : null}
    </div>
  );
}
