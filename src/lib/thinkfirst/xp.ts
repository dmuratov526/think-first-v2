import { TF } from "./config";
import type { AttemptRecord, Confidence, Verdict, XPBreakdown } from "./types";
import { CONFIDENCE_LABEL } from "./types";

const X = TF.xp;

/** Verdict from an agreement score 0..100. */
export function verdictFor(score: number): Exclude<Verdict, "subjective"> {
  return score >= X.RIGHT_MIN ? "right" : score >= X.CLOSE_MIN ? "close" : "not_quite";
}

/** Clamp to 0..100 and round to the nearest 5, as the server does with grader output. */
export function normalizeScore(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw / 5) * 5));
}

/** How a confidence level has done lately: its last WINDOW graded non-subjective guesses. */
export type CalibrationHistory = { n: number; hits: number };

export function historyFor(attempts: Pick<AttemptRecord, "confidence" | "grade" | "answerType">[], confidence: Confidence): CalibrationHistory {
  let n = 0;
  let hits = 0;
  for (const a of attempts) {
    if (n >= X.GATE.WINDOW) break;
    if (a.confidence !== confidence || !a.grade || a.answerType === "subjective" || a.grade.verdict === "subjective") continue;
    n += 1;
    if (a.grade.verdict === "right") hits += 1;
  }
  return { n, hits };
}

/** The confidence multiplier on a right answer. Honest calibration earns the boost (Section 9). */
export function rightMultiplier(confidence: Confidence | null, h: CalibrationHistory): number {
  if (confidence === "pretty_sure") {
    if (h.n < X.GATE.MIN_SAMPLES) return X.BOOST.COLD_START;
    return h.hits / h.n >= X.GATE.PRETTY_MIN_HIT ? X.BOOST.PRETTY : 1;
  }
  if (confidence === "certain") {
    if (h.n < X.GATE.MIN_SAMPLES) return X.BOOST.COLD_START;
    return h.hits / h.n >= X.GATE.CERTAIN_MIN_HIT ? X.BOOST.CERTAIN : X.BOOST.CERTAIN_UNCALIBRATED;
  }
  return 1;
}

export type GuessXpInput = {
  score: number; // grader agreement 0..100
  confidence: Confidence | null;
  history?: CalibrationHistory; // that confidence level's recent record
  usedHint?: boolean;
  pasted?: boolean;
  repeated?: boolean; // same question within 30 days
  gradedTriesToday?: number; // graded tries before this one, today
  restated?: boolean;
  subjective?: boolean;
};

/** XP for one graded guess, with the short items shown in the reveal. */
export function guessXp(i: GuessXpInput): XPBreakdown {
  const lines: string[] = [];
  let closeness = Math.floor(i.score / 5);
  let hint = 0;
  if (i.usedHint) {
    hint = Math.min(closeness, X.HINT_COST);
    closeness = Math.max(0, closeness - X.HINT_COST);
  }
  let multiplier = 1;
  let stake = 0;
  if (!i.subjective) {
    const verdict = verdictFor(i.score);
    const h = i.history ?? { n: 0, hits: 0 };
    if (verdict === "right") multiplier = rightMultiplier(i.confidence, h);
    else if (verdict === "not_quite") {
      if (i.confidence === "pretty_sure") multiplier = X.MISS.PRETTY_CLOSENESS_FACTOR;
      else if (i.confidence === "certain") {
        multiplier = 0;
        stake = X.MISS.CERTAIN_STAKE;
      }
    }
  }
  const accuracy = Math.round(multiplier * closeness);
  let total = Math.max(X.FLOOR, X.TRY + accuracy - stake);
  let restate = 0;
  if (i.restated && !i.subjective && verdictFor(i.score) === "not_quite") {
    restate = X.RESTATE_BONUS;
    total += restate;
  }
  const tryOnly = !!(i.pasted || i.repeated);
  if (tryOnly) total = X.TRY;
  let capFactor = 1;
  if ((i.gradedTriesToday ?? 0) >= X.DAILY_SOFT_CAP_TRIES) {
    capFactor = X.OVER_CAP_FACTOR;
    total = Math.round(total * capFactor);
  }

  lines.push(`+${X.TRY} tried`);
  if (tryOnly) {
    lines.push(i.pasted ? "Pasted, try XP only" : "Asked before, try XP only");
  } else {
    if (closeness > 0) lines.push(`+${closeness} accuracy`);
    if (hint > 0) lines.push(`−${hint} hint`);
    if (multiplier !== 1 && i.confidence && !i.subjective) lines.push(`x${multiplier} ${CONFIDENCE_LABEL[i.confidence]}`);
    if (stake > 0) lines.push(`−${stake} Certain stake`);
    if (restate > 0) lines.push(`+${restate} said it right`);
  }
  if (capFactor !== 1) lines.push(`x${capFactor} after ${X.DAILY_SOFT_CAP_TRIES} today`);
  lines.push(`= +${total} XP`);
  return { tryXp: X.TRY, closeness, multiplier, stake, hint, restate, capFactor, total, lines };
}

/** Try XP alone: the answer or grade failed, or the guess was pasted. */
export function tryOnlyXp(reason: string, gradedTriesToday = 0): XPBreakdown {
  let total: number = X.TRY;
  let capFactor = 1;
  if (gradedTriesToday >= X.DAILY_SOFT_CAP_TRIES) {
    capFactor = X.OVER_CAP_FACTOR;
    total = Math.round(total * capFactor);
  }
  return { tryXp: X.TRY, closeness: 0, multiplier: 1, stake: 0, hint: 0, restate: 0, capFactor, total, lines: [`+${X.TRY} tried`, reason, `= +${total} XP`] };
}

/** Sketch: +15 for a genuine take, +5 more when the AI built on it. */
export function sketchXp(onTrack: boolean): number {
  return X.SKETCH_TRY + (onTrack ? X.SKETCH_ON_TRACK_BONUS : 0);
}

/** A penalty after the daily floor: never takes today's net XP below zero. */
export function applyFloor(cost: number, todayEarned: number, todayPenalties: number): number {
  return Math.min(cost, Math.max(0, todayEarned - todayPenalties));
}
