import { CATEGORY_LABEL, TF } from "./config";
import { levelInfo } from "./levels";
import type { TFState } from "./types";

/** One row in You > Next milestones: the next step on a ladder and how far along it is. */
export type Milestone = { key: string; title: string; detail: string; value: number; target: number };

const GUESSES = [1, 10, 25, 50, 100, 250, 500, 1000];
const CERTAIN_RIGHT = [1, 5, 20, 50, 100];
const WARMUPS = [1, 5, 10, 25, 50];

/** The first rung above the current count, or the last rung once all are passed. */
function nextRung(ladder: readonly number[], n: number): number {
  return ladder.find((x) => x > n) ?? ladder[ladder.length - 1];
}

const times = (n: number) => (n === 1 ? "once" : `${n} times`);

/**
 * The next goal on each ladder, so You always shows something to aim for, on day one too.
 * Everything comes from the state already kept; nothing here is stored.
 */
export function milestones(tf: TFState): Milestone[] {
  const lv = levelInfo(tf.xp.total, tf.xp.levelMax);
  const streakTarget = nextRung(TF.streak.MILESTONES, tf.streak.current);
  const guesses = tf.attempts.length;
  const guessTarget = nextRung(GUESSES, guesses);
  const certain = tf.attempts.filter((a) => a.confidence === "certain" && a.grade?.verdict === "right").length;
  const certainTarget = nextRung(CERTAIN_RIGHT, certain);
  const warmups = tf.events.filter((e) => e.type === "warmup_completed").length;
  const warmupTarget = nextRung(WARMUPS, warmups);

  return [
    {
      key: "streak",
      title: `${streakTarget}-day streak`,
      detail: tf.streak.current === 0 ? "One try a day starts it" : `${streakTarget - tf.streak.current} more ${streakTarget - tf.streak.current === 1 ? "day" : "days"}`,
      value: Math.min(tf.streak.current, streakTarget),
      target: streakTarget,
    },
    {
      key: "level",
      title: `Level ${lv.n + 1}`,
      detail: `${lv.toNext} XP to go`,
      value: lv.into,
      target: lv.size,
    },
    {
      key: "guesses",
      title: guessTarget === 1 ? "First guess" : `${guessTarget} guesses`,
      detail: "Guess before the AI answers",
      value: Math.min(guesses, guessTarget),
      target: guessTarget,
    },
    {
      key: "certain",
      title: `Right when Certain ${times(certainTarget)}`,
      detail: "Say Certain only when you are",
      value: Math.min(certain, certainTarget),
      target: certainTarget,
    },
    {
      key: "warmup",
      title: warmupTarget === 1 ? "First warm-up" : `${warmupTarget} warm-ups`,
      detail: "Five questions from your history",
      value: Math.min(warmups, warmupTarget),
      target: warmupTarget,
    },
  ];
}

/** Before any strength shows: the topic closest to its first one (5 graded guesses). */
export function nearestStrength(tf: TFState): { label: string; n: number; need: number } | null {
  const need = 5;
  const by = new Map<string, number>();
  for (const a of tf.attempts) {
    if (!a.grade || a.answerType === "subjective" || a.grade.verdict === "subjective") continue;
    by.set(a.category, (by.get(a.category) ?? 0) + 1);
  }
  const best = [...by.entries()].filter(([, n]) => n < need).sort((a, b) => b[1] - a[1])[0];
  return best ? { label: CATEGORY_LABEL[best[0]] ?? best[0], n: best[1], need } : null;
}
