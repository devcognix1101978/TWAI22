import "server-only";
/**
 * Zerodha Kite Connect v3 adapter (server-side only).
 * Docs: https://kite.trade/docs/connect/v3/
 * Credentials come from env: KITE_API_KEY, KITE_API_SECRET. Live order placement
 * additionally requires KITE_ENABLE_LIVE_ORDERS=true.
 */
import { createHash } from "node:crypto";
import type { Candle } from "@/lib/market/types";
import {
  BrokerError,
  type BrokerAdapter,
  type BrokerOrder,
  type BrokerQuote,
  type BrokerSession,
  type Exchange,
  type Holding,
  type Instrument,
  type OrderRequest,
} from "./types";

const API = "https://api.kite.trade";
const LOGIN = "https://kite.zerodha.com/connect/login";

export function kiteChecksum(apiKey: string, requestToken: string, apiSecret: string): string {
  return createHash("sha256").update(apiKey + requestToken + apiSecret).digest("hex");
}

/** Next 06:00 IST after `now` — when Kite invalidates access tokens. */
export function kiteTokenExpiry(now = Date.now()): number {
  const istMs = now + 330 * 60_000;
  const d = new Date(istMs);
  const six = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 6, 0, 0) - 330 * 60_000;
  return six > now ? six : six + 86400_000;
}

