import { describe, expect, it } from "vitest";
import type { BrokerQuote } from "@/lib/brokers/types";
import type { PaperContract } from "@/lib/paper/contracts";
import { applyAction, emptyBook, placeOrder, tickBook, watchKeys, type TickDeps } from "@/lib/paper/indiaBook";
import { makeOwnerToken, ownerLockEnabled, verifyOwnerToken } from "@/lib/owner-token";

const ist = (iso: string) => new Date(`${iso}+05:30`).getTime();
const NIFTY: PaperContract = { key: "NFO:NIFTY29DEC26FUT", kind: "future", exchange: "NFO", tradingsymbol: "NIFTY29DEC26FUT", token: 58875, underlying: "NIFTY", expiry: "2026-12-29", brokerLot: 65, pointValue: 65, lot: "65 units" };

function quote(key: string, price: number, at: number): BrokerQuote {
  const d = new Date(at + 330 * 60_000);
  const t = `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)}`;
  return { instrument: key, token: 1, lastPrice: price, lastTradeTime: t } as unknown as BrokerQuote;
}

function deps(price: number, at: number, margin = 200_000): TickDeps & { marginCalls: number } {
  const d = {
    marginCalls: 0,
    quotes: async (keys: string[]) => Object.fromEntries(keys.map((k) => [k, quote(k, price, at)])),
    history: async () => [],
    resolve: async () => NIFTY,
    marginPerLot: async () => {
      d.marginCalls++;
      return margin;
    },
  };
  return d;
}

describe("India paper book", () => {
  it("buys a future with the broker's margin and books the contract", async () => {
    const now = ist("2026-12-14T10:00:00");
    const { book, orderId } = await placeOrder(emptyBook(), deps(26_000, now), { contract: NIFTY, side: "buy", type: "market", qty: 1 }, now);
    const o = book.state.orders.find((x) => x.id === orderId)!;
    expect(o.status).toBe("filled");
    expect(book.state.positions[NIFTY.key]!.margin).toBe(200_000);
    expect(book.contracts[NIFTY.key]).toEqual(NIFTY);
    expect(watchKeys(book)).toContain(NIFTY.key);
  });

  it("rejects a futures buy when the margin doesn't fit the contract value", async () => {
    const now = ist("2026-12-14T10:00:00");
    const { book, orderId } = await placeOrder(emptyBook(), deps(26_000, now, 900), { contract: NIFTY, side: "buy", type: "market", qty: 1 }, now);
    const o = book.state.orders.find((x) => x.id === orderId)!;
    expect(o.status).toBe("rejected");
    expect(o.reason).toMatch(/doesn't fit/);
  });

  it("squares off futures 15 minutes before the close on expiry day", async () => {
    const t0 = ist("2026-12-29T10:00:00");
    let { book } = await placeOrder(emptyBook(), deps(26_000, t0), { contract: NIFTY, side: "buy", type: "market", qty: 1 }, t0);
    const early = ist("2026-12-29T15:00:00");
    book = await tickBook(book, deps(26_050, early), early, { by: "server" });
    expect(book.state.positions[NIFTY.key]!.qty).toBe(1);
    const late = ist("2026-12-29T15:16:00");
    book = await tickBook(book, deps(26_100, late), late, { by: "server" });
    expect(book.state.positions[NIFTY.key]!.qty).toBe(0);
    expect(book.tickBy).toBe("server");
  });

  it("starts and stops runs as actions", async () => {
    const now = ist("2026-12-14T10:00:00");
    const strategy = { id: "s1", name: "x", symbol: "NIFTY 50", venue: "nse", interval: "15m", entry: [], exit: [], stopLossPct: null, takeProfitPct: null, positionSizePct: 10, feeBps: 3, slippageBps: 2, createdAt: 0, updatedAt: 0 } as never;
    let { book } = await applyAction(emptyBook(), deps(1, now), { type: "startRun", strategy }, now);
    expect(book.runs[0]).toMatchObject({ key: "NSE:NIFTY 50", status: "running", tradeKey: null });
    ({ book } = await applyAction(book, deps(1, now), { type: "stopRun", id: book.runs[0]!.id }, now));
    expect(book.runs[0]!.status).toBe("stopped");
  });
});

describe("owner token", () => {
  it("verifies its own tokens and rejects tampering or expiry", async () => {
    const t = await makeOwnerToken("s3cret", 1_000);
    expect(await verifyOwnerToken("s3cret", t, 2_000)).toBe(true);
    expect(await verifyOwnerToken("other", t, 2_000)).toBe(false);
    expect(await verifyOwnerToken("s3cret", t.replace(/.$/, (c) => (c === "a" ? "b" : "a")), 2_000)).toBe(false);
    expect(await verifyOwnerToken("s3cret", t, 1_000 + 31 * 86400_000)).toBe(false);
  });

  it("locks only when storage (or an env password) and a session secret exist", () => {
    expect(ownerLockEnabled({})).toBe(false);
    expect(ownerLockEnabled({ KV_REST_API_URL: "x" })).toBe(false);
    expect(ownerLockEnabled({ KV_REST_API_URL: "x", SESSION_SECRET: "y" })).toBe(true);
  });
});
