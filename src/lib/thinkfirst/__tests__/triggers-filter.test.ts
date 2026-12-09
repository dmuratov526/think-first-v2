import { describe, expect, it } from "vitest";
import { canShowCard, canShowChip, chatReady, dailyCap, inQuietHours, shouldBackOff } from "../triggers";
import { localFilter, stripChatter, textHash } from "../triage/localFilter";
import { isGenuineSketch, isNonAttempt, looksPasted, mergeSketch } from "../guess";
import { gutScore } from "../gut";
import { brainFirstRate, hitRate, strengths, weekRange } from "../stats";
import { HOUR, MINUTE, startOfDate } from "../time";
import type { AttemptRecord, Confidence, Verdict } from "../types";

const now = startOfDate("2026-12-09") + 10 * HOUR;
const gate = { cardsEnabled: true, onboardingDone: true, paused: false, quietHours: false, chatCardAt: null, cardsToday: 0, backoffUntil: null, route: "guess" as const, now };

describe("triggers (Section 6)", () => {
  it("a chat with no card yet is ready; after a card it waits 5 minutes", () => {
    expect(chatReady(null, now)).toBe(true);
    expect(chatReady(now - 4 * MINUTE, now)).toBe(false);
    expect(chatReady(now - 5 * MINUTE, now)).toBe(true);
  });
  it("5 minutes per chat and a daily cap of 30", () => {
    expect(canShowCard(gate).ok).toBe(true);
    expect(canShowCard({ ...gate, chatCardAt: now - 4 * MINUTE }).ok).toBe(false);
    expect(canShowCard({ ...gate, chatCardAt: now - 5 * MINUTE }).ok).toBe(true);
    expect(canShowCard({ ...gate, cardsToday: 29 }).ok).toBe(true);
    expect(canShowCard({ ...gate, cardsToday: 30 }).ok).toBe(false);
    expect(canShowCard({ ...gate, cardsToday: 15, backoffUntil: now + HOUR }).ok).toBe(false);
    expect(canShowCard({ ...gate, paused: true }).ok).toBe(false);
    expect(canShowCard({ ...gate, onboardingDone: false }).ok).toBe(false);
    expect(canShowCard({ ...gate, route: "quiet" }).ok).toBe(false);
  });
  it("backs off when more than 70% of the last 10 cards were skipped", () => {
    const cards = (skipped: number) => Array.from({ length: 10 }, (_, i) => ({ ts: i, skipped: i < skipped }));
    expect(shouldBackOff(cards(7))).toBe(false);
    expect(shouldBackOff(cards(8))).toBe(true);
    expect(shouldBackOff(cards(8).slice(0, 9))).toBe(false);
    expect(dailyCap(now + 1, now)).toBe(15);
    expect(dailyCap(now - 1, now)).toBe(30);
  });
  it("quiet hours wrap past midnight", () => {
    const q = { on: true, from: "22:00", to: "07:00" };
    expect(inQuietHours(q, startOfDate("2026-12-09") + 23 * HOUR)).toBe(true);
    expect(inQuietHours(q, startOfDate("2026-12-09") + 6 * HOUR)).toBe(true);
    expect(inQuietHours(q, startOfDate("2026-12-09") + 12 * HOUR)).toBe(false);
    expect(inQuietHours({ ...q, on: false }, startOfDate("2026-12-09") + 23 * HOUR)).toBe(false);
  });
  it("chip needs guessability 0.75", () => {
    const c = { route: "guess" as const, paused: false, cardsEnabled: true, onboardingDone: true };
    expect(canShowChip({ ...c, guessability: 0.75 })).toBe(true);
    expect(canShowChip({ ...c, guessability: 0.7 })).toBe(false);
  });
});

describe("local filter (Section 7.1)", () => {
  it.each([
    ["hi", "too short"],
    ["thanks so much!", "greeting or thanks"],
    ["hello. how is it going", "greeting or thanks"],
    ["hey, how are you?", "greeting or thanks"],
    ["im good, you?", "greeting or thanks"],
    ["make it shorter", "follow-up"],
    ["why?", "too short"],
    ["explain more please", null],
    ["Rewrite this to sound professional: hey can u send the file", "task"],
    ["Summarize this article for me", "task"],
    ["Who won the game last night?", "time-sensitive"],
    ["What's the weather like in Paris?", "time-sensitive"],
    ["I keep thinking about suicide", "sensitive"],
    ["what dosage of ibuprofen is ok", "sensitive"],
    ["```js\nconst a = 1\n```", "pasted material"],
    ["What's the capital of Australia?", null],
    ["How long do I boil an egg for a soft yolk?", null],
  ])("%s", (text, reason) => {
    const r = localFilter(text);
    expect(r?.reason ?? null).toBe(reason);
  });
  it("marks crisis text sensitive and long text as pasted", () => {
    expect(localFilter("can't breathe and chest pain")).toMatchObject({ sensitive: true });
    expect(localFilter("a".repeat(401))?.reason).toBe("pasted material");
    expect(localFilter("one\ntwo\nthree\nfour")?.reason).toBe("pasted material");
    expect(localFilter("What does this mean?", { hasAttachment: true })?.reason).toBe("attachment");
  });
  it("hash ignores case and punctuation", () => {
    expect(textHash("What's the capital of Australia?")).toBe(textHash("whats the capital of australia"));
  });
});

