/**
 * Frankfurter — open API over European Central Bank euro foreign-exchange
 * reference rates. ONE fixing per TARGET business day (~16:00 CET). These are
 * reference rates for information, NOT tradable quotes.
 * https://frankfurter.dev
 */
export const FRANKFURTER_HOST = "https://api.frankfurter.dev/v1";

export const FX_PAIRS = [
  { base: "USD", quote: "INR" },
  { base: "EUR", quote: "INR" },
  { base: "GBP", quote: "INR" },
  { base: "JPY", quote: "INR" },
  { base: "EUR", quote: "USD" },
  { base: "GBP", quote: "USD" },
  { base: "USD", quote: "JPY" },
  { base: "USD", quote: "CHF" },
  { base: "AUD", quote: "USD" },
  { base: "USD", quote: "CAD" },
  { base: "USD", quote: "SGD" },
  { base: "USD", quote: "CNY" },
] as const;

export interface FxRate {
  pair: string; // "USDINR"
  base: string;
  quote: string;
  rate: number;
  prevRate: number | null;
  date: string; // ECB fixing date YYYY-MM-DD
  prevDate: string | null;
}

interface SeriesResponse {
  base: string;
  start_date: string;
  end_date: string;
  rates: Record<string, Record<string, number>>;
}

/** Last two fixings for every configured pair, computed via EUR cross rates. */
export async function fetchFxBoard(signal?: AbortSignal): Promise<{ rates: FxRate[]; rtt: number; asOf: string }> {
  const t0 = performance.now();
  const start = new Date(Date.now() - 12 * 86400_000).toISOString().slice(0, 10);
  const ccys = Array.from(new Set(FX_PAIRS.flatMap((p) => [p.base, p.quote]))).filter((c) => c !== "EUR");
  const res = await fetch(`${FRANKFURTER_HOST}/${start}..?base=EUR&symbols=${ccys.join(",")}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`Frankfurter HTTP ${res.status}`);
  const body = (await res.json()) as SeriesResponse;
  const rtt = performance.now() - t0;
  const dates = Object.keys(body.rates).sort();
  const last = dates[dates.length - 1];
  const prev = dates.length > 1 ? dates[dates.length - 2]! : null;
  if (!last) throw new Error("No ECB fixings returned");
  const cross = (d: string, b: string, q: string): number | null => {
    const r = body.rates[d];
    if (!r) return null;
    const eb = b === "EUR" ? 1 : r[b];
    const eq = q === "EUR" ? 1 : r[q];
    if (!eb || !eq) return null;
    return eq / eb;
  };
  const rates: FxRate[] = [];
  for (const p of FX_PAIRS) {
    const rate = cross(last, p.base, p.quote);
    if (rate === null) continue;
    rates.push({
      pair: p.base + p.quote,
      base: p.base,
      quote: p.quote,
      rate,
      prevRate: prev ? cross(prev, p.base, p.quote) : null,
      date: last,
      prevDate: prev,
    });
  }
  return { rates, rtt, asOf: last };
}

/** Daily fixing history for one pair (ECB publishes business days only). */
export async function fetchFxSeries(base: string, quote: string, days = 365, signal?: AbortSignal) {
  const start = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
  const res = await fetch(`${FRANKFURTER_HOST}/${start}..?base=${base}&symbols=${quote}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`Frankfurter HTTP ${res.status}`);
  const body = (await res.json()) as SeriesResponse;
  return Object.entries(body.rates)
    .map(([date, r]) => ({ date, value: r[quote] }))
    .filter((x): x is { date: string; value: number } => typeof x.value === "number")
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Pairs quoted to 4 decimals except JPY-type quotes (2) and INR crosses (4). */
export function fxDecimals(quote: string): number {
  return quote === "JPY" ? 3 : 4;
}
