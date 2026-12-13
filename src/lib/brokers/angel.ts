import "server-only";
/**
 * Angel One SmartAPI adapter (server-side only).
 * Docs: https://smartapi.angelbroking.com/docs
 * Env: ANGEL_API_KEY (SmartAPI app key). Login uses the user's client code,
 * MPIN and a current TOTP code — none of which are stored. The resulting
 * JWT lives only in an encrypted httpOnly cookie until midnight IST.
 * Live order placement is not implemented for Angel One yet.
 */
import type { Candle } from "@/lib/market/types";
import {
  ANGEL_INTERVALS,
  ANGEL_MAX_DAYS,
  angelDate,
  angelTokenExpiry,
  buildIndex,
  frontMonth,
  keepScrip,
  parseAngelTime,
  toInstrument,
  type AngelScrip,
  type ScripIndex,
} from "./angel-scrip";
import { BrokerError, type BrokerQuote, type BrokerSession, type Exchange, type Holding, type Instrument } from "./types";

const API = "https://apiconnect.angelone.in";
const SCRIP_MASTER = "https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json";
const SCRIP_TTL_MS = 6 * 3600_000;

interface Envelope<T> {
  status?: boolean | string;
  success?: boolean;
  message?: string;
  errorcode?: string;
  errorCode?: string;
  data?: T;
}

let scripCache: { at: number; index: ScripIndex } | null = null;
let scripInflight: Promise<ScripIndex> | null = null;

async function scripIndex(): Promise<ScripIndex> {
  if (scripCache && Date.now() - scripCache.at < SCRIP_TTL_MS) return scripCache.index;
  if (scripInflight) return scripInflight;
  scripInflight = (async () => {
    const res = await fetch(SCRIP_MASTER, { cache: "no-store" });
    if (!res.ok) throw new BrokerError(`Angel One instrument master unavailable (HTTP ${res.status})`, 502, "instruments_unavailable");
    const rows = ((await res.json()) as AngelScrip[]).filter(keepScrip);
    const index = buildIndex(rows);
    scripCache = { at: Date.now(), index };
    return index;
  })().finally(() => {
    scripInflight = null;
  });
  return scripInflight;
}

export class AngelAdapter {
  readonly id = "angel";
  readonly name = "Angel One SmartAPI";

  private get apiKey() {
    return process.env.ANGEL_API_KEY?.trim() ?? "";
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private headers(jwt?: string, clientIp = "127.0.0.1"): Record<string, string> {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-UserType": "USER",
      "X-SourceID": "WEB",
      "X-ClientLocalIP": clientIp,
      "X-ClientPublicIP": clientIp,
      "X-MACAddress": "00:00:00:00:00:00",
      "X-PrivateKey": this.apiKey,
    };
    if (jwt) h.Authorization = `Bearer ${jwt}`;
    return h;
  }

  private async call<T>(path: string, init: { method?: "GET" | "POST"; jwt?: string; body?: unknown; clientIp?: string } = {}): Promise<T> {
    if (!this.isConfigured()) throw new BrokerError("Angel One SmartAPI is not configured on this server.", 503, "not_configured");
    let res: Response;
    try {
      res = await fetch(API + path, {
        method: init.method ?? "GET",
        headers: this.headers(init.jwt, init.clientIp),
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        cache: "no-store",
      });
    } catch (e) {
      throw new BrokerError(`Angel One unreachable: ${(e as Error).message}`, 502, "unreachable");
    }
    const text = await res.text();
    let env: Envelope<T>;
    try {
      env = JSON.parse(text) as Envelope<T>;
    } catch {
      throw new BrokerError(`Angel One returned HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ""}`, res.status === 429 ? 429 : 502, res.status === 429 ? "rate_limited" : "broker_error");
    }
    const ok = env.status === true || env.status === "true" || env.success === true;
    if (!res.ok || !ok) {
      const code = env.errorcode || env.errorCode || `http_${res.status}`;
      const expired = ["AG8001", "AG8002", "AG8003", "AB1010", "AB1011"].includes(code);
      throw new BrokerError(env.message || `Angel One error ${code}`, expired ? 401 : res.status === 403 ? 403 : 502, expired ? "login_required" : code);
    }
    return env.data as T;
  }

