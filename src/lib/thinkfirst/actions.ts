/**
 * Pure state transitions. Each takes the state and `now` (ms) and returns the next state plus notes for the UI
 * (toasts and celebrations). No React, no storage, no network.
 */
import { TF } from "./config";
import { appendEvents, makeEvent } from "./events";
import { activity as simActivity, friendDay, friendTriesInWeek, mostActive, newQuest, NUDGE_PRESETS, SEED_FRIENDS } from "./friends/sim";
import { levelFor } from "./levels";
import * as skipsEngine from "./skips";
import { addFreeze, canRepair, closeOut, creditToday, emptyDay, EMPTY_STREAK, repair, type StreakNote } from "./streak";
import { normalizeText } from "./triage/localFilter";
import { addDays, clockTime, daysBetween, DAY, HOUR, localDate, minutesOfDay, startOfDate, uid, weekStart } from "./time";
import { applyFloor, guessXp, historyFor, sketchXp, tryOnlyXp } from "./xp";
import type {
  AnswerType, AttemptRecord, CatchUpCard, Confidence, DayRecord, EventType, GradeResult, Settings, TFEvent, TFState,
} from "./types";

export type Note = { text: string; celebrate?: boolean };
export type Result = { state: TFState; notes: Note[] };

export const DEFAULT_SETTINGS: Settings = {
  cardsEnabled: true,
  dailyGoal: TF.goal.DEFAULT,
  reminderTime: TF.reminders.DEFAULT_TIME,
  remindersOn: true,
  quietHours: { on: false, from: "22:00", to: "07:00" },
  confidenceControl: true,
  noTimers: false,
  mutedCategories: [],
  showOnBoards: true,
  nudgesMuted: false,
  legacyGuessOnEveryMessage: false,
  forceDemo: false,
};

export function emptyState(now: number): TFState {
  const today = localDate(now);
  return {
    v: 1,
    installedOn: today,
    onboarding: { done: false, age13: false },
    settings: { ...DEFAULT_SETTINGS },
    xp: { total: 0, levelMax: 1 },
    days: {},
    streak: { ...EMPTY_STREAK },
    skips: { count: 0, lastSkipAt: null },
    pause: null,
    attempts: [],
    eligible: [],
    catchUps: [],
    cards: [],
    lastCardAt: null,
    backoffUntil: null,
    sketches: [],
    checkins: [],
    recapSeen: [],
    friends: SEED_FRIENDS.map((f) => ({ ...f })),
    friendStreakIds: ["f-sam", "f-maya", "f-priya"],
    friendStreakStart: { "f-sam": addDays(today, -30), "f-maya": addDays(today, -30), "f-priya": addDays(today, -30) },
    nudgesSent: {},
    nudgesReceived: {},
    lastNudgeAt: null,
    highFives: [],
    quest: null,
    questFriendId: null,
    questsCompleted: [],
    reminderShownOn: null,
    calendar: [],
    warmupReminderShown: [],
    events: [],
  };
}

// ───────── helpers ─────────

export const today = (now: number) => localDate(now);

export function dayOf(s: TFState, date: string): DayRecord {
  return s.days[date] ?? emptyDay(date);
}

function setDay(s: TFState, day: DayRecord): TFState {
  return { ...s, days: { ...s.days, [day.localDate]: { ...day, net: day.earned - day.penalties } } };
}

function log(s: TFState, now: number, type: EventType, data?: Record<string, unknown>, id?: string): TFState {
  return { ...s, events: appendEvents(s.events, [makeEvent(type, now, data, id)]) };
}

export function isPaused(s: TFState, now: number): boolean {
  return !!s.pause && now < s.pause.until;
}

export function inGrace(s: TFState, now: number): boolean {
  return daysBetween(s.installedOn, today(now)) < TF.skips.GRACE_DAYS;
}

/** Add XP to today and the total. Levels never drop: the highest level reached is kept. */
function earn(s: TFState, now: number, amount: number, reason: string, notes: Note[]): TFState {
  if (amount <= 0) return s;
  const d = dayOf(s, today(now));
  const before = Math.max(s.xp.levelMax, levelFor(s.xp.total));
  const total = s.xp.total + amount;
  const after = Math.max(before, levelFor(total));
  let next = setDay({ ...s, xp: { total, levelMax: after } }, { ...d, earned: d.earned + amount });
  next = log(next, now, "xp", { amount, reason });
  if (after > before) notes.push({ text: `Level ${after}!`, celebrate: true });
  return next;
}

