import { describe, expect, it } from "vitest";
import { isUsDst, sessionStatus } from "@/lib/sessions/sessions";

/** Build a UTC instant from an IST wall-clock time. */
const ist = (y: number, m: number, d: number, hh: number, mm: number) => Date.UTC(y, m - 1, d, hh, mm) - 330 * 60_000;

describe("NSE / BSE equity sessions (IST)", () => {
  it("pre-open, open, post-close and closed on a normal weekday", () => {
    expect(sessionStatus("NSE", ist(2026, 12, 14, 9, 5)).state).toBe("pre-open");
    expect(sessionStatus("NSE", ist(2026, 12, 14, 9, 15)).state).toBe("open");
    expect(sessionStatus("NSE", ist(2026, 12, 14, 15, 29)).state).toBe("open");
    expect(sessionStatus("NSE", ist(2026, 12, 14, 15, 35)).state).toBe("closed");
    expect(sessionStatus("BSE", ist(2026, 12, 14, 15, 45)).state).toBe("post-close");
    expect(sessionStatus("NSE", ist(2026, 12, 14, 16, 1)).state).toBe("closed");
  });
  it("weekends and published holidays are closed", () => {
    expect(sessionStatus("NSE", ist(2026, 12, 12, 11, 0)).state).toBe("weekend");
    const xmas = sessionStatus("NSE", ist(2026, 12, 25, 11, 0));
    expect(xmas.state).toBe("holiday");
    expect(xmas.detail).toBe("Christmas");
    expect(xmas.calendarVerified).toBe(true);
  });
  it("computes the next state change", () => {
    const s = sessionStatus("NSE", ist(2026, 12, 14, 8, 0));
    expect(s.nextChange).toBe(ist(2026, 12, 14, 9, 0));
    expect(s.nextState).toBe("pre-open");
  });
  it("flags years whose holiday list is not yet published", () => {
    expect(sessionStatus("NSE", ist(2027, 1, 4, 10, 0)).calendarVerified).toBe(false);
  });
});

describe("MCX sessions", () => {
  it("evening session ends 23:30 IST in US winter and 23:55 IST in US summer", () => {
    expect(sessionStatus("MCX", ist(2026, 12, 14, 23, 40)).state).toBe("closed");
    expect(sessionStatus("MCX", ist(2026, 7, 14, 23, 40)).state).toBe("open");
  });
  it("respects morning-closed / evening-open partial holidays", () => {
    expect(sessionStatus("MCX", ist(2026, 11, 24, 11, 0)).state).toBe("holiday");
    expect(sessionStatus("MCX", ist(2026, 11, 24, 18, 0)).state).toBe("open");
    expect(sessionStatus("MCX", ist(2026, 12, 25, 18, 0)).state).toBe("holiday");
  });
});

describe("FX and crypto", () => {
  it("spot FX closes Friday 17:00 New York and reopens Sunday 17:00", () => {
    const friLate = Date.UTC(2026, 11, 11, 22, 30); // Fri 17:30 EST
    expect(sessionStatus("FX", friLate).state).toBe("weekend");
    const sunOpen = Date.UTC(2026, 11, 13, 22, 30); // Sun 17:30 EST
    expect(sessionStatus("FX", sunOpen).state).toBe("open");
  });
  it("crypto is always open", () => {
    expect(sessionStatus("CRYPTO", ist(2026, 12, 25, 3, 0)).state).toBe("open");
  });
  it("detects US daylight time", () => {
    expect(isUsDst(Date.UTC(2026, 6, 1))).toBe(true);
    expect(isUsDst(Date.UTC(2026, 11, 1))).toBe(false);
  });
});
