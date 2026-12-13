/**
 * Indian exchange trading calendars (IST).
 * Sources:
 *  - NSE/BSE equity + equity derivatives 2026: NSE circular NSE/CMTR/71775 (12 Dec 2025) with addendum
 *    NSE/CMTR/72260 (15 Jan 2026 election holiday); BSE "Trading Holidays for 2026" (bseindia.com).
 *  - MCX 2026: circular MCX/TRD/636/2025 (15 Dec 2025) and MCX/TRD/017/2026 (15 Jan 2026 morning closure).
 * A year that is not listed here has no published list yet: callers fall back to quote freshness and say so.
 * Special sessions (Muhurat trading, budget-day Sundays) are not modelled.
 */

export type Segment = "equity" | "mcx";

interface McxHoliday {
  date: string;
  name: string;
  morning: "open" | "closed";
  evening: "open" | "closed";
}

const NSE_BSE: Record<number, { date: string; name: string }[]> = {
  2026: [
    { date: "2026-01-15", name: "Municipal Corporation Election - Maharashtra" },
    { date: "2026-01-26", name: "Republic Day" },
    { date: "2026-03-03", name: "Holi" },
    { date: "2026-03-26", name: "Shri Ram Navami" },
    { date: "2026-03-31", name: "Shri Mahavir Jayanti" },
    { date: "2026-04-03", name: "Good Friday" },
    { date: "2026-04-14", name: "Dr. Baba Saheb Ambedkar Jayanti" },
    { date: "2026-05-01", name: "Maharashtra Day" },
    { date: "2026-05-28", name: "Bakri Id" },
    { date: "2026-06-26", name: "Muharram" },
    { date: "2026-09-14", name: "Ganesh Chaturthi" },
    { date: "2026-10-02", name: "Mahatma Gandhi Jayanti" },
    { date: "2026-10-20", name: "Dussehra" },
    { date: "2026-11-10", name: "Diwali Balipratipada" },
    { date: "2026-11-24", name: "Prakash Gurpurb Sri Guru Nanak Dev" },
    { date: "2026-12-25", name: "Christmas" },
  ],
};

const MCX: Record<number, McxHoliday[]> = {
  2026: [
    { date: "2026-01-01", name: "New Year Day", morning: "open", evening: "closed" },
    { date: "2026-01-15", name: "Municipal Corporation Election - Maharashtra", morning: "closed", evening: "open" },
    { date: "2026-01-26", name: "Republic Day", morning: "closed", evening: "closed" },
    { date: "2026-03-03", name: "Holi", morning: "closed", evening: "open" },
    { date: "2026-03-26", name: "Shri Ram Navami", morning: "closed", evening: "open" },
    { date: "2026-03-31", name: "Shri Mahavir Jayanti", morning: "closed", evening: "open" },
    { date: "2026-04-03", name: "Good Friday", morning: "closed", evening: "closed" },
    { date: "2026-04-14", name: "Dr. Baba Saheb Ambedkar Jayanti", morning: "closed", evening: "open" },
    { date: "2026-05-01", name: "Maharashtra Day", morning: "closed", evening: "open" },
    { date: "2026-05-28", name: "Bakri Id", morning: "closed", evening: "open" },
    { date: "2026-06-26", name: "Moharram", morning: "closed", evening: "open" },
    { date: "2026-09-14", name: "Ganesh Chaturthi", morning: "closed", evening: "open" },
    { date: "2026-10-02", name: "Mahatma Gandhi Jayanti", morning: "closed", evening: "closed" },
    { date: "2026-10-20", name: "Dussehra", morning: "closed", evening: "open" },
    { date: "2026-11-10", name: "Diwali Balipratipada", morning: "closed", evening: "open" },
    { date: "2026-11-24", name: "Guru Nanak Jayanti", morning: "closed", evening: "open" },
    { date: "2026-12-25", name: "Christmas", morning: "closed", evening: "closed" },
  ],
};

const IST_MS = 330 * 60_000;

