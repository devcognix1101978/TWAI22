/**
 * Deterministic market-session status from official exchange timings.
 *  - NSE / BSE equity (IST): pre-open 09:00–09:15, normal 09:15–15:30, post-close 15:40–16:00.
 *  - MCX (IST): morning 09:00–17:00, evening 17:00–23:30, extended to 23:55 while the US is on
 *    daylight time (internationally linked commodities; agri contracts close earlier at 21:00).
 *  - Spot FX (global OTC): Sunday 17:00 to Friday 17:00 America/New_York.
 *  - Crypto: continuous (24/7).
 */
import { zonedParts } from "@/lib/format";
import { equityHoliday, isVerifiedYear, mcxHoliday } from "./holidays";

export type SessionExchange = "NSE" | "BSE" | "MCX" | "FX" | "CRYPTO";
export type SessionState = "open" | "pre-open" | "post-close" | "closed" | "holiday" | "weekend";

export interface SessionStatus {
  exchange: SessionExchange;
  state: SessionState;
  label: string;
  detail: string;
  /** Instant (ms) when the state next changes, if within 10 days. */
  nextChange: number | null;
  nextState: SessionState | null;
  /** False when the holiday calendar for the date's year is not published/loaded. */
  calendarVerified: boolean;
}

const IST_OFFSET_MIN = 330;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function istParts(ts: number) {
  const d = new Date(ts + IST_OFFSET_MIN * 60_000);
  return {
    iso: d.toISOString().slice(0, 10),
    year: d.getUTCFullYear(),
    dow: d.getUTCDay(),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

const hm = (h: number, m: number) => h * 60 + m;

/** Is the US on daylight time at this instant? */
const dstCache = new Map<number, boolean>();
export function isUsDst(ts: number): boolean {
  const bucket = Math.floor(ts / 3600_000);
  const hit = dstCache.get(bucket);
  if (hit !== undefined) return hit;
  const v = computeUsDst(ts);
  if (dstCache.size > 2000) dstCache.clear();
  dstCache.set(bucket, v);
  return v;
}

function computeUsDst(ts: number): boolean {
  const ny = zonedParts(ts, "America/New_York");
  const utc = new Date(ts);
  const nyAsUtc = Date.UTC(ny.year, ny.month - 1, ny.day, ny.hour, ny.minute);
  const offsetMin = Math.round((nyAsUtc - utc.getTime()) / 60_000);
  return offsetMin === -240;
}

interface Raw {
  state: SessionState;
  detail: string;
  verified: boolean;
}

function equityRaw(ts: number, exchange: "NSE" | "BSE"): Raw {
  const p = istParts(ts);
  const verified = isVerifiedYear(exchange === "NSE" ? "nse" : "bse", p.year);
  if (p.dow === 0 || p.dow === 6) return { state: "weekend", detail: `${DAY_NAMES[p.dow]} — no trading`, verified };
  const hol = equityHoliday(p.iso);
  if (hol) return { state: "holiday", detail: hol.name, verified };
  const m = p.minutes;
  if (m >= hm(9, 0) && m < hm(9, 15)) return { state: "pre-open", detail: "Pre-open call auction 09:00–09:15", verified };
  if (m >= hm(9, 15) && m < hm(15, 30)) return { state: "open", detail: "Normal market 09:15–15:30", verified };
  if (m >= hm(15, 40) && m < hm(16, 0)) return { state: "post-close", detail: "Post-close session 15:40–16:00", verified };
  return { state: "closed", detail: "Normal market 09:15–15:30 IST", verified };
}

function mcxRaw(ts: number): Raw {
  const p = istParts(ts);
  const verified = isVerifiedYear("mcx", p.year);
  if (p.dow === 0 || p.dow === 6) return { state: "weekend", detail: `${DAY_NAMES[p.dow]} — no trading`, verified };
  const hol = mcxHoliday(p.iso);
  const eveningEnd = isUsDst(ts) ? hm(23, 55) : hm(23, 30);
  const m = p.minutes;
  const morning = m >= hm(9, 0) && m < hm(17, 0);
  const evening = m >= hm(17, 0) && m < eveningEnd;
  const endLabel = eveningEnd === hm(23, 55) ? "23:55" : "23:30";
  if (hol) {
    if (morning && hol.morning === "open") return { state: "open", detail: `Morning session (${hol.name}: evening closed)`, verified };
    if (evening && hol.evening === "open") return { state: "open", detail: `Evening session 17:00–${endLabel} (${hol.name})`, verified };
    return { state: "holiday", detail: `${hol.name} — morning ${hol.morning}, evening ${hol.evening}`, verified };
  }
  if (morning) return { state: "open", detail: "Morning session 09:00–17:00", verified };
  if (evening) return { state: "open", detail: `Evening session 17:00–${endLabel}`, verified };
  return { state: "closed", detail: `Sessions 09:00–17:00 & 17:00–${endLabel} IST`, verified };
}

function fxRaw(ts: number): Raw {
  const ny = zonedParts(ts, "America/New_York");
  const dow = DAY_NAMES.indexOf(ny.weekday);
  const m = ny.hour * 60 + ny.minute;
  const closed = dow === 6 || (dow === 5 && m >= hm(17, 0)) || (dow === 0 && m < hm(17, 0));
  return closed
    ? { state: "weekend", detail: "Global spot FX closed (Fri 17:00 – Sun 17:00 New York)", verified: true }
    : { state: "open", detail: "Global spot FX open (OTC, 24×5)", verified: true };
}

function rawFor(ex: SessionExchange, ts: number): Raw {
  switch (ex) {
    case "NSE":
    case "BSE":
      return equityRaw(ts, ex);
    case "MCX":
      return mcxRaw(ts);
    case "FX":
      return fxRaw(ts);
    case "CRYPTO":
      return { state: "open", detail: "Continuous trading 24/7", verified: true };
  }
}

const LABEL: Record<SessionState, string> = {
  open: "Open",
  "pre-open": "Pre-open",
  "post-close": "Post-close",
  closed: "Closed",
  holiday: "Holiday",
  weekend: "Closed",
};

export function sessionStatus(ex: SessionExchange, now: number): SessionStatus {
  const cur = rawFor(ex, now);
  let nextChange: number | null = null;
  let nextState: SessionState | null = null;
  if (ex !== "CRYPTO") {
    const step = ex === "FX" ? 3600_000 : 60_000;
    let t = Math.floor(now / step) * step + step;
    const limit = now + 10 * 86400_000;
    // FX boundaries fall on the hour; IST exchange boundaries on whole minutes.
    // Weekend / holiday / closed are one "not trading" class, so the countdown points at the next real open.
    const cls = (st: SessionState) => (isTradingState(st) ? st : "closed");
    while (t <= limit) {
      const r = rawFor(ex, t);
      if (cls(r.state) !== cls(cur.state)) {
        nextChange = t;
        nextState = r.state;
        break;
      }
      t += step;
    }
  }
  return {
    exchange: ex,
    state: cur.state,
    label: LABEL[cur.state],
    detail: cur.detail,
    nextChange,
    nextState,
    calendarVerified: cur.verified,
  };
}

export function isTradingState(s: SessionState): boolean {
  return s === "open" || s === "pre-open" || s === "post-close";
}
