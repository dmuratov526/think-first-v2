/**
 * Warm-up question sets (Section 14.3): catch-up cards first seen at least a day ago, then recent guesses,
 * then the demo fixtures. Pure.
 */
import { TF } from "./config";
import { FIXTURES } from "./demo/fixtures";
import { normalizeText } from "./triage/localFilter";
import { addDays, localDate } from "./time";
import type { AnswerType, TFState } from "./types";

export type WarmupItem = {
  id: string;
  question: string;
  answer: string; // empty for a catch-up card whose answer was never fetched
  category: string;
  answerType: AnswerType;
  hint?: string;
  source: "catchup" | "recent" | "fixture";
};

export const MIXED = "mixed";

export function warmupPool(s: TFState, now: number): WarmupItem[] {
  const cutoff = addDays(localDate(now), -TF.warmup.PREFER_SEEN_DAYS_AGO);
  const seen = new Set<string>();
  const out: WarmupItem[] = [];
  const add = (item: WarmupItem) => {
    const key = normalizeText(item.question);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };
  for (const c of s.catchUps) {
    if (c.usedInWarmup || c.firstSeen > cutoff) continue;
    add({ id: c.id, question: c.question, answer: c.answer, category: c.category, answerType: "short", source: "catchup" });
  }
  for (const a of s.attempts) {
    if (a.answerType === "subjective" || !a.answer) continue;
    add({ id: `recent:${a.id}`, question: a.question, answer: a.answer, category: a.category, answerType: a.answerType, source: "recent" });
  }
  for (const f of FIXTURES) {
    if (f.route !== "guess" || f.answer_type === "subjective" || f.sensitive || f.time_sensitive || f.is_followup) continue;
    add({ id: `fixture:${f.question}`, question: f.question, answer: f.answer, category: f.category, answerType: f.answer_type, hint: f.hint, source: "fixture" });
  }
  return out;
}

/** Categories with how many questions each has, biggest first, after a "Mixed" entry with everything. */
export function warmupTopics(pool: WarmupItem[]): { category: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of pool) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  const topics = [...counts.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  return [{ category: MIXED, count: pool.length }, ...topics];
}

/** Five questions for a topic, in pool order (catch-ups first), topped up from the rest of the pool. */
export function pickSet(pool: WarmupItem[], category: string, n: number = TF.warmup.QUESTIONS): WarmupItem[] {
  const first = category === MIXED ? pool : pool.filter((p) => p.category === category);
  const rest = pool.filter((p) => !first.includes(p));
  return [...first, ...rest].slice(0, n);
}
