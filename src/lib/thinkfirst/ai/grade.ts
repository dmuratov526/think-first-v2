/** Server-side grade handling: clamp, round to 5, hedge cap, numeric rules, verdict recompute (Section 17.2). */
import { TF } from "../config";
import type { AnswerType, GradeResult } from "../types";
import { normalizeScore, verdictFor } from "../xp";
import type { GradeOutput } from "./schemas";

/** A guess that lists alternatives ("Sydney or Canberra", "maybe 5, maybe 7"). */
export function looksHedged(guess: string): boolean {
  const g = guess.replace(/\bor (so|more|less|two|longer|shorter)\b/gi, "");
  if (/\beither\b/i.test(g) || /\bmaybe\b.*\bmaybe\b/i.test(g)) return true;
  if (/[\p{L}\p{N}]+\s+or\s+[\p{L}\p{N}]+/iu.test(g)) return true;
  return /[\p{L}]\s*\/\s*[\p{L}]/u.test(g);
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

export function firstNumber(text: string): number | null {
  const m = text.match(/-?\d+(?:[.,]\d+)?/);
  if (m) return Number(m[0].replace(",", "."));
  const w = text.toLowerCase().match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/);
  return w ? WORD_NUM[w[1]] : null;
}

/** Exact 100, within 5% 85, within 15% 60, else 20. An optional band counts as within 5%. */
export function numericScore(guess: string, value: number, band?: [number, number]): number | null {
  const n = firstNumber(guess);
  if (n === null) return null;
  const N = TF.grade.NUMERIC;
  if (n === value) return N.EXACT;
  if (band && n >= band[0] && n <= band[1]) return N.WITHIN_5PCT;
  const off = Math.abs(n - value) / Math.abs(value || 1);
  if (off <= 0.05) return N.WITHIN_5PCT;
  if (off <= 0.15) return N.WITHIN_15PCT;
  return 20;
}

/** Turn raw grader output into a trusted GradeResult. */
export function finalizeGrade(raw: GradeOutput, opts: { guess: string; answerType?: AnswerType }): GradeResult {
  const subjective = opts.answerType === "subjective" || raw.verdict === "subjective";
  let agreement = normalizeScore(raw.agreement);
  const hedged = raw.hedged || looksHedged(opts.guess);
  if (hedged) agreement = Math.min(agreement, TF.grade.HEDGE_CAP);
  if (!raw.is_attempt) agreement = 0;
  return {
    is_attempt: raw.is_attempt,
    agreement,
    verdict: subjective ? "subjective" : verdictFor(agreement),
    key_point: raw.key_point.slice(0, 160),
    missing: raw.missing.slice(0, 160),
    feedback: raw.feedback.slice(0, 200),
    hedged,
    reference_doubt: raw.reference_doubt,
  };
}

/** A suspicious grade: 95+ on an exact answer that shares no word with the key point. Re-grade once. */
export function isAnomaly(g: GradeResult, guess: string, answerType?: AnswerType): boolean {
  if (answerType !== "exact" || g.agreement < 95 || !g.key_point) return false;
  const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
  const kp = words(g.key_point);
  for (const w of words(guess)) if (kp.has(w)) return false;
  return firstNumber(guess) === null || firstNumber(g.key_point) !== firstNumber(guess);
}