  async createSession(input: { clientCode: string; pin: string; totp: string; clientIp?: string }): Promise<BrokerSession> {
    const data = await this.call<{ jwtToken: string }>("/rest/auth/angelbroking/user/v1/loginByPassword", {
      method: "POST",
      body: { clientcode: input.clientCode, password: input.pin, totp: input.totp },
      clientIp: input.clientIp,
    });
    if (!data?.jwtToken) throw new BrokerError("Angel One login returned no token", 502, "login_failed");
    let userName = input.clientCode;
    try {
      const p = await this.call<{ name?: string; clientcode?: string }>("/rest/secure/angelbroking/user/v1/getProfile", { jwt: data.jwtToken, clientIp: input.clientIp });
      userName = p?.name?.trim() || input.clientCode;
    } catch {
      /* profile is cosmetic */
    }
    return { accessToken: data.jwtToken, userId: input.clientCode, userName, expiresAt: angelTokenExpiry() };
  }

  /** Quotes keyed by the Kite-style instrument names requested ("NSE:RELIANCE"). */
  async quotes(session: BrokerSession, instruments: string[]): Promise<Record<string, BrokerQuote>> {
    const index = await scripIndex();
    const resolved = instruments
      .map((name) => ({ name, scrip: index.bySymbol.get(name.toUpperCase()) }))
      .filter((x): x is { name: string; scrip: AngelScrip } => Boolean(x.scrip));
    const byKey = new Map(resolved.map((x) => [`${x.scrip.exch_seg}:${x.scrip.token}`, x.name]));
    const out: Record<string, BrokerQuote> = {};
    for (let i = 0; i < resolved.length; i += 50) {
      const chunk = resolved.slice(i, i + 50);
      const exchangeTokens: Record<string, string[]> = {};
      for (const { scrip } of chunk) (exchangeTokens[scrip.exch_seg] ??= []).push(scrip.token);
      const data = await this.call<{ fetched: AngelQuote[] }>("/rest/secure/angelbroking/market/v1/quote/", {
        method: "POST",
        jwt: session.accessToken,
        body: { mode: "FULL", exchangeTokens },
      });
      for (const q of data?.fetched ?? []) {
        const name = byKey.get(`${q.exchange}:${q.symbolToken}`);
        if (!name) continue;
        const prevClose = Number.isFinite(q.netChange) ? q.ltp - q.netChange : q.close;
        out[name] = {
          instrument: name,
          token: Number(q.symbolToken),
          lastPrice: q.ltp,
          open: q.open,
          high: q.high,
          low: q.low,
          close: prevClose,
          change: Number.isFinite(q.netChange) ? q.netChange : q.ltp - q.close,
          volume: Number.isFinite(q.tradeVolume) ? q.tradeVolume : null,
          lastTradeTime: parseAngelTime(q.exchTradeTime),
          timestamp: parseAngelTime(q.exchFeedTime),
          depth: q.depth
            ? {
                buy: (q.depth.buy ?? []).map((d) => ({ price: d.price, quantity: d.quantity, orders: d.orders })),
                sell: (q.depth.sell ?? []).map((d) => ({ price: d.price, quantity: d.quantity, orders: d.orders })),
              }
            : null,
          oi: q.opnInterest ? q.opnInterest : null,
        };
      }
    }
    return out;
  }

