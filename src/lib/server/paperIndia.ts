import "server-only";
/** Server-side India paper book: stored in Redis, moved forward by the cron and by an open tab. */
import { angel } from "@/lib/brokers/angel";
import { sealSession, unsealSession } from "@/lib/brokers/session";
import type { BrokerSession, Exchange } from "@/lib/brokers/types";
import { MCX_UNDERLYINGS } from "@/lib/brokers/universe";
import { aggregateCandles, DERIVED, planIndiaRequest } from "@/lib/data/india-history";
import { futurePointValue, paperSpec, type PaperContract } from "@/lib/paper/contracts";
import { emptyBook, type IndiaBook, type TickDeps } from "@/lib/paper/indiaBook";
import { getJson, lock, redis, redisConfigured, setJson } from "./redis";

const BOOK_KEY = "twai:paper:india:book";
const LOCK_KEY = "twai:paper:india:lock";
const ANGEL_KEY = "twai:angel:session";

export const serverPaperEnabled = () => redisConfigured() && Boolean(process.env.SESSION_SECRET?.trim());

/** Keep the owner's Angel One session server-side (encrypted) until it expires at midnight IST. */
export async function saveAngelSession(s: BrokerSession): Promise<void> {
  if (!serverPaperEnabled()) return;
  const ttl = Math.floor((s.expiresAt - Date.now()) / 1000);
  if (ttl > 0) await redis("SET", ANGEL_KEY, sealSession(s), "EX", ttl);
}

export async function clearAngelSession(): Promise<void> {
  if (serverPaperEnabled()) await redis("DEL", ANGEL_KEY);
}

export async function loadAngelSession(): Promise<BrokerSession | null> {
  if (!serverPaperEnabled()) return null;
  return unsealSession(await redis<string | null>("GET", ANGEL_KEY));
}

export async function loadBook(): Promise<IndiaBook | null> {
  return getJson<IndiaBook>(BOOK_KEY);
}

export async function saveBook(b: IndiaBook): Promise<IndiaBook> {
  const next = { ...b, rev: (b.rev ?? 0) + 1 };
  await setJson(BOOK_KEY, next);
  return next;
}

/** Run `fn` on the stored book under the lock and persist its result. */
export async function withBook<T>(fn: (b: IndiaBook) => Promise<{ book: IndiaBook; result?: T }>): Promise<{ book: IndiaBook; result?: T }> {
  const release = await lock(LOCK_KEY);
  if (!release) throw Object.assign(new Error("The paper account is busy; try again."), { status: 409 });
  try {
    const cur = (await loadBook()) ?? emptyBook();
    const out = await fn(cur);
    const saved = await saveBook(out.book);
    return { book: saved, result: out.result };
  } finally {
    await release();
  }
}

/** Data access through Angel One with the stored session (server runner). */
export function angelDeps(session: BrokerSession): TickDeps {
  const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return {
    quotes: async (keys) => (keys.length ? angel.quotes(session, keys) : {}),
    history: async (exchange, symbol, st, bars) => {
      const isUnderlying = exchange === "MCX" && MCX_UNDERLYINGS.includes(symbol.toUpperCase());
      const [inst] = await angel.resolve(exchange as Exchange, isUnderlying ? { underlyings: [symbol] } : { symbols: [symbol] });
      if (!inst) throw new Error(`${exchange}:${symbol} was not found at Angel One.`);
      const plan = planIndiaRequest(st.interval, bars);
      const to = new Date();
      const from = new Date(to.getTime() - plan.days * 86400_000);
      let candles = (await angel.historical(session, exchange as Exchange, inst.token, plan.brokerInterval, from, to)).sort((a, b) => a.time - b.time);
      const d = DERIVED[st.interval];
      if (d) candles = aggregateCandles(candles, d.group);
      return candles.slice(-bars);
    },
    resolve: async (exchange, symbol): Promise<PaperContract> => {
      const ps = paperSpec(exchange, symbol);
      if (!ps) throw new Error(`${exchange}:${symbol} can't be paper-traded.`);
      if (ps.kind === "equity") {
        const [inst] = await angel.resolve(exchange as Exchange, { symbols: [symbol] });
        if (!inst) throw new Error(`${exchange}:${symbol} was not found at Angel One.`);
        return { key: `${exchange}:${symbol}`, kind: "equity", exchange, tradingsymbol: inst.tradingsymbol, token: inst.token, underlying: symbol, expiry: null, brokerLot: 1, pointValue: 1 };
      }
      const { spec } = ps;
      const [inst] = await angel.resolve(spec.exchange, { underlyings: [spec.underlying] });
      if (!inst || (inst.expiry && inst.expiry < today())) throw new Error(`No current ${spec.underlying} futures contract on ${spec.exchange}.`);
      const pv = futurePointValue(spec, inst);
      if ("error" in pv) throw new Error(pv.error);
      return { key: `${spec.exchange}:${inst.tradingsymbol}`, kind: "future", exchange: spec.exchange, tradingsymbol: inst.tradingsymbol, token: inst.token, underlying: spec.underlying, expiry: inst.expiry, brokerLot: inst.lotSize, pointValue: pv.value, lot: spec.lot ?? `${inst.lotSize} units` };
    },
    marginPerLot: async (c, lots) => (await angel.margin(session, c.exchange as Exchange, c.token, c.brokerLot * lots, 0)) / lots,
  };
}

/** Deps that refuse broker access (no session): actions that need prices fail clearly instead of guessing. */
export const noBrokerDeps: TickDeps = {
  quotes: async () => {
    throw new Error("Angel One isn't signed in on the server. Sign in again in Settings.");
  },
  history: async () => {
    throw new Error("Angel One isn't signed in on the server.");
  },
  resolve: async () => {
    throw new Error("Angel One isn't signed in on the server.");
  },
  marginPerLot: async () => {
    throw new Error("Angel One isn't signed in on the server.");
  },
};
