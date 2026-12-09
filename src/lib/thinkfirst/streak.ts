import { TF } from "./config";
import type { DayRecord, StreakState } from "./types";
import { addDays, daysBetween, HOUR, startOfDate } from "./time";

const K = TF.streak;

export const EMPTY_STREAK: StreakState = {
  current: 0,
  best: 0,
  freezes: 0,
  brokenOn: null,
  lastRepairDate: null,
  milestonesSeen: [],
  brokenStreak: 0,
  closedThrough: null,
};

export function emptyDay(localDate: string): DayRecord {
  return {
    localDate, tries: 0, earned: 0, penalties: 0, net: 0, assistantOpened: false, aiFree: false, frozen: false,
    repaired: false, goalHit: false, streakCredit: false, graded: 0, freeRushUsed: false, disputes: 0,
  };
}

export type StreakNote =
  | { type: "freeze_earned"; date: string }
  | { type: "freeze_used"; date: string; streak: number }
  | { type: "milestone"; n: number }
  | { type: "broken"; date: string; best: number }
  | { type: "ai_free"; date: string };

type Days = Record<string, DayRecord>;

/** Add one day of credit: count up, earn a freeze every 7 days (max 2), celebrate a milestone once. */
function grant(streak: StreakState, date: string, notes: StreakNote[]): StreakState {
  const current = streak.current + 1;
  let freezes = streak.freezes;
  if (current % K.FREEZE_EVERY_DAYS === 0 && freezes < K.MAX_FREEZES) {
    freezes += 1;
    notes.push({ type: "freeze_earned", date });
  }
  let milestonesSeen = streak.milestonesSeen;
  if ((K.MILESTONES as readonly number[]).includes(current) && !milestonesSeen.includes(current)) {
    milestonesSeen = [...milestonesSeen, current];
    notes.push({ type: "milestone", n: current });
  }
  return { ...streak, current, best: Math.max(streak.best, current), freezes, milestonesSeen };
}

/**
 * Close out past days lazily, oldest first, up to yesterday. A day with a try was credited when it happened.
 * A day the Assistant was not opened keeps a running streak (AI-free). Any other day uses a freeze or breaks it.
 * Dates are calendar strings, so a time-zone change never skips or repeats a day in a way that breaks the streak.
 */
export function closeOut(streak: StreakState, days: Days, today: string, startDate: string): { streak: StreakState; days: Days; notes: StreakNote[] } {
  const notes: StreakNote[] = [];
  const yesterday = addDays(today, -1);
  let from = streak.closedThrough ? addDays(streak.closedThrough, 1) : startDate;
  if (daysBetween(from, yesterday) < 0) return { streak, days, notes };
  // Never walk more than a year back: an old save opened after a long gap still closes quickly.
  if (daysBetween(from, yesterday) > 400) from = addDays(yesterday, -400);
  let s = streak;
  const out: Days = { ...days };
  for (let d = from; daysBetween(d, yesterday) >= 0; d = addDays(d, 1)) {
    const day = out[d] ?? emptyDay(d);
    if (day.streakCredit || day.frozen || day.repaired) continue;
    if (day.tries > 0) {
      s = grant(s, d, notes);
      out[d] = { ...day, streakCredit: true };
    } else if (!day.assistantOpened && s.current > 0) {
      s = grant(s, d, notes);
      out[d] = { ...day, aiFree: true, streakCredit: true };
      notes.push({ type: "ai_free", date: d });
    } else if (s.current > 0) {
      if (s.freezes > 0) {
        s = { ...s, freezes: s.freezes - 1 };
        out[d] = { ...day, frozen: true };
        notes.push({ type: "freeze_used", date: d, streak: s.current });
      } else {
        notes.push({ type: "broken", date: d, best: s.best });
        s = { ...s, brokenOn: d, brokenStreak: s.current, current: 0 };
      }
    }
  }
  return { streak: { ...s, closedThrough: yesterday }, days: out, notes };
}

