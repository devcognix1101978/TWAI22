import { describe, expect, it } from "vitest";
import { aggregateCandles, planIndiaRequest } from "@/lib/data/india-history";
import { barsPerYear, CRYPTO_INTERVALS, INDIA_INTERVALS, INTERVALS } from "@/lib/market/types";
import type { Candle } from "@/lib/market/types";

const ist = (iso: string) => Math.floor(new Date(`${iso}+05:30`).getTime() / 1000);
const bar = (iso: string, o: number, h: number, l: number, c: number, v = 10): Candle => ({ time: ist(iso), open: o, high: h, low: l, close: c, volume: v });

describe("india timeframes", () => {
  it("covers every app timeframe for India and all but 10m for crypto", () => {
    expect(INDIA_INTERVALS).toHaveLength(INTERVALS.length);
    expect(CRYPTO_INTERVALS).not.toContain("10m");
    expect(CRYPTO_INTERVALS).toHaveLength(INTERVALS.length - 1);
  });

  it("builds 2H bars from 1H bars within a session, never across days", () => {
    const hours = ["09:15", "10:15", "11:15", "12:15", "13:15", "14:15", "15:15"];
    const day1 = hours.map((h, i) => bar(`2026-12-10T${h}:00`, 100 + i, 101 + i, 99 + i, 100.5 + i));
    const day2 = hours.slice(0, 2).map((h, i) => bar(`2026-12-11T${h}:00`, 200 + i, 205, 195, 201 + i));
    const out = aggregateCandles([...day1, ...day2], "hours2");
    expect(out).toHaveLength(5); // 4 on day 1 (2+2+2+1), 1 on day 2
    expect(out[0]).toMatchObject({ open: 100, high: 102, low: 99, close: 101.5, volume: 20 });
    expect(out[3]).toMatchObject({ open: 106, close: 106.5, volume: 10 });
    expect(out[4]).toMatchObject({ open: 200, close: 202, volume: 20 });
  });

  it("builds weekly bars Monday-first and monthly bars by IST month", () => {
    const days = ["2026-11-27", "2026-11-30", "2026-12-01", "2026-12-04", "2026-12-07"].map((d, i) => bar(`${d}T00:00:00`, 10 + i, 12 + i, 9 + i, 11 + i));
    const w = aggregateCandles(days, "week");
    expect(w.map((c) => c.open)).toEqual([10, 11, 14]);
    const m = aggregateCandles(days, "month");
    expect(m.map((c) => [c.open, c.close])).toEqual([[10, 12], [12, 15]]);
  });

  it("plans requests within broker limits", () => {
    expect(planIndiaRequest("1m", 20000)).toMatchObject({ brokerInterval: "minute", days: 30, capped: true });
    expect(planIndiaRequest("4h", 100).brokerInterval).toBe("60minute");
    expect(planIndiaRequest("1w", 100)).toMatchObject({ brokerInterval: "day" });
    expect(planIndiaRequest("1d", 200).days).toBeLessThan(400);
    expect(() => planIndiaRequest("1M", 10)).not.toThrow();
  });

  it("annualises weekly and monthly bars", () => {
    expect(barsPerYear("1w", "nse")).toBe(52);
    expect(barsPerYear("1M", "crypto")).toBe(12);
    expect(barsPerYear("1d", "nse")).toBe(248);
  });
});
