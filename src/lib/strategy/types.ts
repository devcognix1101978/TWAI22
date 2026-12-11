import type { Interval } from "@/lib/market/types";

export type StrategyVenue = "crypto" | "nse" | "bse" | "mcx";

export const STRATEGY_VENUES: { id: StrategyVenue; label: string }[] = [
  { id: "nse", label: "NSE (India)" },
  { id: "bse", label: "BSE (India)" },
  { id: "mcx", label: "MCX (India)" },
  { id: "crypto", label: "Crypto (Binance spot)" },
];

export function isIndiaVenue(v: StrategyVenue): v is "nse" | "bse" | "mcx" {
  return v === "nse" || v === "bse" || v === "mcx";
}

export type PriceField = "close" | "open" | "high" | "low";

export type Operand =
  | { kind: "price"; field: PriceField }
  | { kind: "sma"; period: number }
  | { kind: "ema"; period: number }
  | { kind: "rsi"; period: number }
  | { kind: "macd"; part: "line" | "signal" | "hist"; fast: number; slow: number; signal: number }
  | { kind: "bb"; band: "upper" | "mid" | "lower"; period: number; mult: number }
  | { kind: "atr"; period: number }
  | { kind: "const"; value: number };

export type Comparator = "gt" | "lt" | "crossAbove" | "crossBelow";

export interface Condition {
  id: string;
  left: Operand;
  op: Comparator;
  right: Operand;
}

export interface Strategy {
  id: string;
  name: string;
  /**
   * crypto: Binance spot pair (BTCUSDT). nse/bse: exchange trading symbol (RELIANCE, NIFTY 50).
   * mcx: commodity underlying (GOLD); backtests use the current front-month future from the broker.
   */
  symbol: string;
  venue: StrategyVenue;
  interval: Interval;
  /** Long-only in v1: enter when ALL entry conditions hold; exit when ANY exit condition holds. */
  entry: Condition[];
  exit: Condition[];
  stopLossPct: number | null;
  takeProfitPct: number | null;
  /** % of equity committed per entry (1–100). */
  positionSizePct: number;
  feeBps: number;
  slippageBps: number;
  createdAt: number;
  updatedAt: number;
}

export const COMPARATOR_LABEL: Record<Comparator, string> = {
  gt: "is above",
  lt: "is below",
  crossAbove: "crosses above",
  crossBelow: "crosses below",
};

export function operandLabel(o: Operand): string {
  switch (o.kind) {
    case "price":
      return o.field === "close" ? "Close" : o.field[0]!.toUpperCase() + o.field.slice(1);
    case "sma":
      return `SMA(${o.period})`;
    case "ema":
      return `EMA(${o.period})`;
    case "rsi":
      return `RSI(${o.period})`;
    case "macd":
      return `MACD ${o.part}(${o.fast},${o.slow},${o.signal})`;
    case "bb":
      return `BB ${o.band}(${o.period},${o.mult})`;
    case "atr":
      return `ATR(${o.period})`;
    case "const":
      return String(o.value);
  }
}

export function conditionLabel(c: Condition): string {
  return `${operandLabel(c.left)} ${COMPARATOR_LABEL[c.op]} ${operandLabel(c.right)}`;
}
