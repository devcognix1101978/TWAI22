import type { AgentState } from "@/lib/agents";
import type { DotState } from "@/components/ui/StatusDot";
import type { ConnStatus } from "@/lib/store/health";

export function agentDot(s: AgentState): DotState {
  return s;
}

export const AGENT_STATE_LABEL: Record<AgentState, string> = {
  idle: "Idle",
  processing: "Processing",
  connected: "Connected",
  degraded: "Degraded",
  error: "Error",
  not_configured: "Not configured",
};

export function connDot(s: ConnStatus): DotState {
  switch (s) {
    case "connected":
      return "connected";
    case "connecting":
      return "connecting";
    case "degraded":
      return "degraded";
    case "disconnected":
      return "disconnected";
    case "error":
      return "error";
    case "not_configured":
      return "not_configured";
    default:
      return "idle";
  }
}
