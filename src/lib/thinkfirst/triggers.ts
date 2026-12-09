import { TF } from "./config";
import type { CardShown, Route } from "./types";
import { HOUR, MINUTE, minutesOfDay, parseHHMM } from "./time";

const T = TF.triggers;

/**
 * A chat is ready for a card when it has had none yet (so the first real question in every new chat gets one)
 * or its last card was at least 5 minutes ago. Greetings never show a card, so they never start the clock.
 */
export function chatReady(chatCardAt: number | null, now: number): boolean {
  return chatCardAt === null || now - chatCardAt >= T.CHAT_GAP_MIN * MINUTE;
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
  /** When this chat last showed a card, or null for none. */
  chatCardAt: number | null;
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
  if (!chatReady(g.chatCardAt, g.now)) return { ok: false, reason: "too soon in this chat" };
  if (g.cardsToday >= dailyCap(g.backoffUntil, g.now)) return { ok: false, reason: "daily cap" };
  return { ok: true };
}

/** The small "Guess first?" chip in an existing chat on the same topic. */
export function canShowChip(opts: { route: Route; guessability: number; paused: boolean; cardsEnabled: boolean; onboardingDone: boolean }): boolean {
  return opts.cardsEnabled && opts.onboardingDone && !opts.paused && opts.route === "guess" && opts.guessability >= T.CHIP_MIN_GUESSABILITY;
}
