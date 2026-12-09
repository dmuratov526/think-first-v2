import type { EventType, TFEvent } from "./types";
import { localDate, timeZone, uid } from "./time";

/** Most recent events kept on the device. Older ones drop off so storage stays small. */
export const MAX_EVENTS = 3000;

export function makeEvent(type: EventType, now: number, data?: Record<string, unknown>, id: string = uid()): TFEvent {
  return { id, type, ts: now, localDate: localDate(now), tz: timeZone(), ...(data ? { data } : {}) };
}

/** Append events, skipping any id already in the log, so replaying an event never double-counts. */
export function appendEvents(log: TFEvent[], events: TFEvent[]): TFEvent[] {
  if (!events.length) return log;
  const seen = new Set(log.map((e) => e.id));
  const fresh = events.filter((e) => {
    if (seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  });
  if (!fresh.length) return log;
  const next = [...log, ...fresh];
  return next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next;
}

export function hasEvent(log: TFEvent[], id: string): boolean {
  return log.some((e) => e.id === id);
}
