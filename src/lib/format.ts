/**
 * Formatting helpers. Prices respect instrument tick size; every timestamp is
 * rendered with an explicit timezone label.
 */

export const TIMEZONES = [
  { id: "Asia/Kolkata", label: "IST" },
  { id: "UTC", label: "UTC" },
  { id: "Europe/London", label: "London" },
  { id: "America/New_York", label: "New York" },
  { id: "Asia/Singapore", label: "Singapore" },
  { id: "Asia/Dubai", label: "Dubai" },
] as const;

export type TimezoneId = (typeof TIMEZONES)[number]["id"];
export const DEFAULT_TZ: TimezoneId = "Asia/Kolkata";

/** Number of decimals implied by a tick size such as "0.01000000" or 0.05. */
export function decimalsFromTick(tick: string | number): number {
  const s = typeof tick === "number" ? tickToString(tick) : tick.trim();
  if (!s.includes(".")) return 0;
  const frac = s.split(".")[1] ?? "";
  const trimmed = frac.replace(/0+$/, "");
  return trimmed.length;
}

function tickToString(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0.01";
  // Avoid exponent notation for tiny ticks (e.g. 1e-8).
  return n.toFixed(12).replace(/0+$/, "");
}

/** Round a price to the nearest valid tick. */
export function roundToTick(price: number, tick: number): number {
  if (!Number.isFinite(price) || tick <= 0) return price;
  const d = decimalsFromTick(tick);
  return Number((Math.round(price / tick) * tick).toFixed(d));
}

export function formatPrice(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Indian digit grouping (1,23,45,678.90) for INR amounts. */
export function formatINR(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatPercent(value: number | null | undefined, decimals = 2, signed = true): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value * 100).toFixed(decimals);
  const isZero = Number(abs) === 0;
  if (value < 0 && !isZero) return `−${abs}%`;
  if (signed && value > 0 && !isZero) return `+${abs}%`;
  return `${abs}%`;
}

export function formatSigned(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = formatPrice(Math.abs(value), decimals);
  if (value > 0) return `+${abs}`;
  if (value < 0) return `−${abs}`;
  return abs;
}

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
export function formatCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return COMPACT.format(value);
}

export function tzLabel(tz: string): string {
  return TIMEZONES.find((t) => t.id === tz)?.label ?? tz;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function dtf(tz: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = tz + JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour12: false, ...opts });
    fmtCache.set(key, f);
  }
  return f;
}

/** "14:03:22 IST" */
export function formatTime(ts: number | Date, tz: string = DEFAULT_TZ, withSeconds = true): string {
  const d = typeof ts === "number" ? new Date(ts) : ts;
  const s = dtf(tz, { hour: "2-digit", minute: "2-digit", ...(withSeconds ? { second: "2-digit" } : {}) }).format(d);
  return `${s} ${tzLabel(tz)}`;
}

/** "12 Dec 2026, 14:03 IST" */
export function formatDateTime(ts: number | Date, tz: string = DEFAULT_TZ, withSeconds = false): string {
  const d = typeof ts === "number" ? new Date(ts) : ts;
  const s = dtf(tz, {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", ...(withSeconds ? { second: "2-digit" } : {}),
  }).format(d);
  return `${s} ${tzLabel(tz)}`;
}

/** "12 Dec 2026" in the given zone. */
export function formatDate(ts: number | Date, tz: string = DEFAULT_TZ): string {
  const d = typeof ts === "number" ? new Date(ts) : ts;
  return dtf(tz, { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

/** Human age: "now", "4s", "3m 10s", "2h 5m", "3d". */
export function formatAge(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms < 0) ms = 0;
  if (ms < 1000) return "now";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

/** Wall-clock parts of an instant in a zone (used by session logic). */
export function zonedParts(ts: number, tz: string) {
  const parts = dtf(tz, {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short",
  }).formatToParts(new Date(ts));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const hour = Number(get("hour")) % 24;
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour,
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday: get("weekday"), // Mon..Sun
    isoDate: `${get("year")}-${get("month")}-${get("day")}`,
  };
}
