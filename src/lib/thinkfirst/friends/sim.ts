/**
 * Simulated friends for the prototype (Section 15). Each friend's day comes from a PRNG seeded with
 * friendId + localDate, so the demo shows the same numbers on every open.
 */
import { TF } from "../config";
import type { DayRecord, Friend, FriendQuest } from "../types";
import { addDays, daysBetween, weekStart } from "../time";

export const SEED_FRIENDS: Friend[] = [
  { id: "f-sam", name: "Sam", joinedDate: "2026-09-02", activity: 0.85, visibility: "board" },
  { id: "f-maya", name: "Maya", joinedDate: "2026-09-20", activity: 0.7, visibility: "board" },
  { id: "f-leo", name: "Leo", joinedDate: "2026-10-05", activity: 0.55, visibility: "board" },
  { id: "f-priya", name: "Priya", joinedDate: "2026-08-14", activity: 0.92, visibility: "board" },
  { id: "f-jonah", name: "Jonah", joinedDate: "2026-11-01", activity: 0.4, visibility: "board" },
  { id: "f-ava", name: "Ava", joinedDate: "2026-10-22", activity: 0.65, visibility: "board" },
];

export const NUDGE_PRESETS = ["Quick guess before midnight?", "Our streak needs you!", "Your brain called. It misses you."];

/** mulberry32 seeded from a string. */
function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FriendDay = { credit: boolean; xp: number; tries: number };

export function friendDay(f: Pick<Friend, "id" | "activity" | "joinedDate">, date: string): FriendDay {
  if (daysBetween(f.joinedDate, date) < 0) return { credit: false, xp: 0, tries: 0 };
  const r = rng(`${f.id}${date}`);
  const credit = r() < f.activity;
  const rand2 = r();
  const rand3 = r();
  return credit ? { credit, xp: Math.round(40 + rand2 * 120), tries: Math.round(1 + rand3 * 4) } : { credit, xp: 0, tries: 0 };
}

/** A friend's own streak on `date`: credit days in a row ending that day. */
export function friendStreak(f: Friend, date: string): number {
  let n = 0;
  for (let d = date; n < 400 && friendDay(f, d).credit; d = addDays(d, -1)) n += 1;
  return n;
}

export function friendWeekXp(f: Friend, today: string): number {
  let xp = 0;
  for (let d = weekStart(today); daysBetween(d, today) >= 0; d = addDays(d, 1)) xp += friendDay(f, d).xp;
  return xp;
}

export function friendTriesInWeek(f: Friend, ws: string, today: string): number {
  let tries = 0;
  for (let d = ws; daysBetween(d, today) >= 0 && daysBetween(ws, d) < 7; d = addDays(d, 1)) tries += friendDay(f, d).tries;
  return tries;
}

const userCredit = (days: Record<string, DayRecord>, d: string) => !!days[d]?.streakCredit;

/** The shared streak: days in a row both had credit, counted back from today (or yesterday while today is open). */
export function sharedStreak(f: Friend, days: Record<string, DayRecord>, today: string, startedOn: string): number {
  let d = userCredit(days, today) && friendDay(f, today).credit ? today : addDays(today, -1);
  let n = 0;
  while (n < 400 && daysBetween(startedOn, d) >= 0 && userCredit(days, d) && friendDay(f, d).credit) {
    n += 1;
    d = addDays(d, -1);
  }
  return n;
}

export type DoneToday = "both" | "one" | "neither";

export function doneToday(f: Friend, days: Record<string, DayRecord>, today: string): DoneToday {
  const mine = userCredit(days, today);
  const theirs = friendDay(f, today).credit;
  return mine && theirs ? "both" : mine || theirs ? "one" : "neither";
}

/** Quest target: 1.2 × the two people's average weekly tries, rounded to 5. Default 30. */
export function questTarget(myAvgWeeklyTries: number | null, friendAvgWeeklyTries: number): number {
  if (myAvgWeeklyTries === null || myAvgWeeklyTries <= 0) return TF.friends.QUEST_DEFAULT_TARGET;
  const raw = TF.friends.QUEST_TARGET_FACTOR * (myAvgWeeklyTries + friendAvgWeeklyTries);
  return Math.max(5, Math.round(raw / 5) * 5);
}

/** A friend's average tries over the four weeks before this one. */
export function friendAvgWeeklyTries(f: Friend, ws: string): number {
  let total = 0;
  for (let w = 1; w <= 4; w += 1) {
    const start = addDays(ws, -7 * w);
    total += friendTriesInWeek(f, start, addDays(start, 6));
  }
  return total / 4;
}

export function mostActive(friends: Friend[]): Friend | null {
  return [...friends].filter((f) => !f.blocked).sort((a, b) => b.activity - a.activity)[0] ?? null;
}

export function newQuest(friend: Friend, ws: string, myAvg: number | null): FriendQuest {
  return { weekStart: ws, friendId: friend.id, target: questTarget(myAvg, friendAvgWeeklyTries(friend, ws)), mine: 0, theirs: 0, done: false };
}

export type ActivityItem = { id: string; friendId: string; name: string; date: string; n: number };

/** Friends' streak milestones in the last 7 days, newest first. */
export function activity(friends: Friend[], today: string): ActivityItem[] {
  const out: ActivityItem[] = [];
  for (const f of friends) {
    if (f.blocked) continue;
    for (let i = 0; i < 7; i += 1) {
      const d = addDays(today, -i);
      if (!friendDay(f, d).credit) continue;
      const n = friendStreak(f, d);
      if ((TF.streak.MILESTONES as readonly number[]).includes(n)) out.push({ id: `${f.id}-${d}-${n}`, friendId: f.id, name: f.name, date: d, n });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}
