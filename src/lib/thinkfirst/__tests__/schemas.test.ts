import { describe, expect, it } from "vitest";
import { GradeOutput, parseJson, TriageOutput } from "../ai/schemas";

describe("model output schemas", () => {
  it("accepts 0/1 and string booleans from the triage model", () => {
    const raw = '{"answer_type":"exact","category":"general_knowledge","difficulty":1,"guessability":1,"sensitive":0,"time_sensitive":"false","is_followup":0,"is_new_topic":1,"route":"guess","reason":"x"}';
    const out = parseJson(TriageOutput, raw);
    expect(out).not.toBeNull();
    expect(out).toMatchObject({ sensitive: false, time_sensitive: false, is_followup: false, is_new_topic: true });
  });

  it("still rejects booleans it cannot read", () => {
    const raw = '{"answer_type":"exact","category":"other","difficulty":1,"guessability":1,"sensitive":"maybe","time_sensitive":false,"is_followup":false}';
    expect(parseJson(TriageOutput, raw)).toBeNull();
  });

  it("keeps defaults for missing grade flags", () => {
    const out = parseJson(GradeOutput, '{"is_attempt":1,"agreement":90,"verdict":"right"}');
    expect(out).toMatchObject({ is_attempt: true, hedged: false, reference_doubt: false });
  });
});
