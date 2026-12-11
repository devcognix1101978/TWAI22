"use client";
import { create } from "zustand";

export type ConnStatus = "connecting" | "connected" | "degraded" | "disconnected" | "error" | "not_configured" | "idle";

export interface ConnectionHealth {
  id: string;
  name: string;
  provider: string;
  kind: "websocket" | "rest" | "broker" | "llm";
  status: ConnStatus;
  endpoint: string | null;
  lastMessageAt: number | null;
  latencyMs: number | null;
  latencyLabel: string;
  messages: number;
  reconnects: number;
  lastError: string | null;
  note: string;
}

interface HealthState {
  connections: Record<string, ConnectionHealth>;
  upsert: (id: string, patch: Partial<ConnectionHealth>) => void;
  bump: (id: string, at: number) => void;
}

export const DEFAULT_CONNECTIONS: Record<string, ConnectionHealth> = {
  "binance-ws": {
    id: "binance-ws",
    name: "Binance market stream",
    provider: "Binance (public)",
    kind: "websocket",
    status: "idle",
    endpoint: null,
    lastMessageAt: null,
    latencyMs: null,
    latencyLabel: "feed lag",
    messages: 0,
    reconnects: 0,
    lastError: null,
    note: "Spot miniTicker / kline / depth streams. No API key.",
  },
  "binance-rest": {
    id: "binance-rest",
    name: "Binance REST",
    provider: "Binance (public)",
    kind: "rest",
    status: "idle",
    endpoint: null,
    lastMessageAt: null,
    latencyMs: null,
    latencyLabel: "round-trip",
    messages: 0,
    reconnects: 0,
    lastError: null,
    note: "Klines, exchange info, server-time pings.",
  },
  ecb: {
    id: "ecb",
    name: "ECB reference rates",
    provider: "Frankfurter (ECB data)",
    kind: "rest",
    status: "idle",
    endpoint: "https://api.frankfurter.dev/v1",
    lastMessageAt: null,
    latencyMs: null,
    latencyLabel: "round-trip",
    messages: 0,
    reconnects: 0,
    lastError: null,
    note: "Daily fixing ~16:00 CET on TARGET days. Not tradable.",
  },
  kite: {
    id: "kite",
    name: "Zerodha Kite Connect",
    provider: "Zerodha",
    kind: "broker",
    status: "idle",
    endpoint: "https://api.kite.trade",
    lastMessageAt: null,
    latencyMs: null,
    latencyLabel: "round-trip",
    messages: 0,
    reconnects: 0,
    lastError: null,
    note: "NSE · BSE · MCX quotes, ticker and orders via your own Kite app.",
  },
  angel: {
    id: "angel",
    name: "Angel One SmartAPI",
    provider: "Angel One",
    kind: "broker",
    status: "idle",
    endpoint: "https://apiconnect.angelone.in",
    lastMessageAt: null,
    latencyMs: null,
    latencyLabel: "round-trip",
    messages: 0,
    reconnects: 0,
    lastError: null,
    note: "NSE · BSE · MCX quotes, candles and holdings via your own SmartAPI app.",
  },
  gemini: {
    id: "gemini",
    name: "Gemini (explanations)",
    provider: "Google",
    kind: "llm",
    status: "idle",
    endpoint: null,
    lastMessageAt: null,
    latencyMs: null,
    latencyLabel: "round-trip",
    messages: 0,
    reconnects: 0,
    lastError: null,
    note: "Optional. Explains backtest results in plain language.",
  },
};

export const useHealth = create<HealthState>((set) => ({
  connections: DEFAULT_CONNECTIONS,
  upsert: (id, patch) =>
    set((s) => {
      const prev = s.connections[id];
      if (!prev) return s;
      return { connections: { ...s.connections, [id]: { ...prev, ...patch } } };
    }),
  bump: (id, at) =>
    set((s) => {
      const prev = s.connections[id];
      if (!prev) return s;
      return { connections: { ...s.connections, [id]: { ...prev, lastMessageAt: at, messages: prev.messages + 1 } } };
    }),
}));
