/**
 * Demo triage and grading (Section 18). Right keyword 95, close keyword 65, neither 20, hedge at most 50,
 * fixture-specific wrong answers 10. Unknown questions: heuristic triage and a subjective grade of 50.
 */
import { TF } from "../config";
import { finalizeGrade, looksHedged, numericScore } from "../ai/grade";
import type { GradeResult, TriageResult } from "../types";
import { localFilter, normalizeText } from "../triage/localFilter";
import { verdictFor } from "../xp";
import { findFixture, LEGACY_DEMO, type Fixture } from "./fixtures";

export const DEMO_LATENCY = { triage: 250, firstToken: 600, answer: 1200, grade: 500 };

/** Routes from the fields, as the server does for model output (Section 7.2). */
export function routeFrom(t: Omit<TriageResult, "route" | "source" | "reason">): TriageResult["route"] {
  // A follow-up in the same chat can still be a fresh guessable question ("how do I say hello in French?").
  // Bare follow-ups like "why?" or "shorter" never get here: the local filter keeps them quiet.
  const safe = !t.sensitive && !t.time_sensitive;
  if (safe && t.guessability >= TF.triage.GUESS_MIN_GUESSABILITY && t.difficulty <= TF.triage.GUESS_MAX_DIFFICULTY) return "guess";
  const sketchCat = ["planning", "writing_structure", "coding", "career", "study", "decision"].includes(t.category);
  if (safe && t.difficulty >= TF.triage.SKETCH_MIN_DIFFICULTY && t.answer_type !== "exact" && sketchCat) return "sketch";
  return "quiet";
}

const SKETCHY = /\b(plan|structure|approach|strategy|outline|organi[sz]e|how should i (?:structure|plan|approach|start|organi[sz]e)|how would i (?:approach|build|design))\b/i;
const CHOICE = /\b(or|should i|what should i|which (?:one|is better)|better|prefer|worth (?:it|buying)|what to (?:eat|wear|buy|get|cook|watch))\b/i;
const QUESTION = /^(?:what|how|is|are|does|do|can|which|who|when|where|why|should|would|could|will)\b|\?$/i;

export function demoTriage(message: string, previous?: string | null): TriageResult {
  const local = localFilter(message);
  const isNewTopic = !previous || overlap(message, previous) < 0.3;
  if (local) {
    return { route: "quiet", answer_type: "short", category: "other", difficulty: 1, guessability: 0, sensitive: local.sensitive, time_sensitive: local.time_sensitive, is_followup: local.is_followup, is_new_topic: isNewTopic, reason: local.reason, source: "demo" };
  }
  const f = findFixture(message);
  if (f) {
    const fields = { answer_type: f.answer_type, category: f.category, difficulty: f.difficulty, guessability: f.guessability, sensitive: !!f.sensitive, time_sensitive: !!f.time_sensitive, is_followup: !!f.is_followup, is_new_topic: isNewTopic };
    return { ...fields, route: f.route === "quiet" ? "quiet" : routeFrom(fields), reason: "demo fixture", source: "demo" };
  }
  const sketch = SKETCHY.test(message);
  const choice = CHOICE.test(message);
  const fields = {
    answer_type: (choice || sketch ? "subjective" : "short") as TriageResult["answer_type"],
    category: sketch ? "planning" : choice ? "decision" : "general_knowledge",
    difficulty: (sketch ? 3 : 2) as TriageResult["difficulty"],
    guessability: sketch ? 0.4 : QUESTION.test(message.trim()) ? 0.7 : 0.4,
    sensitive: false,
    time_sensitive: false,
    is_followup: false,
    is_new_topic: isNewTopic,
  };
  return { ...fields, route: routeFrom(fields), reason: "demo heuristic", source: "demo" };
}

function overlap(a: string, b: string): number {
  const wa = new Set(normalizeText(a).split(" ").filter((w) => w.length > 3));
  const wb = new Set(normalizeText(b).split(" ").filter((w) => w.length > 3));
  if (!wa.size) return 0;
  let n = 0;
  for (const w of wa) if (wb.has(w)) n += 1;
  return n / wa.size;
}

