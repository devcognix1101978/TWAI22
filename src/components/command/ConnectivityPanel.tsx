"use client";
import Link from "next/link";
import { Panel, StatusDot } from "@/components/ui";
import { connDot } from "@/components/common/states";
import { formatAge, formatDuration } from "@/lib/format";
import { useNow } from "@/lib/hooks/useNow";
import { useHealth } from "@/lib/store/health";

export function ConnectivityPanel() {
  const conns = useHealth((s) => s.connections);
  const now = useNow(1000);
  return (
    <Panel title="Connectivity" eyebrow="Data & integrations" padded={false} footer={<Link href="/system" className="text-brand-aqua-text hover:underline">Full system health →</Link>}>
      <ul className="divide-y divide-line">
        {Object.values(conns).map((c) => {
          const age = now && c.lastMessageAt ? now - c.lastMessageAt : null;
          return (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-fg">{c.name}</p>
                <p className="num truncate text-[11px] text-fg-muted">
                  {c.latencyMs !== null ? `${formatDuration(c.latencyMs)} ${c.latencyLabel}` : c.provider}
                  {age !== null ? ` · last ${formatAge(age)}` : ""}
                </p>
              </div>
              <StatusDot state={connDot(c.status)} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
