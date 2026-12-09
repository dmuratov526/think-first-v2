/**
 * The Think First store: state in memory, saved to localStorage under a versioned key, with a one-time migration
 * from the earlier `think-first-v4` save (left untouched). Components read it through `useTF()` and change it with
 * `dispatch(fn)`, where `fn` is a pure transition from `actions.ts`. Other tabs stay in step through `storage` events.
 */
import { useSyncExternalStore } from "react";
import { emptyState, sync, type Note, type Result } from "./actions";
import { appendEvents, makeEvent } from "./events";
import { levelFor } from "./levels";
import { emptyDay } from "./streak";
import { addDays, clock, localDate } from "./time";
import { normalizeScore, verdictFor } from "./xp";
import type { AttemptRecord, Confidence, TFState } from "./types";

export const STORE_KEY = "think-first-tf-v1";
export const LEGACY_KEY = "think-first-v4";
export const CHAT_KEY = "think-first-chats-v2";

// ───────── migration from think-first-v4 ─────────

type LegacyGuess = {
  id: string; question: string; guess: string; match: number | null; at: string;
  confidence?: 1 | 2 | 3 | 4 | 5 | null; sure?: boolean | null; solo?: boolean; choice?: boolean; xp?: number;
};
type LegacySaved = { guesses?: LegacyGuess[]; skips?: { id: string; question: string; at: string; resolved: boolean }[]; passes?: number; passDays?: string[] };

function legacyConfidence(g: LegacyGuess): Confidence | null {
  const c = g.confidence ?? (g.sure === true ? 5 : g.sure === false ? 1 : null);
  if (c === null || c === undefined) return null;
  return c <= 2 ? "not_sure" : c === 3 ? "pretty_sure" : "certain";
}

/** The old streak rule: days with 3 guesses or a pause pass, in a row, ending today or yesterday. */
function legacyStreak(old: LegacySaved, now: number): { n: number; includesToday: boolean } {
  const per = new Map<string, number>();
  for (const g of old.guesses ?? []) {
    const k = localDate(new Date(g.at).getTime());
    per.set(k, (per.get(k) ?? 0) + 1);
  }
  const counted = new Set<string>();
  for (const [k, n] of per) if (n >= 3) counted.add(k);
  for (const d of old.passDays ?? []) {
    // passDays used "YYYY-M-D"; normalise to YYYY-MM-DD.
    const [y, m, dd] = d.split("-").map(Number);
    if (y && m && dd) counted.add(`${y}-${String(m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`);
  }
  const cursor = new Date(now);
  const includesToday = counted.has(localDate(cursor.getTime()));
  if (!includesToday) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (counted.has(localDate(cursor.getTime()))) {
    n += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { n, includesToday };
}

export function migrateLegacy(old: LegacySaved, now: number): TFState {
  let s = emptyState(now);
  const guesses = [...(old.guesses ?? [])].filter((g) => !g.solo).sort((a, b) => (a.at < b.at ? 1 : -1));
  const attempts: AttemptRecord[] = guesses.map((g) => {
    const ts = new Date(g.at).getTime();
    const subjective = !!g.choice;
    const agreement = g.match === null ? null : normalizeScore(g.match);
    const xp = typeof g.xp === "number" ? g.xp : 5;
    return {
      id: `legacy-${g.id}`, threadId: "legacy", messageId: "legacy", question: g.question, guess: g.guess,
      confidence: subjective ? null : legacyConfidence(g), usedHint: false, pasted: false,
      ...(agreement !== null
        ? { grade: { is_attempt: true, agreement, verdict: subjective ? "subjective" : verdictFor(agreement), key_point: "", missing: "", feedback: "", hedged: false, reference_doubt: false } }
        : {}),
      ts, localDate: localDate(ts), category: "other", answerType: subjective ? "subjective" : "short", kind: "guess", awarded: xp,
    } as AttemptRecord;
  });
  const days: TFState["days"] = {};
  for (const a of attempts) {
    const d = days[a.localDate] ?? emptyDay(a.localDate);
    days[a.localDate] = { ...d, tries: d.tries + 1, earned: d.earned + a.awarded, net: d.net + a.awarded, assistantOpened: true, streakCredit: true, graded: d.graded + (a.grade ? 1 : 0) };
  }
  const total = attempts.reduce((sum, a) => sum + a.awarded, 0);
  const oldLevel = Math.floor(total / 100) + 1;
  const today = localDate(now);
  const legacy = legacyStreak(old, now);
  // Under the new rule one try is enough, so a try today adds today when the old rule had not counted it yet.
  const run = legacy.n + (days[today]?.tries && !legacy.includesToday ? 1 : 0);
  const earliest = attempts.at(-1)?.localDate ?? today;
  s = {
    ...s,
    installedOn: earliest < today ? earliest : today,
    attempts,
    days,
    xp: { total, levelMax: Math.max(oldLevel, levelFor(total)) },
    // The migrated streak already counts every credited day, so past days are closed without recounting them.
    streak: { ...s.streak, current: run, best: run, freezes: Math.min(2, old.passes ?? 0), closedThrough: addDays(today, -1) },
    catchUps: (old.skips ?? []).filter((k) => !k.resolved).map((k) => ({ id: `legacy-${k.id}`, question: k.question, answer: "", category: "other", firstSeen: localDate(new Date(k.at).getTime()) })),
  };
  return { ...s, events: appendEvents([], [makeEvent("migrated", now, { guesses: attempts.length, streak: run })]) };
}

// ───────── load and save ─────────

function read(): TFState {
  const now = clock.now();
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TFState;
      if (parsed && parsed.v === 1) return { ...emptyState(now), ...parsed, settings: { ...emptyState(now).settings, ...parsed.settings } };
    }
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) return migrateLegacy(JSON.parse(legacy) as LegacySaved, now);
  } catch {
    // A broken save starts fresh rather than crashing the app.
  }
  return emptyState(now);
}

