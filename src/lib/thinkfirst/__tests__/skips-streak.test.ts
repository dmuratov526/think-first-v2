import { describe, expect, it } from "vitest";
import { acceptPause, nextSkipCost, onGenuineTry, onSkip, pauseEnd, rushPassCost, shouldOfferPause, type SkipState } from "../skips";
import { addFreeze, canRepair, closeOut, creditToday, emptyDay, EMPTY_STREAK, repair, streakCalendar, widgetLine } from "../streak";
import { HOUR, startOfDate } from "../time";
import type { DayRecord, StreakState } from "../types";

const base = startOfDate("2026-12-09") + 10 * HOUR;
const ctx = { kind: "guess" as const, grace: false, paused: false };
const fresh: SkipState = { count: 0, lastSkipAt: null };

describe("skips (Section 10)", () => {
  it("climbs −2, −4, −6 and stays at 6", () => {
    let s = fresh;
    const costs: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const o = onSkip(s, base + i * 60_000, ctx);
      costs.push(o.cost);
      s = o.state;
    }
    expect(costs).toEqual([2, 4, 6, 6, 6]);
  });
  it("resets after a genuine try", () => {
    const s = onSkip(onSkip(fresh, base, ctx).state, base + 1000, ctx).state;
    expect(onSkip(onGenuineTry(s), base + 2000, ctx).cost).toBe(2);
  });
  it("resets after 3 hours", () => {
    const s = onSkip(onSkip(fresh, base, ctx).state, base + 1000, ctx).state;
    expect(onSkip(s, base + 1000 + 3 * HOUR, ctx).cost).toBe(6);
    expect(onSkip(s, base + 1000 + 3 * HOUR + 1, ctx).cost).toBe(2);
  });
  it("offers the pause on the 3rd skip and every 3 after", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(shouldOfferPause)).toEqual([false, false, true, false, false, true, false, false, true]);
    let s = fresh;
    const offers: boolean[] = [];
    for (let i = 0; i < 6; i += 1) {
      const o = onSkip(s, base + i, ctx);
      offers.push(o.offerPause);
      s = o.state;
    }
    expect(offers).toEqual([false, false, true, false, false, true]);
  });
  it("pause costs 10 and resets the ladder", () => {
    const p = acceptPause(base, "2h");
    expect(p.cost).toBe(10);
    expect(p.until).toBe(base + 2 * HOUR);
    expect(p.skips.count).toBe(0);
    expect(pauseEnd(base, "tomorrow")).toBe(startOfDate("2026-12-10"));
  });
  it("first Rush Pass a day is free, the second costs 10", () => {
    expect(rushPassCost(false)).toBe(0);
    expect(rushPassCost(true)).toBe(10);
  });
  it("is free in grace days, pauses, sketches, chips and catch-up", () => {
    expect(onSkip(fresh, base, { ...ctx, grace: true })).toMatchObject({ cost: 0, free: true });
    expect(onSkip(fresh, base, { ...ctx, paused: true }).cost).toBe(0);
    for (const kind of ["sketch", "chip", "catchup"] as const) {
      const o = onSkip(fresh, base, { ...ctx, kind });
      expect(o.cost).toBe(0);
      expect(o.state).toBe(fresh); // never advances the ladder
    }
    expect(nextSkipCost(fresh, base, { grace: true, paused: false })).toBe(0);
    expect(nextSkipCost({ count: 1, lastSkipAt: base }, base + 1, { grace: false, paused: false })).toBe(4);
  });
});

const day = (d: string, p: Partial<DayRecord> = {}): DayRecord => ({ ...emptyDay(d), ...p });

