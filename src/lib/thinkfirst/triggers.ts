import { TF } from "./config";
import type { CardShown, Route } from "./types";
import { HOUR, MINUTE, minutesOfDay, parseHHMM } from "./time";

const T = TF.triggers;

/** A fresh thought: the first user message in a thread, a topic shift, or 30+ idle minutes. */
export function isFreshThought(opts: { isFirstInThread: boolean; isNewTopic: boolean; lastMessageAt: number | null; now: number }): boolean {
  if (opts.isFirstInThread) return true;
  if (opts.isNewTopic) return true;
  return opts.lastMessageAt !== null && opts.now - opts.lastMessageAt >= T.IDLE_NEW_THOUGHT_MIN * MINUTE;
}

/** True when more than 70% of the last 10 cards were skipped. */
export function shouldBackOff(cards: CardShown[]): boolean {
  const last = cards.slice(0, T.BACKOFF_LOOKBACK);
  if (last.length < T.BACKOFF_LOOKBACK) return false;
  return last.filter((c) => c.skipped).length / last.length > T.BACKOFF_SKIP_RATE;
}

export function dailyCap(backoffUntil: number | null, now: number): number {
  return backoffUntil !== null && now < backoffUntil ? Math.floor(T.MAX_CARDS_PER_DAY * T.BACKOFF_FACTOR) : T.MAX_CARDS_PER_DAY;
}

export function backoffEnd(now: number): number {
  return now + T.BACKOFF_HOURS * HOUR;
}

/** Inside quiet hours. A window like 22:00–07:00 wraps past midnight. */
export function inQuietHours(q: { on: boolean; from: string; to: string }, now: number): boolean {
  if (!q.on) return false;
  const m = minutesOfDay(now);
  const from = parseHHMM(q.from);
  const to = parseHHMM(q.to);
  if (from === to) return false;
  return from < to ? m >= from && m < to : m >= from || m < to;
}

export type CardGate = {
  cardsEnabled: boolean;
  onboardingDone: boolean;
  paused: boolean;
  quietHours: boolean;
  lastCardAt: number | null;
  cardsToday: number;
  backoffUntil: number | null;
  route: Route;
  now: number;
};

export type CardDecision = { ok: true } | { ok: false; reason: string };

/** Whether a proactive card may show (Section 6). */
export function canShowCard(g: CardGate): CardDecision {
  if (!g.cardsEnabled) return { ok: false, reason: "cards off" };
  if (!g.onboardingDone) return { ok: false, reason: "onboarding" };
  if (g.paused) return { ok: false, reason: "paused" };
  if (g.quietHours) return { ok: false, reason: "quiet hours" };
  if (g.route === "quiet") return { ok: false, reason: "quiet route" };
  if (g.lastCardAt !== null && g.now - g.lastCardAt < T.MIN_GAP_MIN * MINUTE) return { ok: false, reason: "too soon" };
  if (g.cardsToday >= dailyCap(g.backoffUntil, g.now)) return { ok: false, reason: "daily cap" };
  return { ok: true };
}

/** The small "Guess first?" chip in an existing chat on the same topic. */
export function canShowChip(opts: { route: Route; guessability: number; paused: boolean; cardsEnabled: boolean; onboardingDone: boolean }): boolean {
  return opts.cardsEnabled && opts.onboardingDone && !opts.paused && opts.route === "guess" && opts.guessability >= T.CHIP_MIN_GUESSABILITY;
}