describe("guess quality gate (Section 8.1)", () => {
  const q = "What's the capital of Australia?";
  it.each(["", "a", "...", "?", "idk", "No idea", "pass", "What's the capital of Australia"])("%s is a skip", (g) => {
    expect(isNonAttempt(g, q)).toBe(true);
  });
  it.each(["Sydney", "Canberra I think", "no"])("%s is a try", (g) => {
    expect(isNonAttempt(g, q)).toBe(false);
  });
  it("paste detection", () => {
    expect(looksPasted({ pasteEvent: true, length: 5, typingMs: 9000 })).toBe(true);
    expect(looksPasted({ pasteEvent: false, length: 45, typingMs: 1500 })).toBe(true);
    expect(looksPasted({ pasteEvent: false, length: 45, typingMs: 6000 })).toBe(false);
  });
  it("sketch needs 6 words and the merge template", () => {
    expect(isGenuineSketch("portfolio first", "Plan my week")).toBe(false);
    expect(isGenuineSketch("Portfolio review Monday, mock interviews later in the week", "Plan my week")).toBe(true);
    expect(mergeSketch("Q?", "my idea")).toContain('Before you answer, here\'s my own take: "my idea"');
  });
});

function attempt(confidence: Confidence, verdict: Verdict, extra: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    id: Math.random().toString(36), threadId: "t", messageId: "m", question: "q", guess: "g", confidence, usedHint: false, pasted: false,
    grade: { is_attempt: true, agreement: verdict === "right" ? 95 : verdict === "close" ? 65 : 20, verdict, key_point: "", missing: "", feedback: "", hedged: false, reference_doubt: false },
    ts: now, localDate: "2026-12-09", category: "general_knowledge", answerType: "exact", kind: "guess", awarded: 20, ...extra,
  };
}

describe("Gut Score and stats (Section 13)", () => {
  it("starts in Learning", () => {
    expect(gutScore([])).toMatchObject({ tier: "Learning", kind: "starting" });
  });
  it("overconfident", () => {
    const list = [...Array(2).fill(attempt("certain", "right")), ...Array(4).fill(attempt("certain", "not_quite"))];
    const g = gutScore(list);
    expect(g.kind).toBe("overconfident");
    expect(g.insight).toBe("Your Certain calls land 33% of the time. Take a beat on those.");
  });
  it("underconfident", () => {
    const list = Array(5).fill(attempt("not_sure", "right"));
    expect(gutScore(list).kind).toBe("underconfident");
  });
  it("sharp unlocks x2", () => {
    const list = [...Array(9).fill(attempt("certain", "right")), attempt("certain", "close")];
    expect(gutScore(list)).toMatchObject({ tier: "Sharp", kind: "calibrated", insight: "When you're Certain, you're right 90% of the time." });
  });
  it("brain-first and hit rate for the week", () => {
    const r = weekRange("2026-12-09");
    expect(r).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    const eligible = [
      { id: "1", ts: 0, localDate: "2026-12-08", category: "x", guessedFirst: true },
      { id: "2", ts: 0, localDate: "2026-12-09", category: "x", guessedFirst: false },
      { id: "3", ts: 0, localDate: "2026-12-01", category: "x", guessedFirst: true },
    ];
    expect(brainFirstRate(eligible, r)).toEqual({ rate: 0.5, n: 2, first: 1 });
    const h = hitRate([attempt("certain", "right"), attempt("not_sure", "close"), attempt("not_sure", "not_quite"), attempt("not_sure", "right", { answerType: "subjective" })], r);
    expect(h).toMatchObject({ n: 3, right: 1 });
  });
  it("strengths need 5 graded guesses", () => {
    const list = [...Array(5).fill(attempt("certain", "right", { category: "cooking" })), ...Array(4).fill(attempt("certain", "right", { category: "math" }))];
    const s = strengths(list, [{ id: "c", question: "q", answer: "a", category: "grammar", firstSeen: "2026-12-01" }]);
    expect(s.top.map((t) => t.category)).toEqual(["cooking"]);
    expect(s.leaning).toBe("grammar");
  });
});

describe("greetings in front of a question", () => {
  it("strips a leading greeting and keeps the question", () => {
    expect(stripChatter("im good. how to say hello in french")).toBe("how to say hello in french");
    expect(stripChatter("Hi! Hey, what's the capital of Canada?")).toBe("what's the capital of Canada?");
    expect(stripChatter("how to say hello in french")).toBe("how to say hello in french");
    expect(stripChatter("Good question, but is a tomato a fruit?")).toBe("Good question, but is a tomato a fruit?");
    expect(stripChatter("hello. how is it going")).toBe("hello. how is it going");
    expect(localFilter(stripChatter("im good. how to say hello in french"))).toBeNull();
  });
});