/** Take a penalty after the daily floor: today's net XP never goes below zero. Returns what was actually taken. */
function penalize(s: TFState, now: number, cost: number, reason: string): { state: TFState; applied: number } {
  const d = dayOf(s, today(now));
  const applied = applyFloor(cost, d.earned, d.penalties);
  if (applied <= 0) return { state: s, applied: 0 };
  let next = setDay({ ...s, xp: { ...s.xp, total: s.xp.total - applied } }, { ...d, penalties: d.penalties + applied });
  next = log(next, now, "xp", { amount: -applied, reason });
  return { state: next, applied };
}

function streakNotes(notes: StreakNote[], out: Note[]) {
  for (const n of notes) {
    if (n.type === "milestone") out.push({ text: `${n.n} days of thinking first!`, celebrate: true });
    if (n.type === "freeze_used") out.push({ text: `A freeze kept your ${n.streak}-day streak safe.` });
    if (n.type === "freeze_earned") out.push({ text: "You earned a streak freeze." });
    if (n.type === "broken") out.push({ text: `Day 1 of a new streak, best: ${n.best} days` });
  }
}

function streakEvents(s: TFState, now: number, notes: StreakNote[]): TFState {
  let next = s;
  for (const n of notes) {
    if (n.type === "freeze_earned") next = log(next, now, "freeze_earned", { date: n.date });
    if (n.type === "freeze_used") next = log(next, now, "freeze_used", { date: n.date });
    if (n.type === "milestone") next = log(next, now, "milestone", { n: n.n });
  }
  return next;
}

/** Close out past days and roll weekly state. Safe to call often. */
export function sync(s: TFState, now: number): Result {
  const notes: Note[] = [];
  const t = today(now);
  let next = s;
  if (next.streak.closedThrough !== addDays(t, -1)) {
    const r = closeOut(next.streak, next.days, t, next.installedOn);
    next = streakEvents({ ...next, streak: r.streak, days: r.days }, now, r.notes);
    streakNotes(r.notes, notes);
  }
  if (next.pause && now >= next.pause.until) next = { ...next, pause: null };
  next = rollQuest(next, now);
  return { state: next, notes };
}

/** A genuine try: counts toward the goal and the streak, resets the skip ladder, moves the Friend Quest. */
function genuineTry(s: TFState, now: number, notes: Note[]): TFState {
  const t = today(now);
  let next = sync(s, now).state;
  let d = dayOf(next, t);
  d = { ...d, tries: d.tries + 1 };
  const credit = creditToday(next.streak, d);
  next = setDay({ ...next, streak: credit.streak, skips: skipsEngine.onGenuineTry(next.skips) }, credit.day);
  next = streakEvents(next, now, credit.notes);
  streakNotes(credit.notes, notes);
  d = dayOf(next, t);
  if (!d.goalHit && d.tries >= next.settings.dailyGoal) {
    next = setDay(next, { ...d, goalHit: true });
    next = log(next, now, "goal_hit", { goal: next.settings.dailyGoal });
    next = earn(next, now, TF.xp.DAILY_GOAL_BONUS, "daily goal", notes);
    notes.push({ text: `Today's goal is done. +${TF.xp.DAILY_GOAL_BONUS} XP`, celebrate: true });
  }
  return checkQuest(next, now, notes);
}

// ───────── Assistant ─────────

export function assistantOpened(s: TFState, now: number): Result {
  const r = sync(s, now);
  const d = dayOf(r.state, today(now));
  if (d.assistantOpened) return r;
  return { state: log(setDay(r.state, { ...d, assistantOpened: true }), now, "assistant_opened"), notes: r.notes };
}

export function cardShown(s: TFState, now: number, cardId: string, kind: "guess" | "sketch"): TFState {
  const next = { ...s, cards: [{ ts: now, skipped: false }, ...s.cards].slice(0, 50), lastCardAt: now };
  return log(next, now, "card_shown", { kind }, cardId);
}

