"use client";
/**
 * Single multiplexed Binance WebSocket for the whole app.
 *  - Streams are reference-counted; SUBSCRIBE/UNSUBSCRIBE frames are sent live.
 *  - Reconnects with exponential backoff and fails over between hosts.
 *  - Health (status, last message, lag, reconnects) is published to the health store,
 *    which is what Market Data AI / System AI read. Nothing here is simulated.
 */
import { BINANCE_WS_HOSTS, type MiniTickerMsg } from "./binance";
import { useHealth } from "@/lib/store/health";
import { useMarket, type LiveTicker } from "@/lib/store/market";

type Handler = (data: unknown) => void;

const STALE_MS = 10_000;

/** Exchange clock minus local clock (ms), estimated from REST server-time pings. */
let clockOffsetMs = 0;
export function setBinanceClockOffset(ms: number) {
  if (Number.isFinite(ms)) clockOffsetMs = ms;
}
const DEAD_MS = 30_000;

class BinanceFeed {
  private ws: WebSocket | null = null;
  private hostIdx = 0;
  private handlers = new Map<string, Set<Handler>>();
  private refCount = new Map<string, number>();
  private reqId = 1;
  private backoff = 1000;
  private failuresOnHost = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingTickers = new Map<string, LiveTicker>();
  private lagSamples: number[] = [];
  private started = false;
  private openedAt = 0;
  private manualClose = false;

  start() {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    this.connect();
    this.watchdog = setInterval(() => this.checkHealth(), 2000);
  }

  /** Subscribe to a raw stream name, e.g. "btcusdt@kline_1m". Returns an unsubscribe fn. */
  subscribe(stream: string, handler: Handler): () => void {
    // Stream names are case-sensitive: lowercase symbol, camelCase stream type (e.g. btcusdt@miniTicker).
    const at = stream.indexOf("@");
    const s = at > 0 ? stream.slice(0, at).toLowerCase() + stream.slice(at) : stream;
    if (!this.handlers.has(s)) this.handlers.set(s, new Set());
    this.handlers.get(s)!.add(handler);
    const n = (this.refCount.get(s) ?? 0) + 1;
    this.refCount.set(s, n);
    if (n === 1) this.send("SUBSCRIBE", [s]);
    this.start();
    return () => {
      this.handlers.get(s)?.delete(handler);
      const left = (this.refCount.get(s) ?? 1) - 1;
      if (left <= 0) {
        this.refCount.delete(s);
        this.handlers.delete(s);
        this.send("UNSUBSCRIBE", [s]);
      } else this.refCount.set(s, left);
    };
  }

  /** Keep miniTicker streams for these symbols flowing into the market store. */
  watchTickers(symbols: readonly string[]): () => void {
    const offs = symbols.map((sym) =>
      this.subscribe(`${sym.toLowerCase()}@miniTicker`, (d) => this.onMiniTicker(d as MiniTickerMsg)),
    );
    return () => offs.forEach((f) => f());
  }

  reconnect() {
    this.health({ reconnects: useHealth.getState().connections["binance-ws"]!.reconnects + 1 });
    this.manualClose = true;
    this.ws?.close();
    this.manualClose = false;
    this.ws = null;
    this.backoff = 1000;
    this.connect();
  }

  get endpoint(): string {
    return `${BINANCE_WS_HOSTS[this.hostIdx]}/stream`;
  }

  private connect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const url = this.endpoint;
    this.health({ status: "connecting", endpoint: url, lastError: null });
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      this.health({ status: "error", lastError: (e as Error).message });
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.openedAt = Date.now();
      this.failuresOnHost = 0;
      this.backoff = 1000;
      const streams = Array.from(this.refCount.keys());
      if (streams.length) this.send("SUBSCRIBE", streams);
      // "connected" is only declared once data actually arrives (see onmessage).
    };
    ws.onmessage = (ev) => {
      const now = Date.now();
      let msg: { stream?: string; data?: unknown; result?: unknown; id?: number };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!msg.stream) return; // subscription acks
      useHealth.getState().bump("binance-ws", now);
      const data = msg.data as { E?: number };
      if (typeof data?.E === "number") this.recordLag(now + clockOffsetMs - data.E);
      const conn = useHealth.getState().connections["binance-ws"];
      if (conn && conn.status !== "connected") this.health({ status: "connected", lastError: null });
      const hs = this.handlers.get(msg.stream);
      hs?.forEach((h) => h(msg.data));
    };
    ws.onerror = () => {
      this.health({ lastError: `WebSocket error on ${url}` });
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.manualClose) return;
      this.failuresOnHost++;
      this.health({ status: "disconnected", lastError: ev.reason || `Closed (code ${ev.code})` });
      if (this.failuresOnHost >= 2) {
        this.hostIdx = (this.hostIdx + 1) % BINANCE_WS_HOSTS.length;
        this.failuresOnHost = 0;
      }
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    const delay = Math.min(this.backoff, 30_000);
    this.backoff = Math.min(this.backoff * 2, 30_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.health({ reconnects: (useHealth.getState().connections["binance-ws"]?.reconnects ?? 0) + 1 });
      this.connect();
    }, delay);
  }

  private send(method: "SUBSCRIBE" | "UNSUBSCRIBE", params: string[]) {
    if (this.ws?.readyState === WebSocket.OPEN && params.length) {
      this.ws.send(JSON.stringify({ method, params, id: this.reqId++ }));
    }
  }

  private checkHealth() {
    const c = useHealth.getState().connections["binance-ws"];
    if (!c || !this.ws) return;
    if (this.refCount.size === 0) return;
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const since = Math.max(c.lastMessageAt ?? 0, this.openedAt);
    const age = Date.now() - since;
    if (c.status === "connected" && age > STALE_MS) this.health({ status: "degraded", lastError: "No messages for 10 s" });
    if (age > DEAD_MS) {
      this.health({ lastError: "Stream silent for 30 s — reconnecting" });
      this.reconnect();
    }
  }

  private recordLag(ms: number) {
    this.lagSamples.push(ms);
    if (this.lagSamples.length > 50) this.lagSamples.shift();
    if (this.lagSamples.length % 5 === 0) {
      const sorted = [...this.lagSamples].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      this.health({ latencyMs: median === undefined ? null : Math.max(0, median) });
    }
  }

  private onMiniTicker(m: MiniTickerMsg) {
    this.pendingTickers.set(m.s, {
      symbol: m.s,
      price: Number(m.c),
      open24h: Number(m.o),
      high24h: Number(m.h),
      low24h: Number(m.l),
      volume24h: Number(m.v),
      quoteVolume24h: Number(m.q),
      eventTime: m.E,
      receivedAt: Date.now(),
    });
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        const batch = Array.from(this.pendingTickers.values());
        this.pendingTickers.clear();
        useMarket.getState().setTickers(batch);
      }, 200);
    }
  }

  private health(patch: Parameters<ReturnType<typeof useHealth.getState>["upsert"]>[1]) {
    useHealth.getState().upsert("binance-ws", patch);
  }
}

let singleton: BinanceFeed | null = null;
export function getBinanceFeed(): BinanceFeed {
  if (!singleton) singleton = new BinanceFeed();
  return singleton;
}
