import { z } from "zod";
import { CATEGORIES } from "../config";

/** A model boolean: small models sometimes answer 0/1 or "true"/"false" instead of true/false. */
const flag = z.preprocess((v) => (v === 1 || v === "1" || v === "true" ? true : v === 0 || v === "0" || v === "false" ? false : v), z.boolean());

/** What the triage model returns (Section 17.1). Route is recomputed on the server from the fields. */
export const TriageOutput = z.object({
  answer_type: z.enum(["exact", "short", "subjective"]),
  category: z.string().transform((c) => ((CATEGORIES as readonly string[]).includes(c) ? c : "other")),
  difficulty: z.coerce.number().int().min(1).max(5),
  guessability: z.coerce.number().min(0).max(1),
  sensitive: flag,
  time_sensitive: flag,
  is_followup: flag,
  is_new_topic: flag.default(true),
  route: z.enum(["guess", "sketch", "quiet"]).optional(),
  reason: z.string().max(200).default(""),
});
export type TriageOutput = z.infer<typeof TriageOutput>;

/** What the grader returns (Section 17.2). The server clamps, rounds and recomputes the verdict. */
export const GradeOutput = z.object({
  is_attempt: flag,
  agreement: z.coerce.number(),
  verdict: z.enum(["right", "close", "not_quite", "subjective"]),
  key_point: z.string().max(300).default(""),
  missing: z.string().max(300).default(""),
  feedback: z.string().max(300).default(""),
  hedged: flag.default(false),
  reference_doubt: flag.default(false),
});
export type GradeOutput = z.infer<typeof GradeOutput>;

export const HintOutput = z.object({ hint: z.string().min(1).max(200) });
export const OnTrackOutput = z.object({ on_track: flag, why: z.string().max(200).default("") });
export const DisputeOutput = z.object({ upheld: flag, reason: z.string().max(300).default("") });

/** Request bodies. User text is capped so a huge paste cannot blow up a prompt. */
const text = (max: number) => z.string().trim().min(1).max(max);

export const TriageRequest = z.object({
  message: text(4000),
  previous: z.string().max(4000).optional().nullable(),
  muted: z.array(z.string()).max(40).optional(),
  demo: z.boolean().optional(),
});
export type TriageRequest = z.infer<typeof TriageRequest>;

export const GradeRequest = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("grade"), question: text(4000), guess: text(2000), reference: text(8000), answer_type: z.enum(["exact", "short", "subjective"]).optional(), demo: z.boolean().optional() }),
  z.object({ mode: z.literal("hint"), question: text(4000), reference: text(8000), demo: z.boolean().optional() }),
  z.object({ mode: z.literal("restate"), question: text(4000), guess: text(2000), reference: text(8000), demo: z.boolean().optional() }),
  z.object({ mode: z.literal("ontrack"), sketch: text(2000), answer: text(8000), question: z.string().max(4000).optional(), demo: z.boolean().optional() }),
  z.object({ mode: z.literal("dispute"), question: text(4000), guess: text(2000), reference: text(8000), why: z.string().max(1000).optional(), demo: z.boolean().optional() }),
]);
export type GradeRequest = z.infer<typeof GradeRequest>;

/** Pull the first JSON object out of a model reply and validate it. Null when it does not fit. */
export function parseJson<T>(schema: z.ZodType<T>, raw: string): T | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const r = schema.safeParse(JSON.parse(raw.slice(start, end + 1)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
