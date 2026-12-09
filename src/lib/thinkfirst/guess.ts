import { TF } from "./config";
import { normalizeText } from "./triage/localFilter";

const NON_ANSWER = /^(?:idk|i ?dk|i (?:don'?t|don’t|dont) know|no idea|dunno|pass|skip|not sure|nope|\?+|\.+|…|-+)$/i;

function words(s: string): string[] {
  return normalizeText(s).split(" ").filter(Boolean);
}

/** A near-copy of the question: most of the guess's words come straight from it and it adds almost nothing. */
export function isNearCopy(guess: string, question: string): boolean {
  const g = normalizeText(guess);
  const q = normalizeText(question);
  if (!g) return false;
  if (g === q) return true;
  const gw = words(guess);
  if (gw.length < 3) return false;
  const qw = new Set(words(question));
  const shared = gw.filter((w) => qw.has(w)).length;
  return shared / gw.length >= 0.9 && gw.length >= qw.size * 0.7;
}

/** The quality gate (Section 8.1): these count as a skip, never as a try. */
export function isNonAttempt(guess: string, question: string): boolean {
  const t = guess.trim();
  if (t.length < 2) return true;
  if (/^[\p{P}\p{S}\s]+$/u.test(t)) return true;
  if (NON_ANSWER.test(t)) return true;
  return isNearCopy(t, question);
}

/** 40+ characters typed in under 2 seconds counts as pasted. */
export function looksPasted(opts: { pasteEvent: boolean; length: number; typingMs: number | null }): boolean {
  if (opts.pasteEvent) return true;
  return opts.length >= 40 && opts.typingMs !== null && opts.typingMs < 2000;
}

/** A genuine sketch: 6+ words that pass the quality gate. */
export function isGenuineSketch(sketch: string, question: string): boolean {
  return !isNonAttempt(sketch, question) && words(sketch).length >= TF.xp.SKETCH_MIN_WORDS;
}

/** The merged prompt sent with a sketch (Section 17.5). No model call. */
export function mergeSketch(question: string, sketch: string): string {
  return `${question}\n\nBefore you answer, here's my own take: "${sketch.trim()}"\nPlease (1) say in a sentence or two what's strong about my take, (2) point out anything I'm missing\nor getting wrong, then (3) give your full answer, building on my approach where it makes sense.`;
}
