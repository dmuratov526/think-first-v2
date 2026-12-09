import { TF } from "./config";
import { HOUR, nextMidnight } from "./time";

const S = TF.skips;

export type SkipState = { count: number; lastSkipAt: number | null };
export type SkipKind = "guess" | "sketch" | "chip" | "catchup";

export type SkipContext = {
  kind: SkipKind;
  grace: boolean; // inside the first GRACE_DAYS local days
  paused: boolean;
};

export type SkipOutcome = { state: SkipState; cost: number; offerPause: boolean; free: boolean };

/** Ladder position after `count` skips in the window: further skips stay at the top rung. */
export function costForCount(count: number): number {
  return S.LADDER[Math.min(count, S.LADDER.length) - 1];
}

/** True when the pause sheet should open after this many skips in the window. */
export function shouldOfferPause(count: number): boolean {
  const first: number = S.LADDER.length;
  return count === first || (count > first && (count - first) % S.REOFFER_EVERY_N_SKIPS === 0);
}

/** The cost of the next Guess-card skip, for the "Skip costs 2 XP" line. */
export function nextSkipCost(state: SkipState, now: number, ctx: Omit<SkipContext, "kind">): number {
  if (ctx.grace || ctx.paused) return 0;
  const count = state.lastSkipAt !== null && now - state.lastSkipAt <= S.WINDOW_HOURS * HOUR ? state.count : 0;
  return costForCount(count + 1);
}

/** Only Guess-card skips cost and climb the ladder. Grace days, pauses, Sketch cards, chips and catch-up are free. */
export function onSkip(state: SkipState, now: number, ctx: SkipContext): SkipOutcome {
  if (ctx.kind !== "guess" || ctx.grace || ctx.paused) return { state, cost: 0, offerPause: false, free: true };
  let count = state.lastSkipAt !== null && now - state.lastSkipAt <= S.WINDOW_HOURS * HOUR ? state.count : 0;
  count += 1;
  return { state: { count, lastSkipAt: now }, cost: costForCount(count), offerPause: shouldOfferPause(count), free: false };
}

/** A genuine try resets the ladder. */
export function onGenuineTry(state: SkipState): SkipState {
  return { ...state, count: 0 };
}

export type PauseDuration = "1h" | "2h" | "tomorrow";

export function pauseEnd(now: number, duration: PauseDuration): number {
  if (duration === "1h") return now + HOUR;
  if (duration === "2h") return now + 2 * HOUR;
  return nextMidnight(now);
}

/** Accepting the pause offer: costs PAUSE_COST, resets the ladder. */
export function acceptPause(now: number, duration: PauseDuration): { until: number; cost: number; skips: SkipState } {
  return { until: pauseEnd(now, duration), cost: S.PAUSE_COST, skips: { count: 0, lastSkipAt: null } };
}

/** A self-started Rush Pass: the first one each local day is free, later ones cost PAUSE_COST. */
export function rushPassCost(freeUsedToday: boolean): number {
  return freeUsedToday ? S.PAUSE_COST : 0;
}