function istParts(now: number) {
  const d = new Date(now + IST_MS);
  return { date: d.toISOString().slice(0, 10), year: d.getUTCFullYear(), dow: d.getUTCDay(), mins: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** US daylight saving (2nd Sunday of March → 1st Sunday of November), which sets MCX's evening close. */
export function usDstOn(dateIso: string): boolean {
  const [y, m, d] = dateIso.split("-").map(Number) as [number, number, number];
  const nthSunday = (month: number, n: number) => {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + (n - 1) * 7;
  };
  const start = nthSunday(3, 2);
  const end = nthSunday(11, 1);
  const md = m * 100 + d;
  return md >= 300 + start && md < 1100 + end;
}

/** MCX non-agri evening close: 23:30 IST during US DST, 23:55 IST otherwise. */
export function mcxCloseMinutes(dateIso: string): number {
  return usDstOn(dateIso) ? 23 * 60 + 30 : 23 * 60 + 55;
}

export function calendarPublished(segment: Segment, year: number): boolean {
  return segment === "equity" ? year in NSE_BSE : year in MCX;
}

export function holidayOn(segment: Segment, dateIso: string): { name: string; morning: "open" | "closed"; evening: "open" | "closed" } | null {
  const y = Number(dateIso.slice(0, 4));
  if (segment === "equity") {
    const h = NSE_BSE[y]?.find((x) => x.date === dateIso);
    return h ? { name: h.name, morning: "closed", evening: "closed" } : null;
  }
  return MCX[y]?.find((x) => x.date === dateIso) ?? null;
}

export interface SessionStatus {
  open: boolean;
  /** Short reason for the UI: "Session open", "Weekend", "Holiday: Christmas", "Closed (opens 09:15 IST)". */
  label: string;
  /** False when the exchange has not published this year's list yet (holidays then caught by quote freshness). */
  calendarKnown: boolean;
  /** Minutes after IST midnight when today's trading ends (when open). */
  closesAt: number | null;
}

/** Regular session for NSE/BSE cash and F&O (09:15–15:30) or MCX non-agri (09:00–17:00 morning, 17:00–23:30/23:55 evening). */
export function sessionStatus(segment: Segment, now: number): SessionStatus {
  const { date, year, dow, mins } = istParts(now);
  const calendarKnown = calendarPublished(segment, year);
  if (dow === 0 || dow === 6) return { open: false, label: "Weekend", calendarKnown, closesAt: null };
  const h = holidayOn(segment, date);
  if (segment === "equity") {
    if (h) return { open: false, label: `Holiday: ${h.name}`, calendarKnown, closesAt: null };
    const open = mins >= 555 && mins < 930;
    return { open, label: open ? "Session open" : mins < 555 ? "Closed (opens 09:15 IST)" : "Closed (closed 15:30 IST)", calendarKnown, closesAt: open ? 930 : null };
  }
  const close = mcxCloseMinutes(date);
  const morningOpen = h?.morning !== "closed";
  const eveningOpen = h?.evening !== "closed";
  const inMorning = mins >= 540 && mins < 1020;
  const inEvening = mins >= 1020 && mins < close;
  if (inMorning && morningOpen) return { open: true, label: h ? `Open (${h.name}: evening ${eveningOpen ? "open" : "closed"})` : "Session open", calendarKnown, closesAt: eveningOpen ? close : 1020 };
  if (inEvening && eveningOpen) return { open: true, label: h ? `Evening session (${h.name})` : "Session open", calendarKnown, closesAt: close };
  if (h && !morningOpen && !eveningOpen) return { open: false, label: `Holiday: ${h.name}`, calendarKnown, closesAt: null };
  if (h && !morningOpen && mins < 1020) return { open: false, label: `${h.name}: morning closed, opens 17:00 IST`, calendarKnown, closesAt: null };
  return { open: false, label: mins < 540 ? "Closed (opens 09:00 IST)" : `Closed (closed ${close === 1410 ? "23:30" : "23:55"} IST)`, calendarKnown, closesAt: null };
}
