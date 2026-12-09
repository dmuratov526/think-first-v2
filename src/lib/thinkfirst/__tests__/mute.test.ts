import { describe, expect, it } from "vitest";
import { withMute } from "../client";
import type { TriageResult } from "../types";

const t: TriageResult = { route: "guess", answer_type: "exact", category: "general_knowledge", difficulty: 1, guessability: 1, sensitive: false, time_sensitive: false, is_followup: false, is_new_topic: true, reason: "", source: "ai" };

describe("muted topics", () => {
  it("quiets a muted category when read, and leaves the stored result alone", () => {
    expect(withMute(t, ["general_knowledge"])?.route).toBe("quiet");
    expect(t.route).toBe("guess");
    expect(withMute(t, [])?.route).toBe("guess");
    expect(withMute(t, ["cooking"])?.route).toBe("guess");
    expect(withMute(null, ["general_knowledge"])).toBeNull();
  });
});
