/**
 * Angel One SmartAPI instrument master helpers (pure, unit-tested).
 * Source: https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json
 * Prices and tick sizes in the master are in paise.
 */
import type { Instrument } from "./types";

export interface AngelScrip {
  token: string;
  symbol: string;
  name: string;
  expiry: string; // "04JUN2027" or ""
  strike: string;
  lotsize: string;
  instrumenttype: string;
  exch_seg: string;
  tick_size: string;
}

const MONTHS: Record<string, string> = {
  JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06",
  JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12",
};

/** "04JUN2027" → "2027-06-04"; "" → null. */
export function parseAngelExpiry(s: string): string | null {
  const m = /^(\d{2})([A-Z]{3})(\d{4})$/.exec(s.trim().toUpperCase());
  if (!m || !MONTHS[m[2]!]) return null;
  return `${m[3]}-${MONTHS[m[2]!]}-${m[1]}`;
}

export function toInstrument(r: AngelScrip): Instrument {
  return {
    token: Number(r.token),
    exchangeToken: Number(r.token),
    tradingsymbol: r.symbol,
    name: r.name,
    expiry: parseAngelExpiry(r.expiry),
    strike: Math.max(0, Number(r.strike) / 100 || 0),
    tickSize: Number(r.tick_size) / 100 || 0.05,
    lotSize: Number(r.lotsize) || 1,
    instrumentType: r.instrumenttype === "FUTCOM" || r.instrumenttype === "FUTIDX" ? "FUT" : r.instrumenttype === "AMXIDX" ? "INDEX" : r.instrumenttype || "EQ",
    segment: r.exch_seg,
    exchange: r.exch_seg,
  };
}

/** Index futures TradingWave paper-trades (NIFTY, BANKNIFTY on NFO; SENSEX on BFO). */
export const INDEX_FUTURE_UNDERLYINGS = new Set(["NIFTY", "BANKNIFTY", "SENSEX"]);

/** Only the rows TradingWave needs: NSE/BSE cash + indices, MCX futures, NFO/BFO index futures. */
export function keepScrip(r: AngelScrip): boolean {
  if (r.exch_seg === "NSE" || r.exch_seg === "BSE") return true;
  if (r.exch_seg === "MCX") return r.instrumenttype === "FUTCOM" || r.instrumenttype === "FUTIDX";
  if (r.exch_seg === "NFO" || r.exch_seg === "BFO") return r.instrumenttype === "FUTIDX" && INDEX_FUTURE_UNDERLYINGS.has(r.name.trim().toUpperCase());
  return false;
}

export interface ScripIndex {
  /** "NSE:RELIANCE" style keys (Kite-compatible names) → scrip */
  bySymbol: Map<string, AngelScrip>;
  /** "MCX:GOLD", "NFO:NIFTY", "BFO:SENSEX" → futures contracts */
  futures: Map<string, AngelScrip[]>;
}

const norm = (s: string) => s.trim().toUpperCase();

export function buildIndex(rows: AngelScrip[]): ScripIndex {
  const bySymbol = new Map<string, AngelScrip>();
  const futures = new Map<string, AngelScrip[]>();
  for (const r of rows) {
    if (!keepScrip(r)) continue;
    const ex = r.exch_seg;
    const sym = norm(r.symbol);
    if (ex === "NSE") {
      // Equities are "RELIANCE-EQ"; Kite-style name is "RELIANCE". Indices keep their name ("NIFTY 50").
      if (sym.endsWith("-EQ")) bySymbol.set(`NSE:${sym.slice(0, -3)}`, r);
      if (!bySymbol.has(`NSE:${sym}`)) bySymbol.set(`NSE:${sym}`, r);
    } else if (ex === "BSE") {
      if (!bySymbol.has(`BSE:${sym}`) || r.instrumenttype === "AMXIDX") bySymbol.set(`BSE:${sym}`, r);
    } else if (ex === "MCX" || ex === "NFO" || ex === "BFO") {
      bySymbol.set(`${ex}:${sym}`, r);
      const u = norm(r.name);
      const fk = `${ex}:${u}`;
      const fl = futures.get(fk) ?? [];
      fl.push(r);
      futures.set(fk, fl);
    }
  }
  return { bySymbol, futures };
}

/** Nearest non-expired futures contract for an underlying on MCX (default), NFO or BFO. */
export function frontMonth(index: ScripIndex, underlying: string, today: string, exchange: "MCX" | "NFO" | "BFO" = "MCX"): AngelScrip | null {
  const list = (index.futures.get(`${exchange}:${norm(underlying)}`) ?? [])
    .map((r) => ({ r, exp: parseAngelExpiry(r.expiry) }))
    .filter((x): x is { r: AngelScrip; exp: string } => Boolean(x.exp) && x.exp! >= today)
    .sort((a, b) => (a.exp < b.exp ? -1 : a.exp > b.exp ? 1 : 0));
  return list[0]?.r ?? null;
}

/** "21-Jun-2023 10:46:10" (IST) → ISO string, or null. */
export function parseAngelTime(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const mm = MONTHS[m[2]!.toUpperCase()];
  if (!mm) return null;
  return new Date(`${m[3]}-${mm}-${m[1]}T${m[4]}:${m[5]}:${m[6]}+05:30`).toISOString();
}

/** Kite-style interval → SmartAPI interval constant. */
export const ANGEL_INTERVALS: Record<string, string> = {
  minute: "ONE_MINUTE",
  "3minute": "THREE_MINUTE",
  "5minute": "FIVE_MINUTE",
  "10minute": "TEN_MINUTE",
  "15minute": "FIFTEEN_MINUTE",
  "30minute": "THIRTY_MINUTE",
  "60minute": "ONE_HOUR",
  day: "ONE_DAY",
};

/** Max days SmartAPI returns in one getCandleData request, per interval. */
export const ANGEL_MAX_DAYS: Record<string, number> = {
  ONE_MINUTE: 30,
  THREE_MINUTE: 60,
  FIVE_MINUTE: 100,
  TEN_MINUTE: 100,
  FIFTEEN_MINUTE: 200,
  THIRTY_MINUTE: 200,
  ONE_HOUR: 400,
  ONE_DAY: 2000,
};

/** Format a Date as SmartAPI's "yyyy-MM-dd HH:mm" in IST. */
export function angelDate(d: Date): string {
  const ist = new Date(d.getTime() + 330 * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${ist.getUTCFullYear()}-${p(ist.getUTCMonth() + 1)}-${p(ist.getUTCDate())} ${p(ist.getUTCHours())}:${p(ist.getUTCMinutes())}`;
}

/** SmartAPI sessions end at midnight IST. */
export function angelTokenExpiry(now = Date.now()): number {
  const ist = new Date(now + 330 * 60_000);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1, 0, 0, 0) - 330 * 60_000;
}
