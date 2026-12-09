/** Think First data model (Section 5 of the mechanics update). */

export type Route = "guess" | "sketch" | "quiet";
export type AnswerType = "exact" | "short" | "subjective";
export type Confidence = "not_sure" | "pretty_sure" | "certain";
export type Verdict = "right" | "close" | "not_quite" | "subjective";

export const CONFIDENCES: Confidence[] = ["not_sure", "pretty_sure", "certain"];
export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  not_sure: "Not sure",
  pretty_sure: "Pretty sure",
  certain: "Certain",
};

export interface TriageResult {
  route: Route;
  answer_type: AnswerType;
  category: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  guessability: number;
  sensitive: boolean;
  time_sensitive: boolean;
  is_followup: boolean;
  is_new_topic: boolean;
  reason: string;
  source: "local" | "ai" | "demo" | "timeout";
}

export interface GradeResult {
  is_attempt: boolean;
  agreement: number;
  verdict: Verdict;
  key_point: string;
  missing: string;
  feedback: string;
  hedged: boolean;
  reference_doubt: boolean;
}

export interface XPBreakdown {
  tryXp: number;
  closeness: number;
  multiplier: number;
  stake: number;
  hint: number;
  restate: number;
  capFactor: number;
  total: number;
  lines: string[];
}

export interface GuessAttempt {
  id: string;
  threadId: string;
  messageId: string;
  question: string;
  guess: string;
  confidence: Confidence | null;
  usedHint: boolean;
  pasted: boolean;
  grade?: GradeResult;
  xp?: XPBreakdown;
  restated?: boolean;
  disputed?: "pending" | "upheld" | "rejected";
}

/** A guess as kept in the store: the attempt plus when, where and what it earned. */
export interface AttemptRecord extends GuessAttempt {
  ts: number;
  localDate: string;
  category: string;
  answerType: AnswerType;
  kind: "guess" | "warmup";
  /** XP actually added for this attempt so far (after the daily cap), including restate and dispute top-ups. */
  awarded: number;
  /** Which would you send, for subjective questions. */
  pick?: "mine" | "ai" | "mix";
  answer?: string;
}

export interface DayRecord {
  localDate: string;
  tries: number;
  earned: number;
  penalties: number;
  net: number;
  assistantOpened: boolean;
  aiFree: boolean;
  frozen: boolean;
  repaired: boolean;
  goalHit: boolean;
  streakCredit: boolean;
  /** Graded guesses today, for the soft cap. */
  graded: number;
  /** The free Rush Pass was used today. */
  freeRushUsed: boolean;
  /** Disputes sent today (max 3). */
  disputes: number;
}

export interface StreakState {
  current: number;
  best: number;
  freezes: number;
  brokenOn: string | null;
  lastRepairDate: string | null;
  milestonesSeen: number[];
  /** Streak length right before it broke, so a repair can restore it. */
  brokenStreak: number;
  /** Last local date already closed out. */
  closedThrough: string | null;
}

export interface Friend {
  id: string;
  name: string;
  joinedDate: string;
  activity: number;
  visibility: "board" | "hidden";
  blocked?: boolean;
}

export interface FriendQuest {
  weekStart: string;
  friendId: string;
  target: number;
  mine: number;
  theirs: number;
  done: boolean;
}

export interface CatchUpCard {
  id: string;
  question: string;
  answer: string;
  category: string;
  firstSeen: string;
  usedInWarmup?: string;
}

export type EventType =
  | "assistant_opened" | "chat_created" | "message_sent" | "triaged" | "card_shown" | "chip_shown" | "chip_tapped"
  | "guess_submitted" | "graded" | "skip" | "hint_used" | "restated" | "sketch_submitted" | "sketch_on_track"
  | "pause_started" | "rush_pass_used" | "pause_offer_declined" | "catchup_saved" | "warmup_answered"
  | "warmup_completed" | "goal_hit" | "freeze_earned" | "freeze_used" | "streak_repaired" | "quest_progress"
  | "quest_completed" | "nudge_sent" | "nudge_received" | "high_five_sent" | "recap_viewed" | "checkin_answered"
  | "dispute_submitted" | "dispute_resolved" | "category_muted" | "settings_changed" | "xp" | "milestone"
  | "migrated" | "onboarding_done" | "reminder_shown";

export interface TFEvent {
  id: string;
  type: EventType;
  ts: number;
  localDate: string;
  tz: string;
  data?: Record<string, unknown>;
}

export interface Settings {
  cardsEnabled: boolean;
  dailyGoal: number;
  reminderTime: string; // "HH:MM"
  remindersOn: boolean;
  quietHours: { on: boolean; from: string; to: string };
  confidenceControl: boolean;
  noTimers: boolean;
  mutedCategories: string[];
  showOnBoards: boolean;
  nudgesMuted: boolean;
  legacyGuessOnEveryMessage: boolean;
  forceDemo: boolean;
}

/** A guess-eligible question: route guess, whether or not a card was shown. */
export interface EligibleQuestion {
  id: string;
  ts: number;
  localDate: string;
  category: string;
  guessedFirst: boolean;
}

export interface CardShown {
  ts: number;
  skipped: boolean;
}

export interface CalendarEvent {
  id: string;
  title: string;
  at: number;
}

export interface TFState {
  v: 1;
  installedOn: string; // local date of first open
  onboarding: { done: boolean; age13: boolean };
  settings: Settings;
  xp: { total: number; levelMax: number };
  days: Record<string, DayRecord>;
  streak: StreakState;
  skips: { count: number; lastSkipAt: number | null };
  pause: { until: number; kind: "offer" | "rush" } | null;
  attempts: AttemptRecord[]; // newest first
  eligible: EligibleQuestion[]; // newest first
  catchUps: CatchUpCard[]; // newest first
  cards: CardShown[]; // proactive cards, newest first
  lastCardAt: number | null;
  backoffUntil: number | null;
  sketches: { id: string; ts: number; localDate: string; onTrack: boolean | null }[];
  checkins: { weekStart: string; value: number }[];
  recapSeen: string[]; // week starts
  friends: Friend[];
  friendStreakIds: string[];
  friendStreakStart: Record<string, string>; // friendId -> local date the shared streak was started
  nudgesSent: Record<string, string[]>; // localDate -> friend ids
  nudgesReceived: Record<string, number>; // localDate -> count
  lastNudgeAt: number | null;
  highFives: string[]; // activity ids
  quest: FriendQuest | null;
  questFriendId: string | null;
  questsCompleted: string[]; // week starts
  reminderShownOn: string | null;
  calendar: CalendarEvent[];
  warmupReminderShown: string[]; // calendar event ids
  events: TFEvent[]; // append-only, newest last
}
