/** Five steps from "Not sure" (1) to "Sure" (5). The slider starts in the middle. */
export type Confidence = 1 | 2 | 3 | 4 | 5;

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  1: "Not sure",
  2: "Slightly unsure",
  3: "Fairly sure",
  4: "Confident",
  5: "Sure",
};

export type Guess = {
  id: string;
  question: string;
  guess: string;
  match: number | null; // 0 to 100, how close the guess was. null when it could not be scored.
  at: string; // ISO date-time
  secondChance?: boolean;
  confidence?: Confidence | null; // how sure the person said they were, 1 to 5
  sure?: boolean | null; // older saves: the two-button version before the slider came back
  solo?: boolean; // decided without asking AI
  choice?: boolean; // a question with no right answer: the person's pick, never scored
  nth: number; // which guess of its day this was, for the daily XP taper
  xp: number;
};

export type Draft = Omit<Guess, "nth" | "xp">;

export type Skip = {
  id: string;
  question: string;
  at: string; // ISO date-time
  resolved: boolean; // guessed later through Second chances
};

export type Saved = {
  guesses: Guess[]; // newest first
  skips: Skip[]; // newest first
  pause: { until: string; kind: "15m" | "today" } | null;
  passes: number; // pause passes in hand, 0 to MAX_PASSES
  passDays: string[]; // day keys kept alive by a pause pass
  nudgedOn: string | null; // day key of the last rush nudge
  guessOffDone: boolean;
};

const KEY = "think-first-v4";
export const EMPTY: Saved = { guesses: [], skips: [], pause: null, passes: 0, passDays: [], nudgedOn: null, guessOffDone: false };

export const DAILY_GOAL = 3;
export const MAX_PASSES = 2;
export const PASS_EVERY = 7; // streak days per pause pass
export const RUSH_SKIPS = 3;
export const RUSH_WINDOW_MS = 10 * 60 * 1000;

export const LEVEL_SIZE = 100;
export const XP = { guess: 5, spotOn: 10, close: 5, calibrated: 5, solo: 15, fullRateGuesses: 10 };

/**
 * XP rewards good thinking, not the number of questions asked:
 * 5 for guessing first, 10 for spot on or 5 for close enough, 5 when the stated confidence matched the result,
 * 15 for deciding without AI. After 10 guesses in a day each next one is worth half the one before.
 */
/** Confidence on the 1 to 5 scale, reading older two-button saves as the ends of the scale. */
export function confidenceOf(g: Pick<Guess, "confidence" | "sure">): Confidence | null {
  if (g.confidence) return g.confidence;
  return g.sure === true ? 5 : g.sure === false ? 1 : null;
}

/** Confidence matched the result: confident or sure (4, 5) and spot on, or unsure (1, 2) and missed. The middle earns nothing either way. */
export function calibrated(g: Pick<Guess, "confidence" | "sure">, match: number): boolean {
  const c = confidenceOf(g);
  return c !== null && ((c >= 4 && match >= 80) || (c <= 2 && match < 50));
}

export function xpFor(g: Pick<Guess, "match" | "confidence" | "sure" | "solo" | "nth">): number {
  let xp: number;
  if (g.solo) xp = XP.solo;
  else {
    xp = XP.guess;
    if (g.match !== null) {
      xp += g.match >= 80 ? XP.spotOn : g.match >= 50 ? XP.close : 0;
      if (calibrated(g, g.match)) xp += XP.calibrated;
    }
  }
  const over = g.nth - XP.fullRateGuesses;
  return over > 0 ? Math.max(1, Math.round(xp * 0.5 ** over)) : xp;
}

export function totalXp(state: Saved): number {
  return state.guesses.reduce((sum, g) => sum + g.xp, 0);
}

