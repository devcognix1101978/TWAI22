"use client";
/** Client helpers: resolve what a symbol trades as on paper, and fetch real margin from the broker. */
import type { Instrument } from "@/lib/brokers/types";
import type { IndiaProvider } from "@/lib/data/india-history";
import { futurePointValue, paperSpec, type PaperContract } from "./contracts";
import type { NewOrder, OrderType, Side } from "./engine";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message: string } };
  if (!res.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  return body;
}

/** Resolve "NSE:RELIANCE" → the equity; "NSE:NIFTY 50" → current NIFTY future; "MCX:GOLD" → current GOLD future. */
export async function resolvePaperContract(provider: IndiaProvider, exchange: string, symbol: string): Promise<PaperContract> {
  const ps = paperSpec(exchange, symbol);
  if (!ps) throw new Error(`${exchange}:${symbol} can't be paper-traded.`);
  if (ps.kind === "equity") {
    const { instruments } = await getJson<{ instruments: Instrument[] }>(`/api/broker/${provider}/instruments?${new URLSearchParams({ exchange, symbols: symbol })}`);
    const inst = instruments[0];
    if (!inst) throw new Error(`${exchange}:${symbol} was not found at the broker.`);
    return { key: `${exchange}:${symbol}`, kind: "equity", exchange, tradingsymbol: inst.tradingsymbol, token: inst.token, underlying: symbol, expiry: null, brokerLot: 1, pointValue: 1 };
  }
  const { spec } = ps;
  const { instruments } = await getJson<{ instruments: Instrument[] }>(`/api/broker/${provider}/instruments?${new URLSearchParams({ exchange: spec.exchange, underlyings: spec.underlying })}`);
  const inst = instruments[0];
  if (!inst) throw new Error(`No current ${spec.underlying} futures contract found on ${spec.exchange}.`);
  const pv = futurePointValue(spec, inst);
  if ("error" in pv) throw new Error(pv.error);
  return {
    key: `${spec.exchange}:${inst.tradingsymbol}`,
    kind: "future",
    exchange: spec.exchange,
    tradingsymbol: inst.tradingsymbol,
    token: inst.token,
    underlying: spec.underlying,
    expiry: inst.expiry,
    brokerLot: inst.lotSize,
    pointValue: pv.value,
    lot: spec.lot ?? `${inst.lotSize} units`,
  };
}

/** Margin per lot (₹) from the broker's margin calculator. Angel One only for now. */
export async function fetchMarginPerLot(provider: IndiaProvider, c: PaperContract, lots = 1): Promise<number> {
  if (provider !== "angel") throw new Error("Futures paper trading needs Angel One's margin calculator; Kite isn't wired for margins yet.");
  const q = new URLSearchParams({ exchange: c.exchange, token: String(c.token), qty: String(c.brokerLot * lots), price: "0" });
  const { margin } = await getJson<{ margin: number }>(`/api/broker/angel/margin?${q}`);
  return margin / lots;
}

/** Build the engine order for a contract (futures carry point value and margin). */
export function buildOrder(c: PaperContract, o: { id: string; side: Side; type: OrderType; qty: number; limitPrice?: number; stopPrice?: number; marginPerLot?: number }): NewOrder {
  const base: NewOrder = { id: o.id, symbol: c.key, side: o.side, type: o.type, qty: o.qty, limitPrice: o.limitPrice, stopPrice: o.stopPrice };
  if (c.kind === "future") return { ...base, multiplier: c.pointValue, marginPerUnit: o.side === "buy" ? o.marginPerLot : undefined };
  return base;
}

export function todayIst(now = Date.now()): string {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}
