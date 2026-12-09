import type { AttemptRecord, CatchUpCard, EligibleQuestion } from "./types";
import { addDays, weekStart } from "./time";

type Range = { from: string; to: string }; // inclusive local dates

export function weekRange(today: string, weeksAgo = 0): Range {
  const from = addDays(weekStart(today), -7 * weeksAgo);
  return { from, to: addDays(from, 6) };
}

const inRange = (d: string, r: Range) => d >= r.from && d <= r.to;

/** Guess-eligible questions where the user guessed before seeing the answer, as a share of all of them. */
export function brainFirstRate(eligible: EligibleQuestion[], r: Range): { rate: number | null; n: number; first: number } {
  const week = eligible.filter((e) => inRange(e.localDate, r));
  const first = week.filter((e) => e.guessedFirst).length;
  return { rate: week.length ? first / week.length : null, n: week.length, first };
}

const graded = (a: AttemptRecord) => !!a.grade && a.answerType !== "subjective" && a.grade.verdict !== "subjective";

export function hitRate(attempts: AttemptRecord[], r: Range): { rate: number | null; closeShare: number | null; n: number; right: number } {
  const week = attempts.filter((a) => inRange(a.localDate, r) && graded(a));
  const right = week.filter((a) => a.grade?.verdict === "right").length;
  const close = week.filter((a) => a.grade?.verdict === "close").length;
  return { rate: week.length ? right / week.length : null, closeShare: week.length ? close / week.length : null, n: week.length, right };
}

/** Right verdicts this week, newest first. */
export function knewIt(attempts: AttemptRecord[], r: Range): AttemptRecord[] {
  return attempts.filter((a) => inRange(a.localDate, r) && a.grade?.verdict === "right");
}

export function recentWins(attempts: AttemptRecord[], n = 5): AttemptRecord[] {
  return attempts.filter((a) => a.grade?.verdict === "right").slice(0, n);
}

/** Top categories by hit rate with at least 5 graded guesses, and where catch-up cards pile up. */
export function strengths(attempts: AttemptRecord[], catchUps: CatchUpCard[]): { top: { category: string; rate: number; n: number }[]; leaning: string | null } {
  const by = new Map<string, { n: number; right: number }>();
  for (const a of attempts) {
    if (!graded(a)) continue;
    const s = by.get(a.category) ?? { n: 0, right: 0 };
    s.n += 1;
    if (a.grade?.verdict === "right") s.right += 1;
    by.set(a.category, s);
  }
  const top = [...by.entries()]
    .filter(([, s]) => s.n >= 5)
    .map(([category, s]) => ({ category, rate: s.right / s.n, n: s.n }))
    .sort((a, b) => b.rate - a.rate || b.n - a.n)
    .slice(0, 3);
  const counts = new Map<string, number>();
  for (const c of catchUps) counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
  const leaning = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { top, leaning };
}

/** Genuine tries in a date range: guesses, Warm-up answers and sketches. */
export function triesIn(attempts: AttemptRecord[], sketches: { localDate: string }[], r: Range): number {
  return attempts.filter((a) => inRange(a.localDate, r)).length + sketches.filter((s) => inRange(s.localDate, r)).length;
}

export const percent = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);