/** Record a guess-eligible question (route guess, card shown or not). */
export function eligibleQuestion(s: TFState, now: number, id: string, category: string, guessedFirst: boolean): TFState {
  if (s.eligible.some((e) => e.id === id)) return s;
  return { ...s, eligible: [{ id, ts: now, localDate: today(now), category, guessedFirst }, ...s.eligible].slice(0, 1000) };
}

function markGuessedFirst(s: TFState, id: string | undefined): TFState {
  if (!id) return s;
  return { ...s, eligible: s.eligible.map((e) => (e.id === id ? { ...e, guessedFirst: true } : e)) };
}

export function isRepeat(s: TFState, question: string, now: number): boolean {
  const q = normalizeText(question);
  return s.attempts.some((a) => normalizeText(a.question) === q && now - a.ts < TF.xp.DUPLICATE_WINDOW_DAYS * DAY);
}

export type GuessInput = {
  id: string;
  threadId: string;
  messageId: string;
  question: string;
  guess: string;
  confidence: Confidence | null;
  usedHint: boolean;
  pasted: boolean;
  grade: GradeResult | null; // null when the answer or grade failed
  category: string;
  answerType: AnswerType;
  kind: "guess" | "warmup";
  answer?: string;
  eligibleId?: string;
};

/** A graded guess (or one whose grade failed: try XP only). Replaying the same id does nothing. */
export function recordGuess(s: TFState, now: number, g: GuessInput): Result & { attempt: AttemptRecord | null } {
  if (s.attempts.some((a) => a.id === g.id)) return { state: s, notes: [], attempt: s.attempts.find((a) => a.id === g.id) ?? null };
  const notes: Note[] = [];
  let next = sync(s, now).state;
  const t = today(now);
  const d = dayOf(next, t);
  const subjective = g.answerType === "subjective" || g.grade?.verdict === "subjective";
  const repeated = isRepeat(next, g.question, now);
  const history = g.confidence ? historyFor(next.attempts, g.confidence) : { n: 0, hits: 0 };
  const xp = g.grade
    ? guessXp({ score: g.grade.agreement, confidence: subjective ? null : g.confidence, history, usedHint: g.usedHint, pasted: g.pasted, repeated, gradedTriesToday: d.graded, subjective })
    : tryOnlyXp("Couldn't check this one", d.graded);
  const attempt: AttemptRecord = {
    id: g.id, threadId: g.threadId, messageId: g.messageId, question: g.question, guess: g.guess,
    confidence: subjective ? null : g.confidence, usedHint: g.usedHint, pasted: g.pasted, ...(g.grade ? { grade: g.grade } : {}), xp,
    ts: now, localDate: t, category: g.category, answerType: subjective ? "subjective" : g.answerType, kind: g.kind,
    awarded: xp.total, ...(g.answer ? { answer: g.answer } : {}),
  };
  next = { ...next, attempts: [attempt, ...next.attempts].slice(0, 1000) };
  if (g.grade) next = setDay(next, { ...dayOf(next, t), graded: dayOf(next, t).graded + 1 });
  next = markGuessedFirst(next, g.eligibleId);
  next = log(next, now, "guess_submitted", { kind: g.kind, confidence: g.confidence, usedHint: g.usedHint, pasted: g.pasted }, `${g.id}:submitted`);
  if (g.grade) next = log(next, now, "graded", { agreement: g.grade.agreement, verdict: g.grade.verdict }, `${g.id}:graded`);
  if (g.kind === "warmup") next = log(next, now, "warmup_answered", { agreement: g.grade?.agreement ?? null }, `${g.id}:warmup`);
  next = earn(next, now, xp.total, g.kind === "warmup" ? "warm-up answer" : "guess", notes);
  next = genuineTry(next, now, notes);
  return { state: next, notes, attempt: next.attempts.find((a) => a.id === g.id) ?? attempt };
}

export function attemptById(s: TFState, id: string): AttemptRecord | undefined {
  return s.attempts.find((a) => a.id === id);
}

function patchAttempt(s: TFState, id: string, fn: (a: AttemptRecord) => AttemptRecord): TFState {
  return { ...s, attempts: s.attempts.map((a) => (a.id === id ? fn(a) : a)) };
}