describe("streak (Section 11)", () => {
  const start = "2026-11-01";
  it("a try gives credit at once and counts up", () => {
    const r = creditToday(EMPTY_STREAK, day("2026-12-09", { tries: 1 }));
    expect(r.streak.current).toBe(1);
    expect(r.day.streakCredit).toBe(true);
    expect(creditToday(r.streak, r.day).streak.current).toBe(1); // only once a day
  });
  it("an AI-free day keeps a running streak", () => {
    const s: StreakState = { ...EMPTY_STREAK, current: 4, best: 4, closedThrough: "2026-12-07" };
    const r = closeOut(s, {}, "2026-12-09", start);
    expect(r.streak.current).toBe(5);
    expect(r.days["2026-12-08"].aiFree).toBe(true);
  });
  it("an AI-free day does not start a streak", () => {
    const r = closeOut({ ...EMPTY_STREAK, closedThrough: "2026-12-05" }, {}, "2026-12-09", start);
    expect(r.streak.current).toBe(0);
  });
  it("a missed day uses a freeze", () => {
    const s: StreakState = { ...EMPTY_STREAK, current: 8, best: 8, freezes: 1, closedThrough: "2026-12-07" };
    const r = closeOut(s, { "2026-12-08": day("2026-12-08", { assistantOpened: true }) }, "2026-12-09", start);
    expect(r.streak).toMatchObject({ current: 8, freezes: 0 });
    expect(r.days["2026-12-08"].frozen).toBe(true);
    expect(r.notes).toContainEqual({ type: "freeze_used", date: "2026-12-08", streak: 8 });
  });
  it("breaks without a freeze", () => {
    const s: StreakState = { ...EMPTY_STREAK, current: 8, best: 8, closedThrough: "2026-12-07" };
    const r = closeOut(s, { "2026-12-08": day("2026-12-08", { assistantOpened: true }) }, "2026-12-09", start);
    expect(r.streak).toMatchObject({ current: 0, best: 8, brokenOn: "2026-12-08", brokenStreak: 8 });
  });
  it("earns a freeze every 7 days, capped at 2", () => {
    let s: StreakState = { ...EMPTY_STREAK };
    for (let i = 0; i < 21; i += 1) s = creditToday(s, day(`2026-12-${String(i + 1).padStart(2, "0")}`)).streak;
    expect(s.freezes).toBe(2);
    expect(addFreeze(s).freezes).toBe(2);
  });
  it("celebrates each milestone once", () => {
    let s: StreakState = { ...EMPTY_STREAK };
    const seen: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const r = creditToday(s, day(`2026-12-0${i + 1}`));
      s = r.streak;
      for (const n of r.notes) if (n.type === "milestone") seen.push(n.n);
    }
    expect(seen).toEqual([3, 7]);
    s = { ...s, current: 2 };
    const again = creditToday(s, day("2026-12-20"));
    expect(again.notes.some((n) => n.type === "milestone")).toBe(false);
  });
  it("repairs inside 48 hours, not after, with a 30-day cooldown", () => {
    const broken: StreakState = { ...EMPTY_STREAK, current: 1, best: 12, brokenOn: "2026-12-08", brokenStreak: 12 };
    const inside = startOfDate("2026-12-10") + 20 * HOUR;
    const outside = startOfDate("2026-12-11") + 1;
    expect(canRepair(broken, inside, "2026-12-10")).toBe(true);
    expect(canRepair(broken, outside, "2026-12-11")).toBe(false);
    const r = repair(broken, {}, inside, "2026-12-10");
    expect(r.repaired).toBe(true);
    expect(r.streak).toMatchObject({ current: 13, brokenOn: null, lastRepairDate: "2026-12-10" });
    expect(r.days["2026-12-08"].repaired).toBe(true);
    const cooldown = { ...broken, lastRepairDate: "2026-11-20" };
    expect(canRepair(cooldown, inside, "2026-12-10")).toBe(false);
    expect(canRepair({ ...broken, lastRepairDate: "2026-11-01" }, inside, "2026-12-10")).toBe(true);
  });
  it("a time-zone change never breaks the streak", () => {
    // Tries on 12-07 and 12-08, then the clock jumps back to 12-08 (west), then forward past 12-09 (east).
    let s: StreakState = { ...EMPTY_STREAK };
    let days: Record<string, DayRecord> = {};
    for (const d of ["2026-12-07", "2026-12-08"]) {
      s = closeOut(s, days, d, start).streak;
      const c = creditToday(s, day(d, { tries: 1, assistantOpened: true }));
      s = c.streak;
      days = { ...days, [d]: c.day };
    }
    const west = closeOut(s, days, "2026-12-08", start);
    expect(west.streak.current).toBe(2);
    const east = closeOut(west.streak, west.days, "2026-12-10", start); // 12-09 had no Assistant use: AI-free
    expect(east.streak.current).toBe(3);
    expect(east.notes.some((n) => n.type === "broken")).toBe(false);
  });
  it("widget states", () => {
    const t = day("2026-12-09");
    expect(widgetLine({ streak: EMPTY_STREAK, today: t, minutesNow: 600, pausedUntil: null }).big).toBe("No streak yet");
    const s = { ...EMPTY_STREAK, current: 5, best: 5 };
    expect(widgetLine({ streak: s, today: t, minutesNow: 600, pausedUntil: null }).big).toBe("5-day streak");
    expect(widgetLine({ streak: s, today: t, minutesNow: 19 * 60, pausedUntil: null }).big).toBe("AI-free today, streak safe");
    expect(widgetLine({ streak: s, today: { ...t, assistantOpened: true }, minutesNow: 19 * 60, pausedUntil: null }).big).toBe("One quick guess keeps your 5-day streak");
    expect(widgetLine({ streak: s, today: t, minutesNow: 600, pausedUntil: "3:40 pm" }).big).toBe("Quiet until 3:40 pm");
  });
  it("calendar shows 14 days with their kind", () => {
    const cal = streakCalendar({ "2026-12-08": day("2026-12-08", { tries: 2 }), "2026-12-07": day("2026-12-07", { aiFree: true }), "2026-12-06": day("2026-12-06", { frozen: true }), "2026-12-05": day("2026-12-05", { assistantOpened: true }) }, "2026-12-09", "2026-11-01");
    expect(cal).toHaveLength(14);
    expect(cal.slice(-5).map((c) => c.status)).toEqual(["missed", "freeze", "aifree", "try", "today"]);
  });
});
