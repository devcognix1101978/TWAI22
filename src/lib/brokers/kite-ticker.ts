/**
 * Kite Connect WebSocket (wss://ws.kite.trade) binary tick parser.
 * Spec: https://kite.trade/docs/connect/v3/websocket/
 *  - A binary message starts with int16 packet count, then for each packet an
 *    int16 length followed by the packet bytes. All integers are big-endian.
 *  - 1-byte messages are heartbeats. Text messages are JSON (order updates, errors).
 *  - Prices are integers in paise (÷100); CDS ÷10,000,000; BCD ÷10,000.
 */

export type TickMode = "ltp" | "quote" | "full";

export interface KiteTick {
  token: number;
  mode: TickMode;
  tradable: boolean;
  lastPrice: number;
  lastQty?: number;
  avgPrice?: number;
  volume?: number;
  buyQty?: number;
  sellQty?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  change?: number;
  lastTradeTime?: number; // ms epoch
  oi?: number;
  exchangeTime?: number; // ms epoch
  depth?: { buy: { qty: number; price: number; orders: number }[]; sell: { qty: number; price: number; orders: number }[] };
}

const SEGMENT = { nse: 1, nfo: 2, cds: 3, bse: 4, bfo: 5, bcd: 6, mcx: 7, mcxsx: 8, indices: 9 } as const;

function divisor(token: number): number {
  const seg = token & 0xff;
  if (seg === SEGMENT.cds) return 10_000_000;
  if (seg === SEGMENT.bcd) return 10_000;
  return 100;
}

export function isHeartbeat(buf: ArrayBuffer): boolean {
  return buf.byteLength === 1;
}

export function parseKiteBinary(buf: ArrayBuffer): KiteTick[] {
  if (buf.byteLength < 2) return [];
  const view = new DataView(buf);
  const count = view.getInt16(0);
  let off = 2;
  const ticks: KiteTick[] = [];
  for (let n = 0; n < count; n++) {
    if (off + 2 > buf.byteLength) break;
    const len = view.getInt16(off);
    off += 2;
    if (off + len > buf.byteLength) break;
    const t = parsePacket(new DataView(buf, off, len));
    if (t) ticks.push(t);
    off += len;
  }
  return ticks;
}

function parsePacket(v: DataView): KiteTick | null {
  const len = v.byteLength;
  if (len < 8) return null;
  const token = v.getUint32(0);
  const seg = token & 0xff;
  const d = divisor(token);
  const i32 = (o: number) => v.getInt32(o);
  const tradable = seg !== SEGMENT.indices;

  if (len === 8) return { token, mode: "ltp", tradable, lastPrice: i32(4) / d };

  if (!tradable && (len === 28 || len === 32)) {
    const lastPrice = i32(4) / d;
    const close = i32(20) / d;
    const t: KiteTick = {
      token,
      mode: len === 28 ? "quote" : "full",
      tradable,
      lastPrice,
      high: i32(8) / d,
      low: i32(12) / d,
      open: i32(16) / d,
      close,
      change: close ? ((lastPrice - close) * 100) / close : 0,
    };
    if (len === 32) t.exchangeTime = i32(28) * 1000;
    return t;
  }

  if (len === 44 || len === 184) {
    const lastPrice = i32(4) / d;
    const close = i32(40) / d;
    const t: KiteTick = {
      token,
      mode: len === 44 ? "quote" : "full",
      tradable,
      lastPrice,
      lastQty: i32(8),
      avgPrice: i32(12) / d,
      volume: i32(16),
      buyQty: i32(20),
      sellQty: i32(24),
      open: i32(28) / d,
      high: i32(32) / d,
      low: i32(36) / d,
      close,
      change: close ? ((lastPrice - close) * 100) / close : 0,
    };
    if (len === 184) {
      t.lastTradeTime = i32(44) * 1000;
      t.oi = i32(48);
      t.exchangeTime = i32(60) * 1000;
      const buy: { qty: number; price: number; orders: number }[] = [];
      const sell: { qty: number; price: number; orders: number }[] = [];
      for (let k = 0; k < 10; k++) {
        const o = 64 + k * 12;
        const row = { qty: i32(o), price: i32(o + 4) / d, orders: v.getInt16(o + 8) };
        (k < 5 ? buy : sell).push(row);
      }
      t.depth = { buy, sell };
    }
    return t;
  }
  return null;
}

export function subscribeFrame(tokens: number[], mode: TickMode = "quote"): string[] {
  return [JSON.stringify({ a: "subscribe", v: tokens }), JSON.stringify({ a: "mode", v: [mode, tokens] })];
}