/** "Say the right answer in your own words": +5 once, only after Not quite. */
export function restated(s: TFState, now: number, id: string): Result {
  const a = attemptById(s, id);
  if (!a || a.restated || a.grade?.verdict !== "not_quite") return { state: s, notes: [] };
  const notes: Note[] = [];
  const bonus = TF.xp.RESTATE_BONUS;
  let next = patchAttempt(s, id, (x) => ({
    ...x,
    restated: true,
    awarded: x.awarded + bonus,
    xp: x.xp ? { ...x.xp, restate: bonus, total: x.xp.total + bonus, lines: [...x.xp.lines.slice(0, -1), `+${bonus} said it right`, `= +${x.xp.total + bonus} XP`] } : x.xp,
  }));
  next = log(next, now, "restated", undefined, `${id}:restated`);
  next = earn(next, now, bonus, "restated", notes);
  return { state: next, notes };
}

export function hintUsed(s: TFState, now: number, cardId: string): TFState {
  return log(s, now, "hint_used", undefined, `${cardId}:hint`);
}

export function canDispute(s: TFState, now: number): boolean {
  return dayOf(s, today(now)).disputes < 3;
}

export function disputeSubmitted(s: TFState, now: number, id: string): TFState {
  const a = attemptById(s, id);
  if (!a || a.disputed) return s;
  const d = dayOf(s, today(now));
  let next = setDay(s, { ...d, disputes: d.disputes + 1 });
  next = patchAttempt(next, id, (x) => ({ ...x, disputed: "pending" }));
  return log(next, now, "dispute_submitted", undefined, `${id}:dispute`);
}

/** Upheld: re-score at agreement 100 with the original confidence and award the difference. */
export function disputeResolved(s: TFState, now: number, id: string, upheld: boolean): Result & { gained: number } {
  const a = attemptById(s, id);
  if (!a || a.disputed !== "pending") return { state: s, notes: [], gained: 0 };
  const notes: Note[] = [];
  let next = s;
  let gained = 0;
  if (upheld && a.grade) {
    const others = next.attempts.filter((x) => x.id !== id && x.ts < a.ts);
    const history = a.confidence ? historyFor(others, a.confidence) : { n: 0, hits: 0 };
    const capped = a.xp ? a.xp.capFactor !== 1 : false;
    const xp = guessXp({ score: 100, confidence: a.confidence, history, usedHint: a.usedHint, pasted: a.pasted, gradedTriesToday: capped ? TF.xp.DAILY_SOFT_CAP_TRIES : 0, restated: false });
    gained = Math.max(0, xp.total - a.awarded);
    const grade: GradeResult = { ...a.grade, agreement: 100, verdict: "right" };
    next = patchAttempt(next, id, (x) => ({ ...x, grade, xp, awarded: x.awarded + gained, disputed: "upheld" }));
    next = earn(next, now, gained, "dispute upheld", notes);
  } else {
    next = patchAttempt(next, id, (x) => ({ ...x, disputed: upheld ? "upheld" : "rejected" }));
  }
  return { state: log(next, now, "dispute_resolved", { upheld, gained }, `${id}:dispute_resolved`), notes, gained };
}

export function subjectivePick(s: TFState, id: string, pick: "mine" | "ai" | "mix"): TFState {
  return patchAttempt(s, id, (x) => ({ ...x, pick }));
}

export type SkipInput = { cardId: string; kind: skipsEngine.SkipKind; fromCard: boolean };

/** A skip. Only Guess-card skips cost (Section 10). Marks the proactive card as skipped for backoff. */
export function skip(s: TFState, now: number, i: SkipInput): Result & { cost: number; applied: number; offerPause: boolean } {
  let next = sync(s, now).state;
  const out = skipsEngine.onSkip(next.skips, now, { kind: i.kind, grace: inGrace(next, now), paused: isPaused(next, now) });
  next = { ...next, skips: out.state };
  if (i.fromCard && next.cards[0]) next = { ...next, cards: [{ ...next.cards[0], skipped: true }, ...next.cards.slice(1)] };
  let applied = 0;
  if (out.cost > 0) {
    const p = penalize(next, now, out.cost, "skip");
    next = p.state;
    applied = p.applied;
  }
  next = log(next, now, "skip", { kind: i.kind, cost: out.cost, applied }, `${i.cardId}:skip`);
  // Backoff: more than 70% of the last 10 cards skipped halves the daily cap for 24 hours.
  if (shouldBackOffNow(next)) next = { ...next, backoffUntil: now + TF.triggers.BACKOFF_HOURS * HOUR };
  return { state: next, notes: [], cost: out.cost, applied, offerPause: out.offerPause };
}

