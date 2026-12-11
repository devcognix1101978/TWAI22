import { uid } from "@/lib/id";
import type { Strategy } from "./types";

/** Rule presets the user can start from. They contain rules only — no results, no data. */
export function strategyTemplates(now = Date.now()): Strategy[] {
  return [
    {
      id: uid("st_"),
      name: "NIFTY 50 EMA 9/21 intraday",
      symbol: "NIFTY 50",
      venue: "nse",
      interval: "15m",
      entry: [{ id: uid("c_"), left: { kind: "ema", period: 9 }, op: "crossAbove", right: { kind: "ema", period: 21 } }],
      exit: [{ id: uid("c_"), left: { kind: "ema", period: 9 }, op: "crossBelow", right: { kind: "ema", period: 21 } }],
      stopLossPct: 1,
      takeProfitPct: 2,
      positionSizePct: 100,
      feeBps: 3,
      slippageBps: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: uid("st_"),
      name: "EMA 20/50 trend follow",
      symbol: "BTCUSDT",
      venue: "crypto",
      interval: "4h",
      entry: [{ id: uid("c_"), left: { kind: "ema", period: 20 }, op: "crossAbove", right: { kind: "ema", period: 50 } }],
      exit: [{ id: uid("c_"), left: { kind: "ema", period: 20 }, op: "crossBelow", right: { kind: "ema", period: 50 } }],
      stopLossPct: 6,
      takeProfitPct: null,
      positionSizePct: 100,
      feeBps: 10,
      slippageBps: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: uid("st_"),
      name: "RSI(14) mean reversion",
      symbol: "ETHUSDT",
      venue: "crypto",
      interval: "1h",
      entry: [
        { id: uid("c_"), left: { kind: "rsi", period: 14 }, op: "crossAbove", right: { kind: "const", value: 30 } },
        { id: uid("c_"), left: { kind: "price", field: "close" }, op: "gt", right: { kind: "sma", period: 200 } },
      ],
      exit: [{ id: uid("c_"), left: { kind: "rsi", period: 14 }, op: "gt", right: { kind: "const", value: 65 } }],
      stopLossPct: 4,
      takeProfitPct: 8,
      positionSizePct: 50,
      feeBps: 10,
      slippageBps: 2,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