function write(s: TFState) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    // Storage can be full or unavailable in a private window. The app keeps working for the session.
  }
}

// ───────── the singleton ─────────

let state: TFState | null = null;
const listeners = new Set<() => void>();
const noteListeners = new Set<(n: Note[]) => void>();

function ensure(): TFState {
  if (state) return state;
  const loaded = read();
  state = sync(loaded, clock.now()).state;
  write(state);
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== STORE_KEY || !e.newValue) return;
      try {
        state = JSON.parse(e.newValue) as TFState;
        listeners.forEach((l) => l());
      } catch {
        // Ignore a half-written value from another tab.
      }
    });
  }
  return state;
}

export function getState(): TFState {
  return ensure();
}

/** Apply a transition. It gets the current state and the clock's now, and returns a state or a Result with notes. */
export function dispatch(fn: (s: TFState, now: number) => TFState | Result): Note[] {
  const out = fn(ensure(), clock.now());
  const next = "state" in out && "notes" in out ? out.state : (out as TFState);
  const notes = "state" in out && "notes" in out ? out.notes : [];
  state = next;
  write(next);
  listeners.forEach((l) => l());
  if (notes.length) noteListeners.forEach((l) => l(notes));
  return notes;
}

/** Replace the whole state (reset, demo seeds). */
export function replaceState(next: TFState) {
  state = next;
  write(next);
  listeners.forEach((l) => l());
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function onNotes(fn: (n: Note[]) => void) {
  noteListeners.add(fn);
  return () => {
    noteListeners.delete(fn);
  };
}

const serverState = () => null;

/** The current state, or null during server render and hydration. */
export function useTF(): TFState | null {
  return useSyncExternalStore(subscribe, () => ensure(), serverState);
}

/** Export everything on the device as JSON (Settings, Export my data). */
export function exportData(): string {
  let chats: unknown = null;
  try {
    chats = JSON.parse(window.localStorage.getItem(CHAT_KEY) ?? "null");
  } catch {
    chats = null;
  }
  return JSON.stringify({ thinkFirst: ensure(), chats }, null, 2);
}

/** Delete everything Think First keeps on this device. */
export function deleteEverything() {
  try {
    window.localStorage.removeItem(STORE_KEY);
    window.localStorage.removeItem(CHAT_KEY);
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Nothing else to do.
  }
  replaceState(emptyState(clock.now()));
}
