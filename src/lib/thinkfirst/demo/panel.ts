/**
 * Demo panel transitions (Section 18). Prototype only: they bend the state so a class demo can show each rule
 * without waiting for the clock. Pure, like the rest of the engine.
 */
import { completeQuest, dayOf, reminderShown, sync, type Note, type Result } from "../actions";
import { appendEvents, makeEvent } from "../events";
import { NUDGE_PRESETS } from "../friends/sim";
import { addDays, localDate } from "../time";
import type { TFState } from "../types";

/** Yesterday becomes a missed day with no freeze left, so the streak breaks and the 48-hour repair opens. */
export function breakStreak(s: TFState, now: number): Result {
  const synced = sync(s, now).state;
  const n = synced.streak.current;
  if (n === 0) return { state: synced, notes: [{ text: "No streak to break yet." }] };
  const y = addDays(localDate(now), -1);
  const day = { ...dayOf(synced, y), tries: 0, streakCredit: false, aiFree: false, frozen: false, assistantOpened: true };
  return {
    state: {
      ...synced,
      days: { ...synced.days, [y]: day },
      streak: { ...synced.streak, current: 0, freezes: 0, brokenOn: y, brokenStreak: n, closedThrough: y },
    },
    notes: [{ text: `Day 1 of a new streak, best: ${synced.streak.best} days` }],
  };
}

export function reminderNow(s: TFState, now: number): Result {
  const n = s.streak.current;
  const text = n > 0 ? `Got a minute? One quick guess keeps your ${n}-day streak.` : "Got a minute? One quick guess starts your streak.";
  return { state: reminderShown(s, now), notes: [{ text }] };
}

export function nudgeNow(s: TFState, now: number): Result {
  const from = s.friends.find((f) => s.friendStreakIds.includes(f.id) && !f.blocked) ?? s.friends.find((f) => !f.blocked);
  if (!from) return { state: s, notes: [{ text: "No friends to nudge you." }] };
  const t = localDate(now);
  const count = s.nudgesReceived[t] ?? 0;
  const state = { ...s, nudgesReceived: { ...s.nudgesReceived, [t]: count + 1 }, lastNudgeAt: now, events: appendEvents(s.events, [makeEvent("nudge_received", now, { friendId: from.id, demo: true })]) };
  return { state, notes: [{ text: `${from.name}: ${NUDGE_PRESETS[count % NUDGE_PRESETS.length]}` }] };
}

export function finishQuest(s: TFState, now: number): Result {
  const notes: Note[] = [];
  const synced = sync(s, now).state;
  if (!synced.quest) return { state: synced, notes: [{ text: "No quest this week." }] };
  if (synced.quest.done) return { state: synced, notes: [{ text: "This week's quest is already done." }] };
  return { state: completeQuest(synced, now, notes), notes };
}
