import { describe, expect, it } from "vitest";
import {
  cancelOrder, createPaperState, matchOnPrice, setKillSwitch, submitOrder, valuePortfolio, STALE_PRICE_MS,
} from "@/lib/paper/engine";

const NOW = 1_800_000_000_000;
const live = (price: number, ts = NOW) => ({ price, ts });
const fresh = () => ({ ...createPaperState(100_000), feeBps: 10, slippageBps: 0 });

describe("paper order matching", () => {
  it("fills a market buy at the live price and charges fees", () => {
    const s = submitOrder(fresh(), { id: "1", symbol: "BTCUSDT", side: "buy", type: "market", qty: 0.1 }, live(50_000), NOW);
    expect(s.orders[0]!.status).toBe("filled");
    expect(s.orders[0]!.fillPrice).toBe(50_000);
    expect(s.positions.BTCUSDT!.qty).toBeCloseTo(0.1);
    expect(s.cash).toBeCloseTo(100_000 - 5_000 - 5);
  });

  it("applies adverse slippage", () => {
    const st = { ...fresh(), slippageBps: 10 };
    const s = submitOrder(st, { id: "1", symbol: "X", side: "buy", type: "market", qty: 1 }, live(100), NOW);
    expect(s.orders[0]!.fillPrice).toBeCloseTo(100.1);
  });

  it("rejects market orders without a price or with a stale price", () => {
    const a = submitOrder(fresh(), { id: "1", symbol: "X", side: "buy", type: "market", qty: 1 }, null, NOW);
    expect(a.orders[0]!.status).toBe("rejected");
    const b = submitOrder(fresh(), { id: "2", symbol: "X", side: "buy", type: "market", qty: 1 }, live(100, NOW - STALE_PRICE_MS - 1), NOW);
    expect(b.orders[0]!.status).toBe("rejected");
    expect(b.orders[0]!.reason).toMatch(/stale/i);
  });

  it("rests a limit buy and fills at the limit when price trades through", () => {
    let s = submitOrder(fresh(), { id: "L", symbol: "ETH", side: "buy", type: "limit", qty: 2, limitPrice: 1900 }, live(2000), NOW);
    expect(s.orders[0]!.status).toBe("open");
    s = matchOnPrice(s, "ETH", 1950, NOW + 1);
    expect(s.orders[0]!.status).toBe("open");
    s = matchOnPrice(s, "ETH", 1899.5, NOW + 2);
    expect(s.orders[0]!.status).toBe("filled");
    expect(s.orders[0]!.fillPrice).toBe(1900);
  });

  it("triggers a stop sell when price falls to the stop", () => {
    let s = submitOrder(fresh(), { id: "B", symbol: "SOL", side: "buy", type: "market", qty: 10 }, live(100), NOW);
    s = submitOrder(s, { id: "S", symbol: "SOL", side: "sell", type: "stop", qty: 10, stopPrice: 95 }, live(100), NOW);
    expect(s.orders.find((o) => o.id === "S")!.status).toBe("open");
    s = matchOnPrice(s, "SOL", 94, NOW + 5);
    const filled = s.orders.find((o) => o.id === "S")!;
    expect(filled.status).toBe("filled");
    expect(filled.fillPrice).toBe(94);
    expect(s.positions.SOL!.qty).toBe(0);
    expect(s.positions.SOL!.realizedPnl).toBeLessThan(0);
  });

  it("prevents selling more than held (spot, no shorting) and over-spending cash", () => {
    const a = submitOrder(fresh(), { id: "1", symbol: "X", side: "sell", type: "market", qty: 1 }, live(10), NOW);
    expect(a.orders[0]!.reason).toMatch(/no shorting/);
    const b = submitOrder({ ...fresh(), cash: 100 }, { id: "2", symbol: "X", side: "buy", type: "market", qty: 2 }, live(60), NOW);
    expect(b.orders[0]!.reason).toMatch(/Insufficient/);
  });

  it("enforces max order notional", () => {
    const s = submitOrder(fresh(), { id: "1", symbol: "X", side: "buy", type: "market", qty: 1 }, live(30_000), NOW);
    expect(s.orders[0]!.status).toBe("rejected");
    expect(s.orders[0]!.reason).toMatch(/exceeds limit/);
  });

  it("kill switch cancels resting orders and blocks new ones", () => {
    let s = submitOrder(fresh(), { id: "L", symbol: "X", side: "buy", type: "limit", qty: 1, limitPrice: 10 }, live(20), NOW);
    s = setKillSwitch(s, true, NOW);
    expect(s.orders[0]!.status).toBe("cancelled");
    s = submitOrder(s, { id: "M", symbol: "X", side: "buy", type: "market", qty: 1 }, live(20), NOW);
    expect(s.orders[0]!.reason).toMatch(/Kill switch/);
  });

  it("cancels a single order", () => {
    let s = submitOrder(fresh(), { id: "L", symbol: "X", side: "buy", type: "limit", qty: 1, limitPrice: 10 }, live(20), NOW);
    s = cancelOrder(s, "L", NOW);
    expect(s.orders[0]!.status).toBe("cancelled");
  });

  it("values the book at live marks and flags unpriced positions", () => {
    const s = submitOrder(fresh(), { id: "1", symbol: "X", side: "buy", type: "market", qty: 10, }, live(100), NOW);
    const v = valuePortfolio(s, { X: live(110, NOW) }, NOW);
    expect(v.unrealizedPnl).toBeCloseTo(100);
    expect(v.equity).toBeCloseTo(s.cash + 1100);
    const stale = valuePortfolio(s, {}, NOW);
    expect(stale.unpriced).toEqual(["X"]);
  });
});
