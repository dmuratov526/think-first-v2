import { TRIAGE_SYSTEM, triageUser } from "@/lib/thinkfirst/ai/prompts";
import { complete, provider, sleep } from "@/lib/thinkfirst/ai/provider";
import { parseJson, TriageOutput, TriageRequest } from "@/lib/thinkfirst/ai/schemas";
import { DEMO_LATENCY, demoTriage, routeFrom } from "@/lib/thinkfirst/demo/demoGrader";
import { localFilter } from "@/lib/thinkfirst/triage/localFilter";
import type { TriageResult } from "@/lib/thinkfirst/types";

/**
 * Decides whether a message gets a Guess card, a Sketch card or nothing (Section 7.2).
 * Answers { ok: false } on any failure: the client then sends the message untouched (fail open).
 */
export async function POST(request: Request) {
  let body: TriageRequest;
  try {
    const parsed = TriageRequest.safeParse(await request.json());
    if (!parsed.success) return Response.json({ ok: false });
    body = parsed.data;
  } catch {
    return Response.json({ ok: false });
  }
  const muted = new Set(body.muted ?? []);
  const finish = (t: TriageResult) => Response.json({ ok: true, triage: muted.has(t.category) && t.route !== "quiet" ? { ...t, route: "quiet", reason: "muted category" } : t });

  const local = localFilter(body.message);
  if (local) {
    return finish({ route: "quiet", answer_type: "short", category: "other", difficulty: 1, guessability: 0, sensitive: local.sensitive, time_sensitive: local.time_sensitive, is_followup: local.is_followup, is_new_topic: !body.previous, reason: local.reason, source: "local" });
  }

  const p = provider(body.demo);
  if (p === "demo") {
    await sleep(DEMO_LATENCY.triage);
    return finish(demoTriage(body.message, body.previous));
  }

  const user = triageUser(body.message, body.previous);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const text = await complete(p, { role: "triage", system: TRIAGE_SYSTEM, user, maxTokens: 300, timeoutMs: 2500, json: true });
      const out = parseJson(TriageOutput, text);
      if (!out) continue; // retry invalid JSON once
      const fields = {
        answer_type: out.answer_type,
        category: out.category,
        difficulty: out.difficulty as TriageResult["difficulty"],
        guessability: out.guessability,
        sensitive: out.sensitive,
        time_sensitive: out.time_sensitive,
        is_followup: out.is_followup,
        is_new_topic: body.previous ? out.is_new_topic : true,
      };
      // The route is recomputed from the fields; the model's own route is ignored.
      return finish({ ...fields, route: routeFrom(fields), reason: out.reason.slice(0, 120), source: "ai" });
    } catch {
      return Response.json({ ok: false });
    }
  }
  return Response.json({ ok: false });
}