function shouldBackOffNow(s: TFState): boolean {
  const last = s.cards.slice(0, TF.triggers.BACKOFF_LOOKBACK);
  return last.length >= TF.triggers.BACKOFF_LOOKBACK && last.filter((c) => c.skipped).length / last.length > TF.triggers.BACKOFF_SKIP_RATE;
}

export function skipCopy(cost: number, applied: number): string {
  if (cost === 0) return "Skipped. Skips are free today.";
  if (applied === 0) return "Skipped. No XP lost.";
  if (cost <= 2) return `Skipped (−${applied}). No stress.`;
  if (cost <= 4) return `Skipped (−${applied}).`;
  return `Skipped (−${applied}). Busy day?`;
}

/** Accept the pause offer: −10 after the floor, quiet for the chosen time. */
export function acceptPauseOffer(s: TFState, now: number, duration: skipsEngine.PauseDuration): Result & { applied: number } {
  const out = skipsEngine.acceptPause(now, duration);
  const p = penalize({ ...s, skips: out.skips }, now, out.cost, "pause");
  const next = log({ ...p.state, pause: { until: out.until, kind: "offer" } }, now, "pause_started", { duration, cost: out.cost, applied: p.applied });
  return { state: next, notes: [{ text: `Quiet until ${clockTime(out.until)}.` }], applied: p.applied };
}

export function declinePauseOffer(s: TFState, now: number): TFState {
  return log(s, now, "pause_offer_declined");
}

/** A self-started Rush Pass: the first one each local day is free, later ones cost 10. */
export function startRush(s: TFState, now: number, duration: skipsEngine.PauseDuration): Result & { cost: number; applied: number } {
  let next = sync(s, now).state;
  const d = dayOf(next, today(now));
  const cost = skipsEngine.rushPassCost(d.freeRushUsed);
  next = setDay(next, { ...d, freeRushUsed: true });
  const p = penalize(next, now, cost, "rush pass");
  const until = skipsEngine.pauseEnd(now, duration);
  next = log({ ...p.state, pause: { until, kind: "rush" }, skips: { count: 0, lastSkipAt: null } }, now, "rush_pass_used", { duration, cost, applied: p.applied });
  return { state: next, notes: [{ text: cost ? `Quiet until ${clockTime(until)}. −${p.applied} XP` : `Quiet until ${clockTime(until)}. Free today.` }], cost, applied: p.applied };
}

export function rushCostNow(s: TFState, now: number): number {
  return skipsEngine.rushPassCost(dayOf(s, today(now)).freeRushUsed);
}

export function resume(s: TFState): TFState {
  return { ...s, pause: null };
}

/** Save a guess-route question asked without guessing, for Warm-up. Silent; duplicates merge. */
export function saveCatchUp(s: TFState, now: number, c: { question: string; answer: string; category: string }): TFState {
  const q = normalizeText(c.question);
  const existing = s.catchUps.find((x) => normalizeText(x.question) === q);
  if (existing) {
    if (!existing.answer && c.answer) return { ...s, catchUps: s.catchUps.map((x) => (x.id === existing.id ? { ...x, answer: c.answer } : x)) };
    return s;
  }
  const card: CatchUpCard = { id: uid(), question: c.question, answer: c.answer, category: c.category, firstSeen: today(now) };
  return log({ ...s, catchUps: [card, ...s.catchUps].slice(0, 300) }, now, "catchup_saved", { category: c.category });
}

/** A Sketch sent with the user's idea: +15 when genuine, and it is a genuine try. */
export function sketchSubmitted(s: TFState, now: number, id: string, genuine: boolean): Result {
  if (s.sketches.some((x) => x.id === id)) return { state: s, notes: [] };
  const notes: Note[] = [];
  let next = log(s, now, "sketch_submitted", { genuine }, `${id}:sketch`);
  if (!genuine) return { state: next, notes };
  next = { ...next, sketches: [{ id, ts: now, localDate: today(now), onTrack: null }, ...next.sketches].slice(0, 300) };
  next = earn(next, now, sketchXp(false), "sketch", notes);
  next = genuineTry(next, now, notes);
  return { state: next, notes };
}

