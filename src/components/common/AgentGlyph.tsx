import type { AgentId } from "@/lib/agents";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/Icon";

export const AGENT_VISUAL: Record<AgentId | "core", { icon: IconName; text: string; ring: string; bg: string }> = {
  core: { icon: "hexagon", text: "text-agent-core", ring: "ring-agent-core/40", bg: "bg-agent-core/10" },
  market: { icon: "pulse", text: "text-agent-market", ring: "ring-agent-market/40", bg: "bg-agent-market/10" },
  strategy: { icon: "branches", text: "text-agent-strategy", ring: "ring-agent-strategy/40", bg: "bg-agent-strategy/10" },
  backtest: { icon: "history", text: "text-agent-backtest", ring: "ring-agent-backtest/40", bg: "bg-agent-backtest/10" },
  execution: { icon: "bolt", text: "text-agent-execution", ring: "ring-agent-execution/40", bg: "bg-agent-execution/10" },
  risk: { icon: "shield", text: "text-agent-risk", ring: "ring-agent-risk/40", bg: "bg-agent-risk/10" },
  research: { icon: "flask", text: "text-agent-research", ring: "ring-agent-research/40", bg: "bg-agent-research/10" },
  portfolio: { icon: "pie", text: "text-agent-portfolio", ring: "ring-agent-portfolio/40", bg: "bg-agent-portfolio/10" },
  system: { icon: "cpu", text: "text-agent-system", ring: "ring-agent-system/40", bg: "bg-agent-system/10" },
};

export function AgentGlyph({ id, size = 40 }: { id: AgentId | "core"; size?: number }) {
  const v = AGENT_VISUAL[id];
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-md ring-1", v.text, v.ring, v.bg)}
      style={{ width: size, height: size }}
    >
      <Icon name={v.icon} size={Math.round(size * 0.5)} />
    </span>
  );
}
