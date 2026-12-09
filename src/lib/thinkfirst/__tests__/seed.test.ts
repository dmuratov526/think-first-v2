import { describe, expect, it } from "vitest";
import { seedHistory } from "../demo/seed";
import { gutScore } from "../gut";
import { levelFor } from "../levels";
import { addDays, localDate } from "../time";

const NOW = new Date(2026, 11, 9, 15, 0).getTime();

describe("seedHistory", () => {
  it("builds a running streak with a freeze day and consistent XP", () => {
    const s = seedHistory(NOW);
    const today = localDate(NOW);
    expect(s.onboarding.done).toBe(true);
    expect(s.streak.closedThrough).toBe(addDays(today, -1));
    expect(s.streak.current).toBeGreaterThanOrEqual(10);
    expect(s.days[addDays(today, -3)].frozen).toBe(true);
    const sum = Object.values(s.days).reduce((a, d) => a + d.earned, 0);
    expect(s.xp.total).toBe(sum);
    expect(s.xp.levelMax).toBe(levelFor(s.xp.total));
  });

  it("lands each gut scenario on its insight", () => {
    expect(gutScore(seedHistory(NOW, { gut: "overconfident" }).attempts).kind).toBe("overconfident");
    expect(gutScore(seedHistory(NOW, { gut: "underconfident" }).attempts).kind).toBe("underconfident");
    expect(gutScore(seedHistory(NOW, { gut: "sharp" }).attempts).tier).toBe("Sharp");
  });

  it("is deterministic apart from event ids", () => {
    const strip = (x: ReturnType<typeof seedHistory>) => ({ ...x, events: x.events.map((e) => ({ ...e, id: "" })) });
    expect(strip(seedHistory(NOW))).toEqual(strip(seedHistory(NOW)));
  });
});