export function sketchOnTrack(s: TFState, now: number, id: string, onTrack: boolean): Result {
  const sk = s.sketches.find((x) => x.id === id);
  if (!sk || sk.onTrack !== null) return { state: s, notes: [] };
  const notes: Note[] = [];
  let next = { ...s, sketches: s.sketches.map((x) => (x.id === id ? { ...x, onTrack } : x)) };
  if (onTrack) {
    next = log(next, now, "sketch_on_track", undefined, `${id}:ontrack`);
    next = earn(next, now, TF.xp.SKETCH_ON_TRACK_BONUS, "sketch on track", notes);
  }
  return { state: next, notes };
}

export function muteCategory(s: TFState, now: number, category: string): TFState {
  if (s.settings.mutedCategories.includes(category)) return s;
  return log({ ...s, settings: { ...s.settings, mutedCategories: [...s.settings.mutedCategories, category] } }, now, "category_muted", { category });
}

// ───────── Warm-up ─────────

export function markCatchUpsUsed(s: TFState, ids: string[], now: number): TFState {
  const t = today(now);
  return { ...s, catchUps: s.catchUps.map((c) => (ids.includes(c.id) ? { ...c, usedInWarmup: t } : c)) };
}

/** Finishing a set: +20, and a repair when the streak broke within 48 hours. */
export function warmupCompleted(s: TFState, now: number, setId: string, answered: number): Result & { repaired: boolean } {
  if (s.events.some((e) => e.id === `${setId}:done`)) return { state: s, notes: [], repaired: false };
  const notes: Note[] = [];
  let next = sync(s, now).state;
  next = log(next, now, "warmup_completed", { answered }, `${setId}:done`);
  next = earn(next, now, TF.xp.WARMUP_FINISH_BONUS, "warm-up finished", notes);
  let repaired = false;
  if (answered >= TF.streak.REPAIR_WARMUP_QUESTIONS) {
    const r = repair(next.streak, next.days, now, today(now));
    if (r.repaired) {
      repaired = true;
      next = log({ ...next, streak: r.streak, days: r.days }, now, "streak_repaired", { streak: r.streak.current });
      notes.push({ text: `Streak repaired: ${r.streak.current} days.`, celebrate: true });
    }
  }
  return { state: next, notes, repaired };
}

export function repairOpen(s: TFState, now: number): boolean {
  return canRepair(s.streak, now, today(now));
}

// ───────── Friends ─────────

/** Average tries per week over the four weeks before this one, or null with no history. */
export function myAvgWeeklyTries(s: TFState, ws: string): number | null {
  let total = 0;
  let any = false;
  for (let w = 1; w <= 4; w += 1) {
    const from = addDays(ws, -7 * w);
    const to = addDays(from, 6);
    const n = s.attempts.filter((a) => a.localDate >= from && a.localDate <= to).length + s.sketches.filter((x) => x.localDate >= from && x.localDate <= to).length;
    if (n > 0) any = true;
    total += n;
  }
  return any ? total / 4 : null;
}

export function questFriend(s: TFState) {
  const picked = s.friends.find((f) => f.id === s.questFriendId && !f.blocked);
  return picked ?? mostActive(s.friends);
}

/** Start this week's quest if the week changed. */
function rollQuest(s: TFState, now: number): TFState {
  const ws = weekStart(today(now));
  if (s.quest?.weekStart === ws) return s;
  const f = questFriend(s);
  if (!f) return { ...s, quest: null };
  return { ...s, quest: newQuest(f, ws, myAvgWeeklyTries(s, ws)) };
}

export function questProgress(s: TFState, now: number): { mine: number; theirs: number; target: number; daysLeft: number; done: boolean; friendName: string | null } {
  const t = today(now);
  const q = s.quest;
  if (!q) return { mine: 0, theirs: 0, target: TF.friends.QUEST_DEFAULT_TARGET, daysLeft: 0, done: false, friendName: null };
  const f = s.friends.find((x) => x.id === q.friendId);
  const mine = s.attempts.filter((a) => a.localDate >= q.weekStart && a.localDate <= t).length + s.sketches.filter((x) => x.localDate >= q.weekStart && x.localDate <= t).length;
  const theirs = f ? friendTriesInWeek(f, q.weekStart, t) : 0;
  return { mine, theirs, target: q.target, daysLeft: Math.max(0, 6 - daysBetween(q.weekStart, t)), done: q.done, friendName: f?.name ?? null };
}

