/**
 * Broker adapter contract. Every Indian-market screen (NSE, BSE, MCX) goes
 * through an adapter; with none configured those screens render a
 * "not configured" state instead of any placeholder prices.
 */
import type { Candle } from "@/lib/market/types";

export type Exchange = "NSE" | "BSE" | "MCX" | "NFO" | "BFO" | "CDS";

export interface BrokerSession {
  accessToken: string;
  userId: string;
  userName: string;
  /** ms epoch; Kite tokens expire ~06:00 IST next day. */
  expiresAt: number;
}

export interface BrokerQuote {
  instrument: string; // "NSE:INFY"
  token: number;
  lastPrice: number;
  open: number;
  high: number;
  low: number;
  close: number; // previous close
  change: number;
  volume: number | null;
  lastTradeTime: string | null;
  timestamp: string | null;
  depth: { buy: DepthRow[]; sell: DepthRow[] } | null;
  oi: number | null;
}

export interface DepthRow {
  price: number;
  quantity: number;
  orders: number;
}

export interface Instrument {
  token: number;
  exchangeToken: number;
  tradingsymbol: string;
  name: string;
  expiry: string | null;
  strike: number;
  tickSize: number;
  lotSize: number;
  instrumentType: string;
  segment: string;
  exchange: string;
}

export interface OrderRequest {
  exchange: Exchange;
  tradingsymbol: string;
  transactionType: "BUY" | "SELL";
  orderType: "MARKET" | "LIMIT" | "SL" | "SL-M";
  quantity: number;
  product: "CNC" | "MIS" | "NRML";
  price?: number;
  triggerPrice?: number;
  validity?: "DAY" | "IOC";
  tag?: string;
}

export interface BrokerOrder {
  orderId: string;
  status: string;
  tradingsymbol: string;
  exchange: string;
  transactionType: string;
  orderType: string;
  quantity: number;
  filledQuantity: number;
  price: number;
  averagePrice: number;
  orderTimestamp: string | null;
  statusMessage: string | null;
}

export interface Holding {
  tradingsymbol: string;
  exchange: string;
  quantity: number;
  averagePrice: number;
  lastPrice: number;
  pnl: number;
}

export interface BrokerAdapter {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  loginUrl(): string;
  createSession(requestToken: string): Promise<BrokerSession>;
  quotes(session: BrokerSession, instruments: string[]): Promise<Record<string, BrokerQuote>>;
  instruments(session: BrokerSession, exchange: Exchange): Promise<Instrument[]>;
  historical(session: BrokerSession, token: number, interval: string, from: Date, to: Date): Promise<Candle[]>;
  placeOrder(session: BrokerSession, order: OrderRequest): Promise<{ orderId: string }>;
  orders(session: BrokerSession): Promise<BrokerOrder[]>;
  holdings(session: BrokerSession): Promise<Holding[]>;
  logout(session: BrokerSession): Promise<void>;
}

export class BrokerError extends Error {
  constructor(message: string, readonly status = 502, readonly code: string = "broker_error") {
    super(message);
  }
}
