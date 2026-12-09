import { describe, expect, it } from "vitest";
import { appendEvents, makeEvent } from "../events";
import { addDays, daysBetween, weekStart, weekdayOf } from "../time";

describe("time helpers", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-01", "2026-12-09")).toBe(8);
  });
  it("finds Monday of the week", () => {
    expect(weekdayOf("2026-12-09")).toBe(3); // Wednesday
    expect(weekStart("2026-12-09")).toBe("2026-12-07");
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // Sunday belongs to the week that started Monday
  });
});

describe("event log", () => {
  it("never double-counts a replayed id", () => {
    const e = makeEvent("xp", 1000, { amount: 5 }, "same-id");
    const once = appendEvents([], [e]);
    const twice = appendEvents(once, [e, { ...e }]);
    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatchObject({ id: "same-id", type: "xp", localDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });
});