  async resolve(exchange: Exchange, params: { underlyings?: string[]; symbols?: string[] }): Promise<Instrument[]> {
    const index = await scripIndex();
    if (params.underlyings) {
      const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
      const seg = exchange === "NFO" || exchange === "BFO" ? exchange : "MCX";
      return params.underlyings.map((u) => frontMonth(index, u, today, seg)).filter((x): x is AngelScrip => Boolean(x)).map(toInstrument);
    }
    return (params.symbols ?? [])
      .map((s) => index.bySymbol.get(`${exchange}:${s.toUpperCase()}`))
      .filter((x): x is AngelScrip => Boolean(x))
      .map((r) => ({ ...toInstrument(r), tradingsymbol: r.symbol }));
  }

  /**
   * Exchange margin for buying `qty` units (lots × lot size) of a contract, from Angel One's margin calculator.
   * Returns the total margin in ₹ as computed by Angel One (SPAN + exposure for futures).
   */
  async margin(session: BrokerSession, exchange: Exchange, token: number, qty: number, price: number): Promise<number> {
    const data = await this.call<{ totalMarginRequired?: number | string } | null>("/rest/secure/angelbroking/margin/v1/batch", {
      method: "POST",
      jwt: session.accessToken,
      body: { positions: [{ exchange, qty, price, productType: "CARRYFORWARD", token: String(token), tradeType: "BUY", orderType: price > 0 ? "LIMIT" : "MARKET" }] },
    });
    const total = Number(data?.totalMarginRequired);
    if (!Number.isFinite(total) || total <= 0) throw new BrokerError("Angel One returned no margin for this contract.", 502, "margin_unavailable");
    return total;
  }

  async historical(session: BrokerSession, exchange: Exchange, token: number, interval: string, from: Date, to: Date): Promise<Candle[]> {
    const iv = ANGEL_INTERVALS[interval];
    if (!iv) throw new BrokerError(`Unsupported interval ${interval}`, 400, "bad_request");
    const maxMs = (ANGEL_MAX_DAYS[iv] ?? 30) * 86400_000;
    const start = new Date(Math.max(from.getTime(), to.getTime() - maxMs));
    const rows = await this.call<[string, number, number, number, number, number][] | null>("/rest/secure/angelbroking/historical/v1/getCandleData", {
      method: "POST",
      jwt: session.accessToken,
      body: { exchange, symboltoken: String(token), interval: iv, fromdate: angelDate(start), todate: angelDate(to) },
    });
    return (rows ?? []).map(([t, o, h, l, c, v]) => ({ time: Math.floor(new Date(t).getTime() / 1000), open: o, high: h, low: l, close: c, volume: v }));
  }

  async holdings(session: BrokerSession): Promise<Holding[]> {
    const data = await this.call<{ holdings?: AngelHolding[] } | AngelHolding[] | null>("/rest/secure/angelbroking/portfolio/v1/getAllHolding", { jwt: session.accessToken });
    const list = Array.isArray(data) ? data : (data?.holdings ?? []);
    return list.map((h) => ({
      tradingsymbol: h.tradingsymbol,
      exchange: h.exchange,
      quantity: Number(h.quantity) || 0,
      averagePrice: Number(h.averageprice) || 0,
      lastPrice: Number(h.ltp) || 0,
      pnl: Number(h.profitandloss) || 0,
    }));
  }

  async logout(session: BrokerSession): Promise<void> {
    try {
      await this.call("/rest/secure/angelbroking/user/v1/logout", { method: "POST", jwt: session.accessToken, body: { clientcode: session.userId } });
    } catch {
      /* cookie is cleared regardless */
    }
  }
}

interface AngelQuote {
  exchange: string;
  tradingSymbol: string;
  symbolToken: string;
  ltp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  netChange: number;
  tradeVolume: number;
  opnInterest?: number;
  exchFeedTime?: string;
  exchTradeTime?: string;
  depth?: { buy?: { price: number; quantity: number; orders: number }[]; sell?: { price: number; quantity: number; orders: number }[] };
}

interface AngelHolding {
  tradingsymbol: string;
  exchange: string;
  quantity: number | string;
  averageprice: number | string;
  ltp: number | string;
  profitandloss: number | string;
}

export const angel = new AngelAdapter();