/** A genuine try (guess, sketch or Warm-up answer) gives today credit at once. Call closeOut first. */
export function creditToday(streak: StreakState, day: DayRecord): { streak: StreakState; day: DayRecord; notes: StreakNote[] } {
  if (day.streakCredit) return { streak, day, notes: [] };
  const notes: StreakNote[] = [];
  const s = grant(streak, day.localDate, notes);
  return { streak: s, day: { ...day, streakCredit: true }, notes };
}

/** A completed Friend Quest adds a freeze, up to the cap. */
export function addFreeze(streak: StreakState): StreakState {
  return { ...streak, freezes: Math.min(K.MAX_FREEZES, streak.freezes + 1) };
}

/** Repair is open for 48 hours after the broken day ends, once every 30 days. */
export function canRepair(streak: StreakState, now: number, today: string): boolean {
  if (!streak.brokenOn || streak.brokenStreak <= 0) return false;
  const deadline = startOfDate(addDays(streak.brokenOn, 1)) + K.REPAIR_WINDOW_HOURS * HOUR;
  if (now > deadline) return false;
  if (streak.lastRepairDate && daysBetween(streak.lastRepairDate, today) < K.REPAIR_COOLDOWN_DAYS) return false;
  return true;
}

/** Finishing a 5-question Warm-up inside the window restores the streak, plus any days earned since. */
export function repair(streak: StreakState, days: Days, now: number, today: string): { streak: StreakState; days: Days; repaired: boolean } {
  if (!canRepair(streak, now, today) || !streak.brokenOn) return { streak, days, repaired: false };
  const broken = streak.brokenOn;
  const current = streak.brokenStreak + streak.current;
  return {
    streak: { ...streak, current, best: Math.max(streak.best, current), brokenOn: null, brokenStreak: 0, lastRepairDate: today },
    days: { ...days, [broken]: { ...(days[broken] ?? emptyDay(broken)), repaired: true } },
    repaired: true,
  };
}

export type WidgetLine = { big: string; kind: "none" | "active" | "safe" | "atrisk" | "paused" | "new" };

/** The widget's big line (Section 11). */
export function widgetLine(opts: { streak: StreakState; today: DayRecord; minutesNow: number; pausedUntil: string | null }): WidgetLine {
  const { streak, today, minutesNow, pausedUntil } = opts;
  if (pausedUntil) return { big: `Quiet until ${pausedUntil}`, kind: "paused" };
  const n = streak.current;
  if (n === 0 && streak.best === 0) return { big: "No streak yet", kind: "none" };
  if (n === 0) return { big: "Start a new streak today", kind: "new" };
  if (minutesNow >= 18 * 60 && !today.streakCredit) {
    if (!today.assistantOpened) return { big: "AI-free today, streak safe", kind: "safe" };
    return { big: `One quick guess keeps your ${n}-day streak`, kind: "atrisk" };
  }
  return { big: `${n}-day streak`, kind: "active" };
}

export function streakLabel(n: number): string {
  return n > 0 ? `${n}-day streak` : "No streak yet";
}

export type CalendarDay = { date: string; status: "try" | "aifree" | "freeze" | "repaired" | "missed" | "today" | "none" };

/** The last 14 days for the streak calendar, oldest first. */
export function streakCalendar(days: Days, today: string, startDate: string): CalendarDay[] {
  const out: CalendarDay[] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const d = days[date];
    let status: CalendarDay["status"] = "none";
    if (d?.tries) status = "try";
    else if (d?.aiFree) status = "aifree";
    else if (d?.frozen) status = "freeze";
    else if (d?.repaired) status = "repaired";
    else if (date === today) status = "today";
    else if (daysBetween(startDate, date) >= 0 && d?.assistantOpened) status = "missed";
    out.push({ date, status });
  }
  return out;
}
