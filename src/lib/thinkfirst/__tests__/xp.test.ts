import { describe, expect, it } from "vitest";
import { applyFloor, guessXp, historyFor, normalizeScore, rightMultiplier, sketchXp, verdictFor, type CalibrationHistory } from "../xp";
import { levelFor, levelInfo, stepFor, thresholdFor } from "../levels";
import type { Confidence } from "../types";

const none: CalibrationHistory = { n: 0, hits: 0 };
const xp = (score: number, confidence: Confidence | null, extra: Partial<Parameters<typeof guessXp>[0]> = {}) =>
  guessXp({ score, confidence, history: none, ...extra }).total;

describe("XP table (Section 9)", () => {
  it.each([
    ["not_sure, 92", () => xp(92, "not_sure"), 33],
    ["pretty_sure, 92, no history", () => xp(92, "pretty_sure"), 42],
    ["certain, 92, no history", () => xp(92, "certain"), 42],
    ["not_sure, 65", () => xp(65, "not_sure"), 28],
    ["certain, 65", () => xp(65, "certain"), 28],
    ["not_sure, 30", () => xp(30, "not_sure"), 21],
    ["pretty_sure, 30", () => xp(30, "pretty_sure"), 18],
    ["certain, 30", () => xp(30, "certain"), 5],
    ["certain, 30, restated", () => xp(30, "certain", { restated: true }), 10],
    ["certain, 100, Certain 9 of 10", () => xp(100, "certain", { history: { n: 10, hits: 9 } }), 55],
    ["certain, 100, Certain 6 of 10", () => xp(100, "certain", { history: { n: 10, hits: 6 } }), 40],
    ["pretty_sure, 100, Pretty 2 of 10", () => xp(100, "pretty_sure", { history: { n: 10, hits: 2 } }), 35],
    ["not_sure, 92, hint", () => xp(92, "not_sure", { usedHint: true }), 28],
    ["not_sure, 92, pasted", () => xp(92, "not_sure", { pasted: true }), 15],
    ["not_sure, 92, 21st graded try today", () => xp(92, "not_sure", { gradedTriesToday: 20 }), 17],
    ["subjective, 70", () => xp(70, null, { subjective: true }), 29],
    ["sketch, on track", () => sketchXp(true), 20],
    ["pretty_sure, 95, no history", () => xp(95, "pretty_sure"), 44],
  ])("%s", (_name, run, expected) => {
    expect(run()).toBe(expected);
  });

  it("shows the reveal items, e.g. affect with Pretty sure", () => {
    const b = guessXp({ score: 95, confidence: "pretty_sure", history: none });
    expect(b.lines).toEqual(["+15 tried", "+19 accuracy", "x1.5 Pretty sure", "= +44 XP"]);
  });

  it("repeats within 30 days earn try XP only", () => {
    expect(xp(100, "certain", { repeated: true })).toBe(15);
  });

  it("verdicts and score normalisation", () => {
    expect(verdictFor(80)).toBe("right");
    expect(verdictFor(79)).toBe("close");
    expect(verdictFor(50)).toBe("close");
    expect(verdictFor(45)).toBe("not_quite");
    expect(normalizeScore(93)).toBe(95);
    expect(normalizeScore(-20)).toBe(0);
    expect(normalizeScore(140)).toBe(100);
    expect(normalizeScore(Number.NaN)).toBe(0);
  });

  it("calibration gates", () => {
    expect(rightMultiplier("certain", { n: 4, hits: 0 })).toBe(1.5);
    expect(rightMultiplier("certain", { n: 5, hits: 4 })).toBe(2);
    expect(rightMultiplier("certain", { n: 5, hits: 3 })).toBe(1.25);
    expect(rightMultiplier("pretty_sure", { n: 5, hits: 3 })).toBe(1.5);
    expect(rightMultiplier("pretty_sure", { n: 5, hits: 2 })).toBe(1);
    expect(rightMultiplier("not_sure", { n: 0, hits: 0 })).toBe(1);
  });

  it("history uses the last 20 graded non-subjective calls of that level", () => {
    const right = { confidence: "certain" as const, answerType: "exact" as const, grade: { verdict: "right" } };
    const wrong = { confidence: "certain" as const, answerType: "exact" as const, grade: { verdict: "not_quite" } };
    const subj = { confidence: "certain" as const, answerType: "subjective" as const, grade: { verdict: "subjective" } };
    const list = [subj, ...Array(20).fill(right), ...Array(10).fill(wrong)] as never[];
    expect(historyFor(list, "certain")).toEqual({ n: 20, hits: 20 });
  });

  it("daily floor never takes today below zero", () => {
    expect(applyFloor(6, 4, 0)).toBe(4);
    expect(applyFloor(6, 0, 0)).toBe(0);
    expect(applyFloor(2, 30, 10)).toBe(2);
  });
});

describe("property: honest confidence beats always-Certain", () => {
  // Seeded PRNG and Beta sampling via two Gamma draws, so the test is stable.
  function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normal(r: () => number) {
    const u = Math.max(r(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  }
  function gamma(k: number, r: () => number): number {
    const d = k - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (;;) {
      const x = normal(r);
      const v = (1 + c * x) ** 3;
      if (v <= 0) continue;
      if (Math.log(Math.max(r(), 1e-12)) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
    }
  }
  const beta = (a: number, b: number, r: () => number) => {
    const x = gamma(a, r);
    return x / (x + gamma(b, r));
  };

  function simulate(a: number, b: number, strategy: "honest" | "certain", seed: number) {
    const r = rng(seed);
    const hist: Record<Confidence, boolean[]> = { not_sure: [], pretty_sure: [], certain: [] };
    let total = 0;
    const N = 20000;
    for (let i = 0; i < N; i += 1) {
      const p = beta(a, b, r); // chance this guess is right
      const felt = p + 0.12 * normal(r);
      const confidence: Confidence = strategy === "certain" ? "certain" : felt >= 0.8 ? "certain" : felt >= 0.6 ? "pretty_sure" : "not_sure";
      const right = r() < p;
      // Right answers score 80–100; misses are close (50–75) or not quite (0–45).
      const score = right ? 80 + 5 * Math.floor(r() * 5) : r() < 0.4 ? 50 + 5 * Math.floor(r() * 6) : 5 * Math.floor(r() * 10);
      const h = hist[confidence];
      const window = h.slice(-20);
      total += guessXp({ score, confidence, history: { n: window.length, hits: window.filter(Boolean).length } }).total;
      h.push(score >= 80);
    }
    return total / N;
  }

  it.each([
    [5, 2],
    [2, 2],
    [2, 5],
  ])("Beta(%i,%i)", (a, b) => {
    const honest = simulate(a, b, "honest", 42 + a * 10 + b);
    const certain = simulate(a, b, "certain", 42 + a * 10 + b);
    expect(honest).toBeGreaterThan(certain);
  });
});

describe("levels (Section 12)", () => {
  it.each([
    [0, 1],
    [100, 2],
    [249, 2],
    [250, 3],
    [699, 4],
    [700, 5],
    [2700, 10],
    [10450, 20],
  ])("%i XP is level %i", (x, l) => {
    expect(levelFor(x)).toBe(l);
  });
  it("step and threshold agree", () => {
    for (let l = 1; l < 30; l += 1) expect(thresholdFor(l + 1) - thresholdFor(l)).toBe(stepFor(l));
  });
  it("never drops below the highest level reached", () => {
    expect(levelInfo(90, 3).n).toBe(3);
    expect(levelInfo(260, 1)).toMatchObject({ n: 3, into: 10, size: 200, toNext: 190 });
  });
});
