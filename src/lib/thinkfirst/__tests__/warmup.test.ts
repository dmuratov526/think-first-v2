import { describe, expect, it } from "vitest";
import * as A from "../actions";
import { pickSet, warmupPool, warmupTopics, MIXED } from "../warmup";
import { addDays, localDate } from "../time";

const NOW = new Date(2026, 11, 9, 15, 0).getTime();
const today = localDate(NOW);

describe("warm-up sets", () => {
  it("puts catch-up cards seen a day ago first, skips fresh and used ones", () => {
    const s = {
      ...A.emptyState(NOW),
      catchUps: [
        { id: "new", question: "Fresh one?", answer: "", category: "tech", firstSeen: today },
        { id: "old", question: "Old one?", answer: "", category: "tech", firstSeen: addDays(today, -2) },
        { id: "used", question: "Used one?", answer: "", category: "tech", firstSeen: addDays(today, -5), usedInWarmup: addDays(today, -1) },
      ],
    };
    const pool = warmupPool(s, NOW);
    expect(pool[0].id).toBe("old");
    expect(pool.some((p) => p.id === "new" || p.id === "used")).toBe(false);
    expect(pool.every((p) => p.answerType !== "subjective")).toBe(true);
  });

  it("always offers five questions and a mixed topic", () => {
    const pool = warmupPool(A.emptyState(NOW), NOW);
    expect(pool.length).toBeGreaterThanOrEqual(5);
    expect(warmupTopics(pool)[0].category).toBe(MIXED);
    const set = pickSet(pool, "grammar");
    expect(set).toHaveLength(5);
    expect(set[0].category).toBe("grammar");
  });
});

describe("warm-up completion", () => {
  it("adds +20 once and repairs a streak broken within 48 hours", () => {
    let s = A.emptyState(NOW);
    s = { ...s, streak: { ...s.streak, current: 0, best: 9, brokenOn: addDays(today, -1), brokenStreak: 9, closedThrough: addDays(today, -1) } };
    const r = A.warmupCompleted(s, NOW, "set1", 5);
    expect(r.repaired).toBe(true);
    expect(r.state.streak.current).toBeGreaterThanOrEqual(9);
    expect(r.state.xp.total).toBe(20);
    expect(A.warmupCompleted(r.state, NOW, "set1", 5).state.xp.total).toBe(20);
  });
});
