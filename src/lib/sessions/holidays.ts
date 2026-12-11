/**
 * Exchange trading holidays. Only years whose official list has been published
 * are included; for any other year the session engine falls back to
 * weekends-only and flags the result as unverified.
 *
 * Sources (checked 2026-12-12):
 *  - NSE: Capital Market circular NSE/CMTR/71775 (12 Dec 2025, "Trading holidays for
 *    the calendar year 2026") and NSE/CMTR/72260 (12 Jan 2026, adds 15 Jan 2026).
 *    https://nsearchives.nseindia.com/content/circulars/CMTR71775.pdf
 *    https://archives.nseindia.com/content/circulars/CMTR72260.pdf
 *  - BSE: https://www.bseindia.com/static/markets/marketinfo/listholi.aspx (same 16 weekdays).
 *  - MCX: circular MCX/TRD/636/2025 (15 Dec 2025) and MCX/TRD/017/2026 (12 Jan 2026),
 *    session-wise status from https://www.mcxindia.com/market-operations/trading-surveillance/trading-holidays
 *  - 2027: not yet published by NSE/BSE/MCX as of 2026-12-12 → unverified.
 */

export interface EquityHoliday {
  date: string; // YYYY-MM-DD (IST)
  name: string;
}

export interface McxHoliday extends EquityHoliday {
  morning: "open" | "closed";
  evening: "open" | "closed";
}

export const VERIFIED_YEARS = {
  nse: [2026],
  bse: [2026],
  mcx: [2026],
} as const;

export const HOLIDAY_SOURCES = {
  nse: "NSE circulars NSE/CMTR/71775 & NSE/CMTR/72260",
  bse: "BSE trading holidays list (bseindia.com)",
  mcx: "MCX circulars MCX/TRD/636/2025 & MCX/TRD/017/2026",
} as const;

/** NSE and BSE share the same equity-segment list for 2026. */
export const EQUITY_HOLIDAYS_2026: EquityHoliday[] = [
  { date: "2026-01-15", name: "Municipal Corporation Election – Maharashtra" },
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
  { date: "2026-11-10", name: "Diwali-Balipratipada" },
  { date: "2026-11-24", name: "Prakash Gurpurb Sri Guru Nanak Dev" },
  { date: "2026-12-25", name: "Christmas" },
];

export const MCX_HOLIDAYS_2026: McxHoliday[] = [
  { date: "2026-01-01", name: "New Year Day", morning: "open", evening: "closed" },
  { date: "2026-01-15", name: "Municipal Corporation Election – Maharashtra", morning: "closed", evening: "open" },
  { date: "2026-01-26", name: "Republic Day", morning: "closed", evening: "closed" },
  { date: "2026-03-03", name: "Holi (2nd day)", morning: "closed", evening: "open" },
  { date: "2026-03-26", name: "Shri Ram Navmi", morning: "closed", evening: "open" },
  { date: "2026-03-31", name: "Shri Mahavir Jayanti", morning: "closed", evening: "open" },
  { date: "2026-04-03", name: "Good Friday", morning: "closed", evening: "closed" },
  { date: "2026-04-14", name: "Dr. Baba Saheb Ambedkar Jayanti", morning: "closed", evening: "open" },
  { date: "2026-05-01", name: "Maharashtra Day", morning: "closed", evening: "open" },
  { date: "2026-05-28", name: "Bakri Id", morning: "closed", evening: "open" },
  { date: "2026-06-26", name: "Moharram", morning: "closed", evening: "open" },
  { date: "2026-09-14", name: "Ganesh Chaturthi", morning: "closed", evening: "open" },
  { date: "2026-10-02", name: "Mahatma Gandhi Jayanti", morning: "closed", evening: "closed" },
  { date: "2026-10-20", name: "Dassera", morning: "closed", evening: "open" },
  { date: "2026-11-10", name: "Diwali-Balipratipada", morning: "closed", evening: "open" },
  { date: "2026-11-24", name: "Guru Nanak Jayanti", morning: "closed", evening: "open" },
  { date: "2026-12-25", name: "Christmas", morning: "closed", evening: "closed" },
];

const eqMap = new Map(EQUITY_HOLIDAYS_2026.map((h) => [h.date, h]));
const mcxMap = new Map(MCX_HOLIDAYS_2026.map((h) => [h.date, h]));

export function equityHoliday(isoDate: string): EquityHoliday | undefined {
  return eqMap.get(isoDate);
}
export function mcxHoliday(isoDate: string): McxHoliday | undefined {
  return mcxMap.get(isoDate);
}
export function isVerifiedYear(exchange: keyof typeof VERIFIED_YEARS, year: number): boolean {
  return (VERIFIED_YEARS[exchange] as readonly number[]).includes(year);
}
