/**
 * Sample history for the prototype (Section 18): a steady user over the last `days` days, built from the fixtures.
 * Pure: the same `now` and options always give the same state.
 */
import { emptyState, sync } from "../actions";
import { levelFor } from "../levels";
import { addDays, DAY, HOUR, localDate, startOfDate } from "../time";
import type { AttemptRecord, Confidence, DayRecord, EligibleQuestion, TFState, Verdict } from "../types";
import { emptyDay } from "../streak";
import { guessXp, historyFor } from "../xp";
import { FIXTURES } from "./fixtures";

export type GutScenario = "mixed" | "overconfident" | "underconfident" | "sharp";

type Plan = { verdict: Verdict; confidence: Confidence };

/** Each scenario repeats this pattern of calls, so the Gut Score lands where the name says. */
const PATTERNS: Record<GutScenario, Plan[]> = {
  mixed: [
    { verdict: "right", confidence: "certain" }, { verdict: "close", confidence: "pretty_sure" }, { verdict: "right", confidence: "pretty_sure" },
    { verdict: "not_quite", confidence: "not_sure" }, { verdict: "right", confidence: "certain" }, { verdict: "right", confidence: "not_sure" },
    { verdict: "not_quite", confidence: "certain" }, { verdict: "right", confidence: "certain" },
  ],
  overconfident: [
    { verdict: "not_quite", confidence: "certain" }, { verdict: "right", confidence: "certain" }, { verdict: "close", confidence: "certain" },
    { verdict: "not_quite", confidence: "certain" }, { verdict: "right", confidence: "pretty_sure" },
  ],
  underconfident: [
    { verdict: "right", confidence: "not_sure" }, { verdict: "right", confidence: "not_sure" }, { verdict: "close", confidence: "not_sure" },
    { verdict: "right", confidence: "not_sure" }, { verdict: "right", confidence: "pretty_sure" },
  ],
  sharp: [
    { verdict: "right", confidence: "certain" }, { verdict: "right", confidence: "certain" }, { verdict: "right", confidence: "certain" },
    { verdict: "right", confidence: "certain" }, { verdict: "close", confidence: "pretty_sure" },
  ],
};

const AGREEMENT: Record<Verdict, number> = { right: 95, close: 65, not_quite: 20, subjective: 70 };

/** Tries per day, cycling; a 0 is a day the Assistant was opened without a try (a freeze covers it). */
const TRIES = [3, 2, 4, 3, 1, 3, 5, 2, 3, 0, 3, 2, 4, 3];

export function seedHistory(now: number, opts: { days?: number; gut?: GutScenario } = {}): TFState {
  const n = opts.days ?? 12;
  const pattern = PATTERNS[opts.gut ?? "mixed"];
  const today = localDate(now);
  const start = addDays(today, -n);
  const questions = FIXTURES.filter((f) => f.route === "guess" && f.answer_type !== "subjective" && !f.sensitive);
  const base = emptyState(now);
  let s: TFState = { ...base, installedOn: start, onboarding: { done: true, age13: true } };

  const attempts: AttemptRecord[] = [];
  const eligible: EligibleQuestion[] = [];
  const days: Record<string, DayRecord> = {};
  let total = 0;
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    const date = addDays(start, i);
    const tries = TRIES[i % TRIES.length];
    const day: DayRecord = { ...emptyDay(date), assistantOpened: true };
    for (let t = 0; t < tries; t += 1) {
      const plan = pattern[k % pattern.length];
      const f = questions[k % questions.length];
      k += 1;
      const ts = startOfDate(date) + 9 * HOUR + t * 2 * HOUR;
      const agreement = AGREEMENT[plan.verdict];
      const history = historyFor(attempts, plan.confidence);
      const xp = guessXp({ score: agreement, confidence: plan.confidence, history, gradedTriesToday: t });
      const id = `seed-${date}-${t}`;
      attempts.unshift({
        id, threadId: `seed-${date}`, messageId: id, question: f.question, guess: plan.verdict === "right" ? f.keyPoint : "Not sure, something like that",
        confidence: plan.confidence, usedHint: false, pasted: false,
        grade: { is_attempt: true, agreement, verdict: plan.verdict, key_point: f.keyPoint, missing: "", feedback: "", hedged: false, reference_doubt: false },
        xp, ts, localDate: date, category: f.category, answerType: f.answer_type, kind: "guess", awarded: xp.total, answer: f.answer,
      });
      eligible.unshift({ id: `${id}-q`, ts, localDate: date, category: f.category, guessedFirst: true });
      day.tries += 1;
      day.graded += 1;
      day.earned += xp.total;
      total += xp.total;
    }
    // One question a day answered without a guess, so the brain-first rate is not a flat 100%.
    if (i % 3 === 1) eligible.unshift({ id: `seed-${date}-x`, ts: startOfDate(date) + 20 * HOUR, localDate: date, category: "general_knowledge", guessedFirst: false });
    if (tries >= s.settings.dailyGoal) {
      day.goalHit = true;
      day.earned += 10;
      total += 10;
    }
    day.net = day.earned;
    days[date] = day;
  }

  s = {
    ...s,
    attempts,
    eligible,
    days,
    xp: { total, levelMax: levelFor(total) },
    streak: { ...s.streak, freezes: 1 },
    catchUps: [
      { id: "seed-c1", question: "How many fluid ounces are in a US cup?", answer: "8 fluid ounces.", category: "cooking", firstSeen: addDays(today, -3) },
      { id: "seed-c2", question: "What does 'ubiquitous' mean?", answer: "Found everywhere.", category: "word_meaning", firstSeen: addDays(today, -2) },
    ],
    calendar: [{ id: "cal-interview", title: "Interview with Northwind", at: now + DAY + 10 * HOUR }],
  };
  // Close out the seeded days with the real streak rules; the milestone notes it makes are dropped.
  return sync(s, now).state;
}