function checkQuest(s: TFState, now: number, notes: Note[]): TFState {
  const next = rollQuest(s, now);
  const q = next.quest;
  if (!q || q.done) return next;
  const p = questProgress(next, now);
  if (p.mine + p.theirs < q.target) return next;
  return completeQuest(next, now, notes);
}

export function completeQuest(s: TFState, now: number, notes: Note[]): TFState {
  const q = s.quest;
  if (!q || q.done) return s;
  const p = questProgress(s, now);
  let next: TFState = { ...s, quest: { ...q, done: true, mine: p.mine, theirs: p.theirs }, questsCompleted: [...s.questsCompleted, q.weekStart] };
  next = log(next, now, "quest_completed", { weekStart: q.weekStart }, `quest:${q.weekStart}`);
  next = earn(next, now, TF.xp.QUEST_BONUS, "friend quest", notes);
  next = { ...next, streak: addFreeze(next.streak) };
  notes.push({ text: `Quest complete! +${TF.xp.QUEST_BONUS} XP and a freeze.`, celebrate: true });
  return next;
}

export function pickQuestFriend(s: TFState, now: number, friendId: string): TFState {
  const ws = weekStart(today(now));
  const f = s.friends.find((x) => x.id === friendId);
  if (!f) return s;
  // Switching friends mid-week restarts this week's quest with the new friend (it can't be done twice).
  const done = s.quest?.weekStart === ws && s.quest.done;
  return { ...s, questFriendId: friendId, quest: done ? s.quest : newQuest(f, ws, myAvgWeeklyTries(s, ws)) };
}

export function canNudge(s: TFState, now: number, friendId: string): boolean {
  return !(s.nudgesSent[today(now)] ?? []).includes(friendId);
}

export function sendNudge(s: TFState, now: number, friendId: string, preset: number): TFState {
  if (!canNudge(s, now, friendId)) return s;
  const t = today(now);
  return log({ ...s, nudgesSent: { ...s.nudgesSent, [t]: [...(s.nudgesSent[t] ?? []), friendId] } }, now, "nudge_sent", { friendId, preset });
}

/** A simulated friend nudges the user: after 18:00, no credit today, at most 3 a day, an hour apart. */
export function maybeReceiveNudge(s: TFState, now: number): Result {
  const t = today(now);
  if (s.settings.nudgesMuted || !s.onboarding.done) return { state: s, notes: [] };
  if (minutesOfDay(now) < 18 * 60 || dayOf(s, t).streakCredit) return { state: s, notes: [] };
  const count = s.nudgesReceived[t] ?? 0;
  if (count >= TF.friends.MAX_NUDGES_RECEIVED_PER_DAY) return { state: s, notes: [] };
  if (s.lastNudgeAt !== null && now - s.lastNudgeAt < HOUR) return { state: s, notes: [] };
  const from = s.friends.find((f) => s.friendStreakIds.includes(f.id) && !f.blocked && friendDay(f, t).credit);
  if (!from) return { state: s, notes: [] };
  const text = NUDGE_PRESETS[count % NUDGE_PRESETS.length];
  const next = log({ ...s, nudgesReceived: { ...s.nudgesReceived, [t]: count + 1 }, lastNudgeAt: now }, now, "nudge_received", { friendId: from.id });
  return { state: next, notes: [{ text: `${from.name}: ${text}` }] };
}

export function highFive(s: TFState, now: number, activityId: string): TFState {
  if (s.highFives.includes(activityId)) return s;
  return log({ ...s, highFives: [...s.highFives, activityId] }, now, "high_five_sent", { activityId });
}

export function addFriendStreak(s: TFState, now: number, friendId: string): TFState {
  if (s.friendStreakIds.includes(friendId) || s.friendStreakIds.length >= TF.friends.MAX_FRIEND_STREAKS) return s;
  return { ...s, friendStreakIds: [...s.friendStreakIds, friendId], friendStreakStart: { ...s.friendStreakStart, [friendId]: today(now) } };
}