/** Parse Kite's instruments CSV dump. */
export function parseInstrumentsCsv(csv: string): Instrument[] {
  const lines = csv.trim().split(/\r?\n/);
  const header = (lines.shift() ?? "").split(",");
  const idx = (k: string) => header.indexOf(k);
  const iTok = idx("instrument_token");
  const iEx = idx("exchange_token");
  const iSym = idx("tradingsymbol");
  const iName = idx("name");
  const iExp = idx("expiry");
  const iStrike = idx("strike");
  const iTick = idx("tick_size");
  const iLot = idx("lot_size");
  const iType = idx("instrument_type");
  const iSeg = idx("segment");
  const iExch = idx("exchange");
  const out: Instrument[] = [];
  for (const line of lines) {
    const c = splitCsv(line);
    out.push({
      token: Number(c[iTok]),
      exchangeToken: Number(c[iEx]),
      tradingsymbol: c[iSym] ?? "",
      name: c[iName] ?? "",
      expiry: c[iExp] ? c[iExp]! : null,
      strike: Number(c[iStrike] ?? 0),
      tickSize: Number(c[iTick] ?? 0.05),
      lotSize: Number(c[iLot] ?? 1),
      instrumentType: c[iType] ?? "",
      segment: c[iSeg] ?? "",
      exchange: c[iExch] ?? "",
    });
  }
  return out;
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (ch === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

interface KiteEnvelope<T> {
  status: "success" | "error";
  data?: T;
  message?: string;
  error_type?: string;
}

export class KiteAdapter implements BrokerAdapter {
  readonly id = "kite";
  readonly name = "Zerodha Kite Connect";

  private get apiKey() {
    return process.env.KITE_API_KEY?.trim() ?? "";
  }
  private get apiSecret() {
    return process.env.KITE_API_SECRET?.trim() ?? "";
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0 && this.apiSecret.length > 0;
  }

  liveOrdersEnabled(): boolean {
    return process.env.KITE_ENABLE_LIVE_ORDERS === "true";
  }

  /** Public api_key (not a secret; it appears in Kite's own login URL). */
  publicApiKey(): string {
    return this.apiKey;
  }

  loginUrl(): string {
    if (!this.isConfigured()) throw new BrokerError("Kite is not configured", 503, "not_configured");
    return `${LOGIN}?v=3&api_key=${encodeURIComponent(this.apiKey)}`;
  }

  private async call<T>(
    path: string,
    init: { method?: string; session?: BrokerSession; form?: Record<string, string | number | undefined> } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { "X-Kite-Version": "3" };
    if (init.session) headers.Authorization = `token ${this.apiKey}:${init.session.accessToken}`;
    let body: string | undefined;
    if (init.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(init.form)) if (v !== undefined && v !== "") p.set(k, String(v));
      body = p.toString();
    }
    const res = await fetch(API + path, { method: init.method ?? "GET", headers, body, cache: "no-store" });
    const text = await res.text();
    let env: KiteEnvelope<T>;
    try {
      env = JSON.parse(text) as KiteEnvelope<T>;
    } catch {
      throw new BrokerError(`Kite returned non-JSON (HTTP ${res.status})`, 502);
    }
    if (!res.ok || env.status !== "success") {
      const status = res.status === 403 ? 401 : res.status >= 400 ? res.status : 502;
      throw new BrokerError(env.message ?? `Kite HTTP ${res.status}`, status, env.error_type ?? "broker_error");
    }
    return env.data as T;
  }

  async createSession(requestToken: string): Promise<BrokerSession> {
    const data = await this.call<{ access_token: string; user_id: string; user_name: string }>("/session/token", {
      method: "POST",
      form: {
        api_key: this.apiKey,
        request_token: requestToken,
        checksum: kiteChecksum(this.apiKey, requestToken, this.apiSecret),
      },
    });
    return { accessToken: data.access_token, userId: data.user_id, userName: data.user_name, expiresAt: kiteTokenExpiry() };
  }

  async quotes(session: BrokerSession, instruments: string[]): Promise<Record<string, BrokerQuote>> {
    if (instruments.length === 0) return {};
    const q = instruments.map((i) => `i=${encodeURIComponent(i)}`).join("&");
    type Raw = {
      instrument_token: number;
      last_price: number;
      ohlc: { open: number; high: number; low: number; close: number };
      net_change?: number;
      volume?: number;
      last_trade_time?: string;
      timestamp?: string;
      oi?: number;
      depth?: { buy: DepthRaw[]; sell: DepthRaw[] };
    };
    type DepthRaw = { price: number; quantity: number; orders: number };
    const data = await this.call<Record<string, Raw>>(`/quote?${q}`, { session });
    const out: Record<string, BrokerQuote> = {};
    for (const [k, r] of Object.entries(data)) {
      out[k] = {
        instrument: k,
        token: r.instrument_token,
        lastPrice: r.last_price,
        open: r.ohlc.open,
        high: r.ohlc.high,
        low: r.ohlc.low,
        close: r.ohlc.close,
        change: r.ohlc.close ? r.last_price - r.ohlc.close : 0,
        volume: r.volume ?? null,
        lastTradeTime: r.last_trade_time ?? null,
        timestamp: r.timestamp ?? null,
        depth: r.depth ? { buy: r.depth.buy, sell: r.depth.sell } : null,
        oi: r.oi ?? null,
      };
    }
    return out;
  }

  async instruments(session: BrokerSession, exchange: Exchange): Promise<Instrument[]> {
    const res = await fetch(`${API}/instruments/${exchange}`, {
      headers: { "X-Kite-Version": "3", Authorization: `token ${this.apiKey}:${session.accessToken}` },
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new BrokerError(`Kite instruments HTTP ${res.status}`, res.status === 403 ? 401 : 502);
    return parseInstrumentsCsv(await res.text());
  }

  async historical(session: BrokerSession, token: number, interval: string, from: Date, to: Date): Promise<Candle[]> {
    const fmt = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 19).replace("T", " ");
    const q = new URLSearchParams({ from: fmt(from), to: fmt(to) });
    const data = await this.call<{ candles: [string, number, number, number, number, number][] }>(
      `/instruments/historical/${token}/${interval}?${q}`,
      { session },
    );
    return data.candles.map(([t, o, h, l, c, v]) => ({
      time: Math.floor(new Date(t.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")).getTime() / 1000),
      open: o,
      high: h,
      low: l,
      close: c,
      volume: v,
    }));
  }

  async placeOrder(session: BrokerSession, o: OrderRequest): Promise<{ orderId: string }> {
    if (!this.liveOrdersEnabled()) throw new BrokerError("Live orders are disabled (KITE_ENABLE_LIVE_ORDERS)", 403, "live_disabled");
    const data = await this.call<{ order_id: string }>("/orders/regular", {
      method: "POST",
      session,
      form: {
        exchange: o.exchange,
        tradingsymbol: o.tradingsymbol,
        transaction_type: o.transactionType,
        order_type: o.orderType,
        quantity: o.quantity,
        product: o.product,
        price: o.price,
        trigger_price: o.triggerPrice,
        validity: o.validity ?? "DAY",
        tag: o.tag ?? "twai",
      },
    });
    return { orderId: data.order_id };
  }

  async orders(session: BrokerSession): Promise<BrokerOrder[]> {
    type Raw = {
      order_id: string; status: string; tradingsymbol: string; exchange: string; transaction_type: string;
      order_type: string; quantity: number; filled_quantity: number; price: number; average_price: number;
      order_timestamp: string | null; status_message: string | null;
    };
    const data = await this.call<Raw[]>("/orders", { session });
    return data.map((r) => ({
      orderId: r.order_id,
      status: r.status,
      tradingsymbol: r.tradingsymbol,
      exchange: r.exchange,
      transactionType: r.transaction_type,
      orderType: r.order_type,
      quantity: r.quantity,
      filledQuantity: r.filled_quantity,
      price: r.price,
      averagePrice: r.average_price,
      orderTimestamp: r.order_timestamp,
      statusMessage: r.status_message,
    }));
  }

  async holdings(session: BrokerSession): Promise<Holding[]> {
    type Raw = { tradingsymbol: string; exchange: string; quantity: number; average_price: number; last_price: number; pnl: number };
    const data = await this.call<Raw[]>("/portfolio/holdings", { session });
    return data.map((r) => ({
      tradingsymbol: r.tradingsymbol,
      exchange: r.exchange,
      quantity: r.quantity,
      averagePrice: r.average_price,
      lastPrice: r.last_price,
      pnl: r.pnl,
    }));
  }

  async logout(session: BrokerSession): Promise<void> {
    const q = new URLSearchParams({ api_key: this.apiKey, access_token: session.accessToken });
    await this.call<boolean>(`/session/token?${q}`, { method: "DELETE" }).catch(() => undefined);
  }
}

export const kite = new KiteAdapter();
