"use client";
/** Client helpers: resolve what a symbol trades as on paper, and fetch real margin from the broker. */
import type { BrokerQuote, Instrument } from "@/lib/brokers/types";
import { fetchIndiaHistory, type IndiaExchange, type IndiaProvider } from "@/lib/data/india-history";
import { futurePointValue, paperSpec, type PaperContract } from "./contracts";
import type { TickDeps } from "./indiaBook";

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

/** Browser-side data access for the India book (local mode): everything through this app's broker routes. */
export function clientDeps(provider: IndiaProvider): TickDeps {
  return {
    quotes: async (keys) => {
      if (!keys.length) return {};
      const q = keys.map((k) => `i=${encodeURIComponent(k)}`).join("&");
      const { quotes } = await getJson<{ quotes: Record<string, BrokerQuote> }>(`/api/broker/${provider}/quote?${q}`);
      return quotes;
    },
    history: async (exchange, symbol, st, bars) => (await fetchIndiaHistory(provider, exchange as IndiaExchange, symbol, st.interval, bars)).candles,
    resolve: (exchange, symbol) => resolvePaperContract(provider, exchange, symbol),
    marginPerLot: (c, lots) => fetchMarginPerLot(provider, c, lots),
  };
}
