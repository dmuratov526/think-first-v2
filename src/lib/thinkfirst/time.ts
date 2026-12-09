/**
 * Local-date helpers and the clock. Engines never call Date.now(): they take `now` (ms) as an argument.
 * The app reads time through `clock.now()`, which adds the demo panel's time-travel offset.
 */

const OFFSET_KEY = "think-first-tf-clock-offset";

let offsetMs = 0;
let loaded = false;
const listeners = new Set<() => void>();

function loadOffset() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    offsetMs = Number(window.localStorage.getItem(OFFSET_KEY)) || 0;
  } catch {
    offsetMs = 0;
  }
}

export const clock = {
  now(): number {
    loadOffset();
    return Date.now() + offsetMs;
  },
  offset(): number {
    loadOffset();
    return offsetMs;
  },
  setOffset(ms: number) {
    offsetMs = ms;
    loaded = true;
    try {
      window.localStorage.setItem(OFFSET_KEY, String(ms));
    } catch {
      // Time travel then lasts for the session only.
    }
    listeners.forEach((l) => l());
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD in the device's time zone at `ts`. */
export function localDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Calendar arithmetic on YYYY-MM-DD strings, independent of the time zone. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY);
}

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Monday of the week that holds `date`. */
export function weekStart(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** Local midnight at the start of the next day after `ts`. */
export function nextMidnight(ts: number): number {
  const d = new Date(ts);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/** Local midnight that starts `date`. */
export function startOfDate(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** Minutes since local midnight at `ts`. */
export function minutesOfDay(ts: number): number {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
}

/** "20:00" -> 1200. */
export function parseHHMM(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/** "3:40 pm" style clock time. */
export function clockTime(ts: number): string {
  return new Date(ts)
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace("AM", "am")
    .replace("PM", "pm");
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}
