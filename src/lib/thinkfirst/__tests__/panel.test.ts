import { describe, expect, it } from "vitest";
import * as A from "../actions";
import { seedHistory } from "../demo/seed";
import { breakStreak, finishQuest, nudgeNow, reminderNow } from "../demo/panel";
import { addDays, localDate } from "../time";

const NOW = new Date(2026, 11, 9, 15, 0).getTime();

describe("demo panel", () => {
  it("breaks the streak and opens the repair window", () => {
    const s = seedHistory(NOW);
    const n = s.streak.current;
    const r = breakStreak(s, NOW);
    expect(r.state.streak.current).toBe(0);
    expect(r.state.streak.brokenStreak).toBe(n);
    expect(A.repairOpen(r.state, NOW)).toBe(true);
    const fixed = A.warmupCompleted(r.state, NOW, "w", 5);
    expect(fixed.repaired).toBe(true);
    expect(fixed.state.streak.current).toBeGreaterThanOrEqual(n);
    // A later sync doesn't break it again.
    expect(A.sync(fixed.state, NOW).state.streak.current).toBe(fixed.state.streak.current);
  });

  it("emits the reminder and a nudge as notes", () => {
    const s = seedHistory(NOW);
    expect(reminderNow(s, NOW).notes[0].text).toMatch(/Got a minute/);
    expect(reminderNow(s, NOW).state.reminderShownOn).toBe(localDate(NOW));
    expect(nudgeNow(s, NOW).notes[0].text).toMatch(/^\w+: /);
  });

  it("completes the quest once with +50 and a freeze", () => {
    const s = A.sync(seedHistory(NOW), NOW).state;
    const r = finishQuest(s, NOW);
    expect(r.state.xp.total).toBe(s.xp.total + 50);
    expect(r.state.quest?.done).toBe(true);
    expect(finishQuest(r.state, NOW).state.xp.total).toBe(r.state.xp.total);
  });

  it("an untouched day after a try day becomes AI-free", () => {
    const s = A.sync(seedHistory(NOW), NOW).state;
    const later = addDays(localDate(NOW), 2);
    const r = A.sync(s, new Date(`${later}T12:00:00`).getTime()).state;
    expect(r.days[addDays(localDate(NOW), 1)]?.aiFree).toBe(true);
  });
});
