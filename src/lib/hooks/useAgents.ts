"use client";
import { useMemo } from "react";
import { deriveAgents, deriveCore, type AgentInputs } from "@/lib/agents";
import { valuePortfolio, dayKey } from "@/lib/paper/engine";
import { useActivity } from "@/lib/store/activity";
import { useBroker } from "@/lib/store/broker";
import { useHealth } from "@/lib/store/health";
import { useMarket } from "@/lib/store/market";
import { usePaper } from "@/lib/store/paper";
import { useStrategies } from "@/lib/store/strategies";
import { useNow } from "./useNow";

export function useAgentInputs(): AgentInputs | null {
  const now = useNow(1000);
  const conns = useHealth((s) => s.connections);
  const tickers = useMarket((s) => s.tickers);
  const strategies = useStrategies((s) => s.strategies.length);
  const backtest = useActivity((s) => s.backtest);
  const research = useActivity((s) => s.research);
  const status = useBroker((s) => s.status);
  const paper = usePaper((s) => s.state);

  return useMemo(() => {
    if (now === null) return null;
    const prices = Object.fromEntries(Object.values(tickers).map((t) => [t.symbol, { price: t.price, ts: t.receivedAt }]));
    const v = valuePortfolio(paper, prices, now);
    const positions = Object.values(paper.positions).filter((p) => p.qty > 0).length;
    const activeStreams = Object.values(tickers).filter((t) => now - t.receivedAt < 10_000).length;
    return {
      now,
      binanceWs: conns["binance-ws"]!,
      binanceRest: conns["binance-rest"]!,
      ecb: conns.ecb!,
      activeStreams,
      strategies,
      backtest,
      research,
      broker: status ? status.india : null,
      paper: {
        openOrders: paper.orders.filter((o) => o.status === "open").length,
        positions,
        unpriced: v.unpriced.length,
        killSwitch: paper.killSwitch,
        dailyLossHit: (paper.dailyRealized[dayKey(now)] ?? 0) <= -paper.limits.maxDailyLoss,
      },
    };
  }, [now, conns, tickers, strategies, backtest, research, status, paper]);
}

export function useAgents() {
  const inputs = useAgentInputs();
  return useMemo(() => {
    if (!inputs) return null;
    const agents = deriveAgents(inputs);
    return { agents, core: deriveCore(agents), inputs };
  }, [inputs]);
}
