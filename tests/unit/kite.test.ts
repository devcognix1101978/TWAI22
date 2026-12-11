import { describe, expect, it } from "vitest";
import { parseKiteBinary, subscribeFrame } from "@/lib/brokers/kite-ticker";
import { kiteChecksum, kiteTokenExpiry, parseInstrumentsCsv } from "@/lib/brokers/kite";

function packet(len: number, fill: (v: DataView) => void): Uint8Array {
  const buf = new ArrayBuffer(len);
  fill(new DataView(buf));
  return new Uint8Array(buf);
}

function message(packets: Uint8Array[]): ArrayBuffer {
  const total = 2 + packets.reduce((a, p) => a + 2 + p.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setInt16(0, packets.length);
  let off = 2;
  for (const p of packets) {
    v.setInt16(off, p.length);
    out.set(p, off + 2);
    off += 2 + p.length;
  }
  return out.buffer;
}

describe("Kite ticker binary parser", () => {
  it("parses LTP and quote packets (prices in paise)", () => {
    const NSE_TOKEN = (408065 << 8) | 1; // segment 1 = NSE
    const ltp = packet(8, (v) => {
      v.setUint32(0, NSE_TOKEN);
      v.setInt32(4, 153455); // ₹1534.55
    });
    const quote = packet(44, (v) => {
      v.setUint32(0, NSE_TOKEN);
      v.setInt32(4, 153455);
      v.setInt32(8, 10);
      v.setInt32(12, 153000);
      v.setInt32(16, 1_234_567);
      v.setInt32(28, 152000);
      v.setInt32(32, 154000);
      v.setInt32(36, 151000);
      v.setInt32(40, 150000);
    });
    const ticks = parseKiteBinary(message([ltp, quote]));
    expect(ticks).toHaveLength(2);
    expect(ticks[0]).toMatchObject({ mode: "ltp", lastPrice: 1534.55, tradable: true });
    expect(ticks[1]).toMatchObject({ mode: "quote", volume: 1_234_567, open: 1520, close: 1500 });
    expect(ticks[1]!.change).toBeCloseTo(2.303, 2);
  });

  it("parses index packets as non-tradable", () => {
    const IDX = (256265 << 8) | 9;
    const p = packet(32, (v) => {
      v.setUint32(0, IDX);
      v.setInt32(4, 2412345);
      v.setInt32(20, 2400000);
      v.setInt32(28, 1_797_000_000);
    });
    const [t] = parseKiteBinary(message([p]));
    expect(t).toMatchObject({ tradable: false, lastPrice: 24123.45, close: 24000, exchangeTime: 1_797_000_000_000 });
  });

  it("ignores heartbeats and builds subscribe frames", () => {
    expect(parseKiteBinary(new ArrayBuffer(1))).toEqual([]);
    expect(subscribeFrame([1, 2], "full")[1]).toBe('{"a":"mode","v":["full",[1,2]]}');
  });
});

describe("Kite REST helpers", () => {
  it("checksum = sha256(api_key + request_token + api_secret)", () => {
    expect(kiteChecksum("a", "b", "c")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("token expiry is the next 06:00 IST", () => {
    const at = Date.UTC(2026, 11, 12, 10, 0); // 15:30 IST
    expect(kiteTokenExpiry(at)).toBe(Date.UTC(2026, 11, 13, 0, 30));
    const early = Date.UTC(2026, 11, 11, 23, 0); // 04:30 IST
    expect(kiteTokenExpiry(early)).toBe(Date.UTC(2026, 11, 12, 0, 30));
  });
  it("parses the instruments CSV dump", () => {
    const csv =
      "instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange\n" +
      '123,456,GOLD27FEBFUT,"GOLD",0,2027-02-05,0,1,1,FUT,MCX-FUT,MCX\n';
    const [i] = parseInstrumentsCsv(csv);
    expect(i).toMatchObject({ token: 123, tradingsymbol: "GOLD27FEBFUT", name: "GOLD", expiry: "2027-02-05", instrumentType: "FUT", exchange: "MCX" });
  });
});
