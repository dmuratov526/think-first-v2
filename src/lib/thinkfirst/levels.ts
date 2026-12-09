import { TF } from "./config";

const { BASE, STEP } = TF.levels;

/** Total XP needed to reach level L: 100(L−1) + 25(L−1)(L−2). */
export function thresholdFor(level: number): number {
  const k = level - 1;
  return BASE * k + (STEP / 2) * k * (k - 1);
}

/** XP from level L to L + 1: 100 + 50 × (L − 1). */
export function stepFor(level: number): number {
  return BASE + STEP * (level - 1);
}

export function levelFor(xp: number): number {
  let level = 1;
  while (thresholdFor(level + 1) <= xp) level += 1;
  return level;
}

/** Level and progress, never below `levelMax` (levels never drop). */
export function levelInfo(xp: number, levelMax = 1): { n: number; into: number; size: number; toNext: number } {
  const n = Math.max(levelMax, levelFor(Math.max(0, xp)));
  const size = stepFor(n);
  const into = Math.max(0, Math.min(size, xp - thresholdFor(n)));
  return { n, into, size, toNext: Math.max(0, size - into) };
}
