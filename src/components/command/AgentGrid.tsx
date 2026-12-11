"use client";
import Link from "next/link";
import { AGENT_META, type AgentId } from "@/lib/agents";
import { useAgents } from "@/lib/hooks/useAgents";
import { Skeleton, StatusDot } from "@/components/ui";
import { AgentGlyph } from "@/components/common/AgentGlyph";

const IDS = Object.keys(AGENT_META) as AgentId[];

export function AgentGrid() {
  const data = useAgents();
  return (
    <section aria-labelledby="agents-title">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="agents-title" className="text-[15px] font-semibold">
          Agents
        </h2>
        <p className="text-[12px] text-fg-muted">Deterministic subsystems · status from live health checks</p>
      </div>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {IDS.map((id) => {
          const a = data?.agents.find((x) => x.id === id);
          const meta = AGENT_META[id];
          return (
            <li key={id}>
              <Link
                href={meta.href}
                className="group flex h-full flex-col gap-3 rounded-lg border border-line bg-surface-1 p-3.5 transition-colors duration-fast hover:border-line-strong hover:bg-surface-2"
                data-agent={id}
                data-state={a?.state ?? "loading"}
              >
                <div className="flex items-start gap-3">
                  <AgentGlyph id={id} size={38} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[14px] font-semibold">{meta.name}</h3>
                    <p className="truncate text-[12px] text-fg-muted">{meta.role}</p>
                  </div>
                </div>
                <div className="flex min-h-[38px] flex-col gap-1">
                  {a ? <StatusDot state={a.state} /> : <Skeleton className="h-3.5 w-20" />}
                  <p className="line-clamp-2 text-[12px] leading-snug text-fg-secondary">{a?.summary ?? "\u00a0"}</p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
