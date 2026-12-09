import { describe, expect, it } from "vitest";
import * as A from "../actions";
import { migrateLegacy } from "../store";
import { addDays, HOUR, startOfDate } from "../time";
import type { GradeResult, TFState } from "../types";

const t0 = startOfDate("2026-12-01") + 10 * HOUR;
const grade = (agreement: number, verdict: GradeResult["verdict"] = agreement >= 80 ? "right" : agreement >= 50 ? "close" : "not_quite"): GradeResult => ({
  is_attempt: true, agreement, verdict, key_point: "k", missing: "", feedback: "", hedged: false, reference_doubt: false,
});

function fresh(now = t0): TFState {
  return { ...A.emptyState(now), onboarding: { done: true, age13: true } };
}

function guess(s: TFState, now: number, id: string, agreement: number | null, extra: Partial<A.GuessInput> = {}) {
  return A.recordGuess(s, now, {
    id, threadId: "t", messageId: "m", question: `Question ${id}?`, guess: "an answer", confidence: "not_sure", usedHint: false, pasted: false,
    grade: agreement === null ? null : grade(agreement), category: "general_knowledge", answerType: "exact", kind: "guess", ...extra,
  });
}

describe("recordGuess", () => {
  it("awards XP, credits the streak and is idempotent", () => {
    const r = guess(fresh(), t0, "g1", 92);
    expect(r.attempt?.awarded).toBe(33);
    expect(r.state.xp.total).toBe(33);
    expect(r.state.streak.current).toBe(1);
    const again = guess(r.state, t0 + 1000, "g1", 92);
    expect(again.state.xp.total).toBe(33);
    expect(again.state.attempts).toHaveLength(1);
  });
  it("a failed grade keeps +15 try with no verdict", () => {
    const r = guess(fresh(), t0, "g1", null);
    expect(r.attempt?.awarded).toBe(15);
    expect(r.attempt?.grade).toBeUndefined();
  });
  it("hits the daily goal once for +10", () => {
    let s = fresh();
    for (let i = 0; i < 4; i += 1) s = guess(s, t0 + i * 1000, `g${i}`, 30).state;
    // 4 × 21 + 10 goal bonus
    expect(s.xp.total).toBe(4 * 21 + 10);
    expect(s.days["2026-12-01"].goalHit).toBe(true);
  });
  it("same question within 30 days earns try XP only", () => {
    const s = guess(fresh(), t0, "g1", 92, { question: "Capital of Australia?" }).state;
    const r = guess(s, t0 + HOUR, "g2", 92, { question: "capital of australia" });
    expect(r.attempt?.awarded).toBe(15);
  });
});

describe("skips, pause and Rush", () => {
  const afterGrace = t0 + 4 * 24 * HOUR;
  it("grace days make skips free", () => {
    const r = A.skip(fresh(), t0, { cardId: "c1", kind: "guess", fromCard: true });
    expect(r.cost).toBe(0);
  });
  it("the daily floor stops a skip taking today below zero", () => {
    const r = A.skip(fresh(), afterGrace, { cardId: "c1", kind: "guess", fromCard: true });
    expect(r.cost).toBe(2);
    expect(r.applied).toBe(0);
    expect(A.skipCopy(r.cost, r.applied)).toBe("Skipped. No XP lost.");
    expect(r.state.xp.total).toBe(0);
  });
  it("a skip after earning costs XP and the level never drops", () => {
    let s = guess(fresh(), afterGrace, "g1", 100, { confidence: "certain" }).state; // 15 + 30 = 45
    s = { ...s, xp: { ...s.xp, total: 100, levelMax: 2 } };
    const r = A.skip(s, afterGrace + 1000, { cardId: "c1", kind: "guess", fromCard: true });
    expect(r.applied).toBe(2);
    expect(r.state.xp).toEqual({ total: 98, levelMax: 2 });
  });
  it("first Rush Pass is free, second costs 10", () => {
    let s = guess(fresh(), afterGrace, "g1", 100).state;
    const first = A.startRush(s, afterGrace + 1, "1h");
    expect(first.cost).toBe(0);
    s = A.resume(first.state);
    const second = A.startRush(s, afterGrace + 2, "1h");
    expect(second.cost).toBe(10);
    expect(A.isPaused(second.state, afterGrace + 1000)).toBe(true);
    expect(A.isPaused(second.state, afterGrace + 2 + HOUR)).toBe(false);
  });
  it("accepting the pause offer costs 10 and quiets cards", () => {
    const s = guess(fresh(), afterGrace, "g1", 100).state;
    const r = A.acceptPauseOffer(s, afterGrace + 1, "2h");
    expect(r.applied).toBe(10);
    expect(A.isPaused(r.state, afterGrace + HOUR)).toBe(true);
  });
  it("sketch skips are free", () => {
    const r = A.skip(fresh(), afterGrace, { cardId: "c1", kind: "sketch", fromCard: true });
    expect(r.cost).toBe(0);
    expect(r.state.skips.count).toBe(0);
  });
});

