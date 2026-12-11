import { describe, expect, it } from "vitest";
import { deriveAgents, deriveCore, type AgentInputs } from "@/lib/agents";
import { DEFAULT_CONNECTIONS } from "@/lib/store/health";

const NOW = 1_800_000_000_000;
const idleJob = { state: "idle" as const, startedAt: null, finishedAt: null, message: null };

function inputs(patch: Partial<AgentInputs> = {}): AgentInputs {
  return {
    now: NOW,
    binanceWs: { ...DEFAULT_CONNECTIONS["binance-ws"]!, status: "connected", lastMessageAt: NOW - 500, latencyMs: 120 },
    binanceRest: { ...DEFAULT_CONNECTIONS["binance-rest"]!, status: "connected" },
    ecb: { ...DEFAULT_CONNECTIONS.ecb!, status: "connected", lastMessageAt: NOW - 3600_000 },
    activeStreams: 6,
    strategies: 0,
    backtest: idleJob,
    research: idleJob,
    broker: { configured: false, connected: false, liveOrdersEnabled: false },
    paper: { openOrders: 0, positions: 0, unpriced: 0, killSwitch: false, dailyLossHit: false },
    ...patch,
  };
}

const byId = (i: AgentInputs) => Object.fromEntries(deriveAgents(i).map((a) => [a.id, a]));

describe("agent status derives from real subsystem health", () => {
  it("Market Data AI is connected only with a recent feed message", () => {
    expect(byId(inputs()).market!.state).toBe("connected");
    const stale = inputs({ binanceWs: { ...inputs().binanceWs, lastMessageAt: NOW - 20_000 } });
    expect(byId(stale).market!.state).toBe("degraded");
    const down = inputs({ binanceWs: { ...inputs().binanceWs, status: "disconnected", lastError: "closed" } });
    expect(byId(down).market!.state).toBe("error");
    const never = inputs({ binanceWs: { ...DEFAULT_CONNECTIONS["binance-ws"]! } });
    expect(byId(never).market!.state).toBe("idle");
  });

  it("Execution AI reflects broker configuration", () => {
    expect(byId(inputs()).execution!.state).toBe("not_configured");
    expect(byId(inputs({ broker: { configured: true, connected: false, liveOrdersEnabled: false } })).execution!.state).toBe("degraded");
    expect(byId(inputs({ broker: { configured: true, connected: true, liveOrdersEnabled: false } })).execution!.state).toBe("connected");
  });

  it("Backtesting AI is processing only while a real run is in progress", () => {
    expect(byId(inputs()).backtest!.state).toBe("idle");
    const running = inputs({ backtest: { state: "running", startedAt: NOW, finishedAt: null, message: "Fetching candles" } });
    expect(byId(running).backtest!.state).toBe("processing");
  });

  it("Risk AI reports the kill switch", () => {
    const k = inputs({ paper: { openOrders: 0, positions: 1, unpriced: 0, killSwitch: true, dailyLossHit: false } });
    expect(byId(k).risk!.state).toBe("degraded");
  });

  it("Core is connected when the data foundation is healthy and degrades otherwise", () => {
    expect(deriveCore(deriveAgents(inputs({ broker: { configured: true, connected: true, liveOrdersEnabled: false } }))).state).toBe("connected");
    const down = inputs({ binanceWs: { ...inputs().binanceWs, status: "error" } });
    expect(deriveCore(deriveAgents(down)).state).toBe("error");
  });
});