export function removeFriend(s: TFState, friendId: string, block: boolean): TFState {
  const friends = block ? s.friends.map((f) => (f.id === friendId ? { ...f, blocked: true } : f)) : s.friends.filter((f) => f.id !== friendId);
  return { ...s, friends, friendStreakIds: s.friendStreakIds.filter((id) => id !== friendId), questFriendId: s.questFriendId === friendId ? null : s.questFriendId };
}

export function addFriend(s: TFState, friendId: string): TFState {
  const seed = SEED_FRIENDS.find((f) => f.id === friendId);
  const existing = s.friends.find((f) => f.id === friendId);
  if (existing) return { ...s, friends: s.friends.map((f) => (f.id === friendId ? { ...f, blocked: false } : f)) };
  return seed ? { ...s, friends: [...s.friends, { ...seed }] } : s;
}

export function friendActivity(s: TFState, now: number) {
  return simActivity(s.friends, today(now));
}

// ───────── Weekly ─────────

export function checkin(s: TFState, now: number, value: number): TFState {
  const ws = weekStart(today(now));
  return log({ ...s, checkins: [{ weekStart: ws, value }, ...s.checkins.filter((c) => c.weekStart !== ws)] }, now, "checkin_answered", { value });
}

/** The recap covers the last full Mon–Sun week, open from Sunday 18:00. Returns that week's Monday or null. */
export function recapDue(s: TFState, now: number): string | null {
  const t = today(now);
  const d = new Date(now);
  const isSundayEvening = d.getDay() === TF.recap.DAY && d.getHours() >= TF.recap.HOUR;
  const ws = isSundayEvening ? weekStart(t) : addDays(weekStart(t), -7);
  if (daysBetween(s.installedOn, addDays(ws, 6)) < 0) return null; // nothing to recap before the first week ends
  if (!isSundayEvening && daysBetween(addDays(ws, 7), t) > 0) return null; // only Sunday evening and Monday
  return s.recapSeen.includes(ws) ? null : ws;
}

export function recapViewed(s: TFState, now: number, ws: string): TFState {
  if (s.recapSeen.includes(ws)) return s;
  return log({ ...s, recapSeen: [...s.recapSeen, ws] }, now, "recap_viewed", { weekStart: ws });
}

// ───────── Settings, onboarding, reminders ─────────

export function updateSettings(s: TFState, now: number, change: Partial<Settings>): TFState {
  return log({ ...s, settings: { ...s.settings, ...change } }, now, "settings_changed", { keys: Object.keys(change) });
}

export function finishOnboarding(s: TFState, now: number, goal: number, age13: boolean): TFState {
  return log({ ...s, onboarding: { done: true, age13 }, settings: { ...s.settings, dailyGoal: goal, showOnBoards: age13 ? s.settings.showOnBoards : false } }, now, "onboarding_done", { goal });
}

/** One reminder a day at the chosen time, only if the Assistant was opened today without a try. */
export function reminderDue(s: TFState, now: number): boolean {
  const t = today(now);
  if (!s.settings.remindersOn || s.reminderShownOn === t || !s.onboarding.done) return false;
  const [h, m] = s.settings.reminderTime.split(":").map(Number);
  if (minutesOfDay(now) < h * 60 + (m || 0)) return false;
  const d = dayOf(s, t);
  return d.assistantOpened && d.tries === 0 && !d.streakCredit;
}

export function reminderShown(s: TFState, now: number): TFState {
  return log({ ...s, reminderShownOn: today(now) }, now, "reminder_shown");
}

/** A Calendar event with "interview" or "quiz" starting within the hour and not yet reminded. */
export function warmupReminder(s: TFState, now: number) {
  return s.calendar.find((e) => /interview|quiz/i.test(e.title) && e.at > now && e.at - now <= HOUR && !s.warmupReminderShown.includes(e.id)) ?? null;
}

/** The sample event in the phone's Calendar app (Section 14.3): an interview tomorrow at 10:00, added once. */
export function seedCalendar(s: TFState, now: number): TFState {
  if (s.calendar.length > 0) return s;
  const at = startOfDate(addDays(today(now), 1)) + 10 * HOUR;
  return { ...s, calendar: [{ id: "cal-interview", title: "Interview with Northwind", at }] };
}

export function markWarmupReminder(s: TFState, id: string): TFState {
  return { ...s, warmupReminderShown: [...s.warmupReminderShown, id] };
}

export function events(s: TFState): TFEvent[] {
  return s.events;
}