export function level(xp: number): { n: number; into: number; size: number } {
  return { n: Math.floor(xp / LEVEL_SIZE) + 1, into: xp % LEVEL_SIZE, size: LEVEL_SIZE };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function isToday(iso: string, now = new Date()): boolean {
  return dayKey(new Date(iso)) === dayKey(now);
}

export function load(): Saved {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return sampleData();
    const state = { ...EMPTY, ...(JSON.parse(raw) as Partial<Saved>) };
    // Guesses saved before XP existed get their XP worked out now.
    state.guesses = state.guesses.map((g) => (typeof g.xp === "number" ? g : { ...g, nth: 1, xp: xpFor({ ...g, nth: 1 }) }));
    return state;
  } catch {
    return EMPTY;
  }
}

export function save(state: Saved) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable in private windows. The app still works for the session.
  }
}

export function isPaused(state: Saved, now = new Date()): boolean {
  return !!state.pause && new Date(state.pause.until) > now;
}

/** "14:59" for the 15-minute pause. */
export function pauseLeft(state: Saved, now = new Date()): string {
  if (!state.pause) return "";
  const s = Math.max(0, Math.ceil((new Date(state.pause.until).getTime() - now.getTime()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function todayCount(state: Saved, now = new Date()): number {
  return state.guesses.filter((g) => isToday(g.at, now)).length;
}

/** Days that count toward the streak: the goal was reached, or a pause pass covered the day. */
function countedDays(state: Saved): Set<string> {
  const perDay = new Map<string, number>();
  for (const g of state.guesses) {
    const k = dayKey(new Date(g.at));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const out = new Set(state.passDays);
  for (const [k, n] of perDay) if (n >= DAILY_GOAL) out.add(k);
  return out;
}

/** Counted days in a row, ending today or yesterday. */
export function streak(state: Saved, now = new Date()): number {
  const days = countedDays(state);
  const cursor = new Date(now);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(cursor))) {
    n += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}

export function streakLabel(n: number): string {
  return n > 0 ? `${n}-day streak` : "No streak yet";
}

/** Streak days left until the next pause pass. */
export function daysToNextPass(state: Saved, now = new Date()): number {
  return PASS_EVERY - (streak(state, now) % PASS_EVERY);
}

/** Add a guess. Every 7th streak day earns a pause pass, up to the cap. */
export function addGuess(state: Saved, draft: Draft): Saved {
  const before = streak(state);
  const nth = state.guesses.filter((x) => isToday(x.at, new Date(draft.at))).length + 1;
  const g: Guess = { ...draft, nth, xp: xpFor({ ...draft, nth }) };
  let next: Saved = { ...state, guesses: [g, ...state.guesses] };
  const after = streak(next);
  if (after > before && after % PASS_EVERY === 0) next = { ...next, passes: Math.min(MAX_PASSES, next.passes + 1) };
  return next;
}

export function setMatch(state: Saved, id: string, match: number | null): Saved {
  return { ...state, guesses: state.guesses.map((g) => (g.id === id ? { ...g, match, xp: xpFor({ ...g, match }) } : g)) };
}

/** Skipped questions still open, oldest first. */
export function pendingSkips(state: Saved): Skip[] {
  return state.skips.filter((s) => !s.resolved).reverse();
}

/** True on the 3rd skip inside ten minutes, once a day. Call after the skip was added. */
export function shouldNudge(state: Saved, now = new Date()): boolean {
  if (state.nudgedOn === dayKey(now)) return false;
  const recent = state.skips.filter((s) => now.getTime() - new Date(s.at).getTime() <= RUSH_WINDOW_MS);
  return recent.length >= RUSH_SKIPS;
}

export function pauseUntil(kind: "15m" | "today", now = new Date()): string {
  const d = new Date(now);
  if (kind === "15m") d.setMinutes(d.getMinutes() + 15);
  else d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

export function matchLabel(match: number | null): string {
  if (match === null) return "Saved";
  if (match >= 80) return "Spot on";
  if (match >= 50) return "Close enough";
  return "Not quite";
}

export function whenSkipped(iso: string, now = new Date()): string {
  const a = new Date(iso);
  a.setHours(0, 0, 0, 0);
  const b = new Date(now);
  b.setHours(0, 0, 0, 0);
  const days = Math.round((b.getTime() - a.getTime()) / 86400000);
  if (days <= 0) return "You skipped this today";
  if (days === 1) return "You skipped this yesterday";
  return `You skipped this ${days} days ago`;
}

/** Questions where a guess makes no sense or could do harm. They go straight through and are not skips. */
const EXEMPT: Array<{ topic: string; re: RegExp }> = [
  { topic: "Health", re: /\b(symptoms?|dosage|dose|medication|medicine|ibuprofen|paracetamol|antibiotics?|diagnos\w*|chest pain|rash|pregnan\w*|allerg\w*|overdose|blood pressure)\b/i },
  { topic: "Legal", re: /\b(legal|illegal|lawyer|attorney|lawsuit|immigration|evict\w*|copyright)\b/i },
  { topic: "News", re: /\b(headlines?|election|breaking news|latest news|news today|stock price|exchange rate|weather (now|today|right now|tomorrow)|score (of|in) the game)\b/i },
  { topic: "Coding", re: /\b(my code|this code|coding|javascript|typescript|python|regex|sql|css|html|npm|stack trace|compiler?)\b|```|=>|\(\)\s*\{/i },
];

/** A guess that says nothing: empty, one letter, "idk", "?" or "...". */
const EMPTY_GUESS = /^(idk|i (don'?t|don’t|dont) know|no idea|dunno|\?+|\.+|…)$/i;

export function isEmptyGuess(text: string): boolean {
  const t = text.trim();
  return t.length < 2 || EMPTY_GUESS.test(t);
}

export function exemptTopic(question: string): string | null {
  return EXEMPT.find((e) => e.re.test(question))?.topic ?? null;
}

/** Small talk that is not a question: thanks, ok, lol, an emoji. It goes straight through with no guess sheet. */
const CHATTER_WORD = "(?:thanks?(?: you)?(?: so much)?|thx|ty|ok(?:ay)?|k|cool|nice|great|perfect|awesome|got it|makes sense|sounds good|sure|yes|yeah|yep|no|nope|lol|haha+|wow|right|true|fair|good to know|i see|alright|bye|hi|hello|hey|then)";
const CHATTER = new RegExp(`^${CHATTER_WORD}(?:[\\s,!.]+${CHATTER_WORD})*[\\s!.)]*$`, "i");
const EMOJI_ONLY = /^[\p{Extended_Pictographic}\p{Emoji_Component}\s]+$/u;

export function isChatter(text: string): boolean {
  const t = text.trim();
  return CHATTER.test(t) || EMOJI_ONLY.test(t);
}

/** Without a model to ask: "Pasta or tacos?", "Should I…", "What should I get…" have no single right answer. */
const CHOICE = /\b(or|should i|what should i|which (one|is better)|better|prefer|worth (it|buying)|what to (eat|wear|buy|get|cook|watch))\b/i;

export function looksLikeChoice(question: string): boolean {
  return CHOICE.test(question);
}

/** True when `iso` is less than `ms` ago. */
export function within(iso: string | undefined, ms: number, now = new Date()): boolean {
  return !!iso && now.getTime() - new Date(iso).getTime() < ms;
}

/** Monday to Sunday of the current week. */
export type WeekDay = { label: string; date: number; done: boolean; today: boolean; future: boolean };

export function weekDays(state: Saved, now = new Date()): WeekDay[] {
  const days = countedDays(state);
  const monday = new Date(now);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const key = dayKey(d);
    return { label, date: d.getDate(), done: days.has(key), today: key === dayKey(now), future: d > now && key !== dayKey(now) };
  });
}

function thisWeek(state: Saved, now = new Date()): Guess[] {
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return state.guesses.filter((g) => new Date(g.at) >= monday);
}

export function weekGuesses(state: Saved, now = new Date()): number {
  return thisWeek(state, now).length;
}

export function weekXp(state: Saved, now = new Date()): number {
  return thisWeek(state, now).reduce((sum, g) => sum + g.xp, 0);
}

/** Sample friends. `pace` is the share of this week's days on which they reached the goal. */
const FRIENDS = [
  { name: "Amy", streak: 30, pace: 0.9, perDay: 3.8 },
  { name: "Ben", streak: 0, pace: 0.5, perDay: 4 },
  { name: "Chloe", streak: 2, pace: 0.3, perDay: 4 },
  { name: "Dev", streak: 1, pace: 0.15, perDay: 4 },
];

export type BoardRow = { name: string; streak: number; days: number; guesses: number; me: boolean };

/** Ranked by days the goal was reached this week. Ties go to more guesses. */
export function board(state: Saved, now = new Date()): BoardRow[] {
  const elapsed = ((now.getDay() + 6) % 7) + 1; // Monday = 1
  const rows: BoardRow[] = FRIENDS.map((f) => {
    const days = Math.round(f.pace * elapsed);
    return { name: f.name, streak: f.streak, days, guesses: Math.round(days * f.perDay) + 1, me: false };
  });
  rows.push({ name: "You", streak: streak(state, now), days: weekDays(state, now).filter((d) => d.done).length, guesses: weekGuesses(state, now), me: true });
  return rows.sort((a, b) => b.days - a.days || b.guesses - a.guesses);
}

/** The friend guess-off waiting in the Think First app. */
export const GUESS_OFF = {
  friend: "Amy",
  question: "How long should green tea steep?",
  friendGuess: "5 minutes, like black tea",
  friendMatch: 35,
};

/** Weekly goal shared with one friend. */
export const TEAM_GOAL = { friend: "Ben", target: 20, friendGuesses: 7 };

/** Shared streak: both guess at least once a day. */
export const FRIEND_STREAK = { friend: "Amy", days: 9 };

/** Sample history for a first open: a 12-day streak, one guess so far today, one pass, three skipped questions. */
export function sampleData(now = new Date()): Saved {
  const pool: Array<[string, string, number]> = [
    ["Is \"lol ok\" a rude reply?", "A bit, it reads as brushing someone off", 72],
    ["What's 18% of $62?", "Around 11 dollars", 90],
    ["How long does cooked pasta keep in the fridge?", "About 3 days", 78],
    ["How many minutes is a good power nap?", "20 minutes, longer and you wake up groggy", 94],
    ["Can I freeze cooked rice?", "Yes, cool it fast and freeze in portions", 85],
    ["Is 72°F warm enough for shorts?", "Yes, that is about 22°C", 100],
    ["How much water a day is actually normal?", "Around 2 litres, more if you exercise", 58],
    ["Should I reply to a work message at 11 pm?", "No, tomorrow morning is fine", 80],
    ["How long does opened milk last?", "About a week in the fridge", 76],
    ["Is 15% a normal tip at a restaurant?", "Normal is 15 to 20, so yes", 82],
    ["How do I say no to a plan without being rude?", "Thank them, say you cannot make it, suggest another time", 70],
    ["Do I need to rinse canned beans?", "Yes, it removes most of the salt", 45],
  ];
  const at = (daysAgo: number, hour: number, minute: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const withXp = (d: Draft, nth: number): Guess => ({ ...d, nth, xp: xpFor({ ...d, nth }) });
  const guesses: Guess[] = [withXp({ id: "sample-today", question: "Which is longer, a mile or 1.5 km?", guess: "A mile, it is about 1.6 km", match: 96, confidence: 5, at: at(0, 0, 5) }, 1)];
  for (let day = 1; day <= 10; day += 1) {
    for (let j = 0; j < DAILY_GOAL; j += 1) {
      const [question, guess, match] = pool[(day * DAILY_GOAL + j) % pool.length];
      guesses.push(withXp({ id: `sample-${day}-${j}`, question, guess, match, confidence: (day + j) % 3 === 0 ? (match >= 80 ? 4 : 2) : 3, at: at(day, 19 - j * 4, 12 + j) }, DAILY_GOAL - j));
    }
  }
  const skips: Skip[] = [
    { id: "skip-1", question: "How long do I boil an egg for a soft yolk?", at: at(1, 8, 40), resolved: false },
    { id: "skip-2", question: "Is it cheaper to run the dishwasher at night?", at: at(1, 21, 15), resolved: false },
    { id: "skip-3", question: "How many days do cut flowers usually last?", at: at(2, 13, 5), resolved: false },
  ];
  return { ...EMPTY, guesses, skips, passes: 1 };
}
