/** Every tunable number in Think First. Engines read only from here. */
export const TF = {
  xp: {
    TRY: 15, FLOOR: 5, CLOSENESS_MAX: 20, RIGHT_MIN: 80, CLOSE_MIN: 50,
    BOOST: { PRETTY: 1.5, CERTAIN: 2.0, CERTAIN_UNCALIBRATED: 1.25, COLD_START: 1.5 },
    GATE: { PRETTY_MIN_HIT: 0.60, CERTAIN_MIN_HIT: 0.80, MIN_SAMPLES: 5, WINDOW: 20 },
    MISS: { PRETTY_CLOSENESS_FACTOR: 0.5, CERTAIN_STAKE: 10 },
    RESTATE_BONUS: 5, HINT_COST: 5, SKETCH_TRY: 15, SKETCH_ON_TRACK_BONUS: 5, SKETCH_MIN_WORDS: 6,
    WARMUP_FINISH_BONUS: 20, DAILY_GOAL_BONUS: 10, QUEST_BONUS: 50,
    DAILY_SOFT_CAP_TRIES: 20, OVER_CAP_FACTOR: 0.5, DUPLICATE_WINDOW_DAYS: 30,
  },
  skips: { LADDER: [2, 4, 6], WINDOW_HOURS: 3, PAUSE_COST: 10, FREE_RUSH_PASSES_PER_DAY: 1,
           GRACE_DAYS: 3, REOFFER_EVERY_N_SKIPS: 3 },
  triggers: { MIN_GAP_MIN: 3, MAX_CARDS_PER_DAY: 10, IDLE_NEW_THOUGHT_MIN: 30,
              BACKOFF_SKIP_RATE: 0.7, BACKOFF_LOOKBACK: 10, BACKOFF_HOURS: 24, BACKOFF_FACTOR: 0.5,
              CHIP_MIN_GUESSABILITY: 0.75 },
  triage: { TIMEOUT_MS: 600, GUESS_MIN_GUESSABILITY: 0.6, GUESS_MAX_DIFFICULTY: 2,
            SKETCH_MIN_DIFFICULTY: 3, PREFETCH: true, PREFETCH_PAUSE_MS: 700 },
  grade: { TIMEOUT_MS: 4000, HEDGE_CAP: 50, NUMERIC: { EXACT: 100, WITHIN_5PCT: 85, WITHIN_15PCT: 60 } },
  goal: { OPTIONS: [1, 3, 5], DEFAULT: 3 },
  streak: { FREEZE_EVERY_DAYS: 7, MAX_FREEZES: 2, REPAIR_WINDOW_HOURS: 48, REPAIR_COOLDOWN_DAYS: 30,
            REPAIR_WARMUP_QUESTIONS: 5, MILESTONES: [3, 7, 14, 30, 50, 100, 365] },
  levels: { BASE: 100, STEP: 50 },
  friends: { MAX_FRIEND_STREAKS: 5, NUDGES_PER_FRIEND_PER_DAY: 1, MAX_NUDGES_RECEIVED_PER_DAY: 3,
             QUEST_TARGET_FACTOR: 1.2, QUEST_DEFAULT_TARGET: 30 },
  reminders: { DEFAULT_TIME: '20:00', MAX_PER_DAY: 1 },
  warmup: { QUESTIONS: 5, TIMER_SEC: 300, PREFER_SEEN_DAYS_AGO: 1 },
  recap: { DAY: 0 /* Sunday */, HOUR: 18 },
} as const;

/** Categories triage can return. */
export const CATEGORIES = [
  "grammar", "word_meaning", "etiquette", "general_knowledge", "science", "health_general", "tech", "cooking",
  "money_basics", "math", "writing_structure", "planning", "coding", "career", "study", "decision", "other",
] as const;

/** Categories where an open question becomes a Sketch card. */
export const SKETCH_CATEGORIES = new Set(["planning", "writing_structure", "coding", "career", "study", "decision"]);

export const CATEGORY_LABEL: Record<string, string> = {
  grammar: "Grammar",
  word_meaning: "Word meanings",
  etiquette: "Etiquette",
  general_knowledge: "General knowledge",
  science: "Science",
  health_general: "Health basics",
  tech: "Tech",
  cooking: "Cooking",
  money_basics: "Money basics",
  math: "Math",
  writing_structure: "Writing",
  planning: "Planning",
  coding: "Coding",
  career: "Career",
  study: "Study",
  decision: "Decisions",
  other: "Other",
};
