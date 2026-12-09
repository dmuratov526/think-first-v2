import { describe, expect, it } from "vitest";
import * as P from "../ai/prompts";

// OpenAI's JSON mode rejects a request whose messages never say "JSON", so every system prompt must.
describe("system prompts", () => {
  it("all ask for JSON by name", () => {
    const prompts = Object.entries(P).filter(([k, v]) => k.endsWith("_SYSTEM") && typeof v === "string");
    expect(prompts.length).toBeGreaterThanOrEqual(5);
    for (const [k, v] of prompts) expect(v, k).toMatch(/JSON/);
  });
});
