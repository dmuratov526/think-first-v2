import { describe, expect, it } from "vitest";
import { emptyState } from "../actions";
import { seedHistory } from "../demo/seed";
import { milestones, nearestStrength } from "../milestones";
import { HOUR, startOfDate } from "../time";

const now = startOfDate("2026-12-09") + 10 * HOUR;

describe("You > Next milestones", () => {
  it("gives a new user first goals at zero", () => {
    const m = milestones(emptyState(now));
    expect(m.map((x) => x.key)).toEqual(["streak", "level", "guesses", "certain", "warmup"]);
    expect(m.find((x) => x.key === "streak")).toMatchObject({ title: "3-day streak", value: 0, target: 3, detail: "One try a day starts it" });
    expect(m.find((x) => x.key === "guesses")).toMatchObject({ title: "First guess", value: 0, target: 1 });
    expect(m.find((x) => x.key === "level")).toMatchObject({ title: "Level 2", value: 0, target: 100 });
    expect(m.every((x) => x.value <= x.target)).toBe(true);
    expect(nearestStrength(emptyState(now))).toBeNull();
  });

  it("moves to the next rung once one is passed", () => {
    const tf = seedHistory(now, { days: 12 });
    const m = milestones(tf);
    const streak = m.find((x) => x.key === "streak")!;
    expect(streak.target).toBeGreaterThan(tf.streak.current);
    const guesses = m.find((x) => x.key === "guesses")!;
    expect(guesses.target).toBeGreaterThan(tf.attempts.length);
    expect(m.every((x) => x.value <= x.target)).toBe(true);
  });
});
