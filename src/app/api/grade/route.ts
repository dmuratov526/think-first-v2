import { finalizeGrade, isAnomaly } from "@/lib/thinkfirst/ai/grade";
import { DISPUTE_SYSTEM, disputeUser, GRADE_SYSTEM, gradeUser, HINT_SYSTEM, hintUser, ONTRACK_SYSTEM, ontrackUser } from "@/lib/thinkfirst/ai/prompts";
import { complete, provider, sleep, type Provider, type Role } from "@/lib/thinkfirst/ai/provider";
import { DisputeOutput, GradeOutput, GradeRequest, HintOutput, OnTrackOutput, parseJson } from "@/lib/thinkfirst/ai/schemas";
import { TF } from "@/lib/thinkfirst/config";
import { DEMO_LATENCY, demoDispute, demoGrade, demoHint, demoOnTrack } from "@/lib/thinkfirst/demo/demoGrader";
import type { z } from "zod";

/**
 * Grading and its helpers (Section 17): mode grade | hint | restate | ontrack | dispute.
 * Every reply is validated; invalid JSON is retried once, then the call fails and the client keeps the try XP.
 */

async function ask<T>(p: Exclude<Provider, "demo">, role: Role, system: string, user: string, schema: z.ZodType<T>, timeoutMs: number, maxTokens = 300): Promise<T | null> {
  for (let i = 0; i < 2; i += 1) {
    const out = parseJson(schema, await complete(p, { role, system, user, maxTokens, timeoutMs, json: true }));
    if (out) return out;
  }
  return null;
}

const fail = (status = 502) => Response.json({ ok: false, error: "Couldn't reach the AI. Your XP is safe." }, { status });

export async function POST(request: Request) {
  let body: GradeRequest;
  try {
    const parsed = GradeRequest.safeParse(await request.json());
    if (!parsed.success) return fail(400);
    body = parsed.data;
  } catch {
    return fail(400);
  }
  const p = provider(body.demo);

  try {
    switch (body.mode) {
      case "grade":
      case "restate": {
        if (p === "demo") {
          await sleep(DEMO_LATENCY.grade);
          return Response.json({ ok: true, mode: "demo", grade: demoGrade(body.question, body.guess, body.reference, body.mode === "grade" ? body.answer_type : "short") });
        }
        const answerType = body.mode === "grade" ? body.answer_type : "short";
        const raw = await ask(p, "grade", GRADE_SYSTEM, gradeUser(body.question, body.guess, body.reference), GradeOutput, TF.grade.TIMEOUT_MS);
        if (!raw) return fail();
        let grade = finalizeGrade(raw, { guess: body.guess, answerType });
        // A 95+ on an exact answer that shares nothing with the key point gets one re-grade with the stronger model.
        if (isAnomaly(grade, body.guess, answerType)) {
          const again = await ask(p, "dispute", GRADE_SYSTEM, gradeUser(body.question, body.guess, body.reference), GradeOutput, TF.grade.TIMEOUT_MS).catch(() => null);
          if (again) grade = finalizeGrade(again, { guess: body.guess, answerType });
        }
        return Response.json({ ok: true, mode: "live", grade });
      }
      case "hint": {
        if (p === "demo") {
          await sleep(DEMO_LATENCY.grade);
          return Response.json({ ok: true, mode: "demo", hint: demoHint(body.question) });
        }
        const out = await ask(p, "grade", HINT_SYSTEM, hintUser(body.question, body.reference), HintOutput, 2000, 120);
        return out ? Response.json({ ok: true, mode: "live", hint: out.hint }) : fail();
      }
      case "ontrack": {
        if (p === "demo") {
          await sleep(DEMO_LATENCY.grade);
          return Response.json({ ok: true, mode: "demo", ...demoOnTrack(body.question, body.sketch, body.answer) });
        }
        const out = await ask(p, "grade", ONTRACK_SYSTEM, ontrackUser(body.sketch, body.answer), OnTrackOutput, TF.grade.TIMEOUT_MS, 120);
        return out ? Response.json({ ok: true, mode: "live", ...out }) : fail();
      }
      case "dispute": {
        if (p === "demo") {
          await sleep(DEMO_LATENCY.grade);
          return Response.json({ ok: true, mode: "demo", ...demoDispute(body.question, body.guess, body.reference) });
        }
        const out = await ask(p, "dispute", DISPUTE_SYSTEM, disputeUser(body.question, body.guess, body.reference, body.why), DisputeOutput, 8000, 200);
        return out ? Response.json({ ok: true, mode: "live", ...out }) : fail();
      }
    }
  } catch {
    return fail();
  }
}