function fixtureScore(f: Fixture, guess: string): number {
  const special = f.special?.(guess);
  if (special !== null && special !== undefined) return special;
  if (f.numeric) {
    const n = numericScore(guess, f.numeric.value, f.numeric.exactBand);
    if (n !== null) return n;
  }
  if (f.wrong?.some((r) => r.test(guess)) && !f.right?.some((r) => r.test(guess))) return 10;
  if (f.rightAll?.every((r) => r.test(guess))) return 95;
  if (f.right?.some((r) => r.test(guess))) return 95;
  if (f.close?.some((r) => r.test(guess))) return 65;
  if (f.rightAll?.some((r) => r.test(guess))) return 65;
  return 20;
}

/** Word overlap with a known answer, for the earlier sample questions. */
function overlapScore(guess: string, answer: string): number {
  const stop = new Set(["the", "a", "an", "to", "of", "and", "or", "it", "is", "in", "for", "on", "then", "that", "this", "with", "you", "your", "i", "so", "if", "about"]);
  const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9$%. ]/g, " ").split(/\s+/).map((w) => w.replace(/\.$/, "")).filter((w) => w.length > 1 && !stop.has(w)));
  const g = words(guess);
  const a = words(answer);
  if (!g.size) return 0;
  let shared = 0;
  for (const w of g) if (a.has(w)) shared += 1;
  return Math.min(100, Math.round((shared / g.size) * 100) + 10);
}

export function demoGrade(question: string, guess: string, reference: string, answerType?: TriageResult["answer_type"]): GradeResult {
  const f = findFixture(question);
  const hedged = looksHedged(guess);
  if (f && f.route === "guess") {
    const agreement = fixtureScore(f, guess);
    const verdict = verdictFor(agreement);
    return finalizeGrade(
      { is_attempt: true, agreement, verdict, key_point: f.keyPoint, missing: verdict === "right" ? "" : f.keyPoint, feedback: verdict === "right" ? "Nice, you had it before the AI did." : "Good try. Now it will stick.", hedged, reference_doubt: false },
      { guess, answerType: f.answer_type },
    );
  }
  const legacy = LEGACY_DEMO.find((d) => d.match.test(question));
  if (legacy && answerType !== "subjective") {
    const agreement = overlapScore(guess, legacy.answer);
    return finalizeGrade({ is_attempt: true, agreement, verdict: verdictFor(agreement), key_point: legacy.answer.split(/[.:]/)[0].slice(0, 80), missing: "", feedback: "Thanks for trying first.", hedged, reference_doubt: false }, { guess, answerType: "short" });
  }
  void reference;
  return finalizeGrade({ is_attempt: true, agreement: 50, verdict: "subjective", key_point: "", missing: "", feedback: "Your call. Compare your take with the AI's.", hedged: false, reference_doubt: false }, { guess, answerType: "subjective" });
}

export function demoHint(question: string): string {
  return findFixture(question)?.hint ?? "Think about what you already know about this. Your first instinct counts.";
}

export function demoOnTrack(question: string | undefined, sketch: string, answer: string): { on_track: boolean; why: string } {
  const f = question ? findFixture(question) : null;
  const keys = f?.onTrack ?? [];
  const hit = keys.find((k) => k.test(sketch) && k.test(answer));
  if (hit) return { on_track: true, why: "The answer builds on your idea." };
  return { on_track: overlapScore(sketch, answer) >= 40, why: "Compared your idea with the answer." };
}

export function demoDispute(question: string, guess: string, reference: string): { upheld: boolean; reason: string } {
  const g = demoGrade(question, guess, reference);
  return g.agreement >= 50 && g.verdict !== "subjective"
    ? { upheld: true, reason: "Your answer says the same thing in other words." }
    : { upheld: false, reason: "The reference answer still holds for this question." };
}