describe("restate, dispute, sketch", () => {
  it("restate adds 5 once after Not quite", () => {
    const g = guess(fresh(), t0, "g1", 30, { confidence: "certain" });
    expect(g.attempt?.awarded).toBe(5);
    const r = A.restated(g.state, t0 + 1, "g1");
    expect(A.attemptById(r.state, "g1")?.awarded).toBe(10);
    expect(A.restated(r.state, t0 + 2, "g1").state.xp.total).toBe(r.state.xp.total);
  });
  it("an upheld dispute re-scores at 100 and pays the difference", () => {
    const g = guess(fresh(), t0, "g1", 30, { confidence: "pretty_sure" }); // 18
    const s = A.disputeSubmitted(g.state, t0 + 1, "g1");
    const r = A.disputeResolved(s, t0 + 2, "g1", true);
    expect(r.gained).toBe(45 - 18); // 15 + 1.5 × 20
    expect(A.attemptById(r.state, "g1")).toMatchObject({ disputed: "upheld", grade: { agreement: 100, verdict: "right" } });
  });
  it("a genuine sketch gives +15, on track +5, and counts as a try", () => {
    let s = A.sketchSubmitted(fresh(), t0, "s1", true).state;
    expect(s.xp.total).toBe(15);
    expect(s.streak.current).toBe(1);
    s = A.sketchOnTrack(s, t0 + 1, "s1", true).state;
    expect(s.xp.total).toBe(20);
  });
});

describe("streak across days through the store", () => {
  it("AI-free days keep the streak, a missed Assistant day breaks it, warm-up repairs it", () => {
    let s = guess(fresh(), t0, "g1", 92).state; // day 1
    s = A.sync(s, t0 + 24 * HOUR).state; // 12-02: closes 12-01
    s = A.sync(s, t0 + 2 * 24 * HOUR).state; // 12-02 was AI-free
    expect(s.streak.current).toBe(2);
    s = A.assistantOpened(s, t0 + 2 * 24 * HOUR).state; // open Assistant on 12-03, no try
    const broken = A.sync(s, t0 + 3 * 24 * HOUR);
    expect(broken.state.streak.current).toBe(0);
    expect(broken.notes.map((n) => n.text)).toContain("Day 1 of a new streak, best: 2 days");
    const repaired = A.warmupCompleted(broken.state, t0 + 3 * 24 * HOUR + HOUR, "w1", 5);
    expect(repaired.repaired).toBe(true);
    expect(repaired.state.streak.current).toBe(2);
  });
});

describe("Friend Quest", () => {
  it("completes for +50 and a freeze", () => {
    let s = A.sync(fresh(), t0).state;
    expect(s.quest).not.toBeNull();
    s = { ...s, quest: { ...s.quest!, target: 5 } };
    const notes: A.Note[] = [];
    s = A.completeQuest(s, t0, notes);
    expect(s.quest?.done).toBe(true);
    expect(s.xp.total).toBe(50);
    expect(s.streak.freezes).toBe(1);
    expect(notes[0].text).toBe("Quest complete! +50 XP and a freeze.");
  });
});

describe("migration from think-first-v4", () => {
  it("keeps XP, streak, passes as freezes and skips as catch-up cards", () => {
    const now = startOfDate("2026-12-09") + 12 * HOUR;
    const at = (daysAgo: number) => new Date(now - daysAgo * 24 * HOUR).toISOString();
    const guesses = [] as { id: string; question: string; guess: string; match: number; at: string; confidence: 1 | 3 | 5; nth: number; xp: number }[];
    for (let d = 1; d <= 3; d += 1) for (let j = 0; j < 3; j += 1) guesses.push({ id: `${d}-${j}`, question: `Q${d}${j}`, guess: "g", match: 92, at: at(d), confidence: 5, nth: j + 1, xp: 20 });
    guesses.push({ id: "today", question: "Qt", guess: "g", match: 40, at: at(0), confidence: 1, nth: 1, xp: 5 });
    const s = migrateLegacy({ guesses, skips: [{ id: "k1", question: "Skipped?", at: at(1), resolved: false }], passes: 1, passDays: [] }, now);
    expect(s.xp.total).toBe(9 * 20 + 5);
    expect(s.streak.current).toBe(4); // 3 old days + today's try under the new rule
    expect(s.streak.freezes).toBe(1);
    expect(s.catchUps.map((c) => c.question)).toEqual(["Skipped?"]);
    expect(s.attempts[0].confidence).toBe("not_sure");
    expect(s.attempts[1].confidence).toBe("certain");
    expect(s.attempts[1].grade?.agreement).toBe(90);
    // Closing out the next day keeps it.
    const next = A.sync(s, now + 24 * HOUR).state;
    expect(next.streak.current).toBe(4);
    expect(addDays(next.streak.closedThrough!, 1)).toBe("2026-12-10");
  });
});
