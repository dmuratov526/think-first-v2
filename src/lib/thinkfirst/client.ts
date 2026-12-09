/**
 * Browser-side calls to the Think First routes. Every call has a timeout and fails open: a failure returns null
 * and the caller carries on (the message sends, the try XP is kept).
 */
import { TF } from "./config";
import { textHash } from "./triage/localFilter";
import type { GradeResult, TriageResult } from "./types";

export type Turn = { role: "user" | "assistant"; text: string };

async function post<T>(url: string, body: unknown, timeoutMs: number, signal?: AbortSignal): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal });
    const data = (await res.json()) as T & { ok?: boolean };
    if (!res.ok || data.ok === false) return null;
    return data;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

// ───────── triage with a prefetch cache ─────────

const cache = new Map<string, { at: number; result: TriageResult | null; pending?: Promise<TriageResult | null> }>();
const keyFor = (text: string, previous: string | null) => `${textHash(text)}:${previous ? textHash(previous) : ""}`;

/**
 * Muted topics are applied when a result is read, never stored in the cache:
 * unmuting a topic then works at once, without a reload.
 */
export function withMute(t: TriageResult | null, muted: string[]): TriageResult | null {
  return t && t.route !== "quiet" && muted.includes(t.category) ? { ...t, route: "quiet", reason: "muted category" } : t;
}

export function triageCached(text: string, previous: string | null, muted: string[] = []): TriageResult | null | undefined {
  const hit = cache.get(keyFor(text, previous));
  return hit && !hit.pending ? withMute(hit.result, muted) : undefined;
}

/** Ask the triage route, sharing one request per text. No timeout of its own beyond 5 s: callers race it. */
export function triage(text: string, previous: string | null, opts: { muted: string[]; demo: boolean }): Promise<TriageResult | null> {
  const key = keyFor(text, previous);
  const hit = cache.get(key);
  if (hit?.pending) return hit.pending.then((t) => withMute(t, opts.muted));
  if (hit) return Promise.resolve(withMute(hit.result, opts.muted));
  // The server gets no muted list, so the cached result stays the model's own call.
  const pending = post<{ triage: TriageResult }>("/api/triage", { message: text, previous, muted: [], demo: opts.demo }, 5000).then((r) => {
    cache.set(key, { at: Date.now(), result: r?.triage ?? null });
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
    return r?.triage ?? null;
  });
  cache.set(key, { at: Date.now(), result: null, pending });
  return pending.then((t) => withMute(t, opts.muted));
}

/** Triage at send time: the cached result, or wait at most 600 ms. Null means send normally. */
export async function triageForSend(text: string, previous: string | null, opts: { muted: string[]; demo: boolean }): Promise<TriageResult | null> {
  const cached = triageCached(text, previous, opts.muted);
  if (cached !== undefined) return cached;
  const timeout = new Promise<null>((r) => window.setTimeout(() => r(null), TF.triage.TIMEOUT_MS));
  return Promise.race([triage(text, previous, opts), timeout]);
}

// ───────── assistant ─────────

export type Answer = { answer: string; mode: "live" | "demo" };

export async function answer(question: string, history: Turn[], demo: boolean): Promise<Answer> {
  let res: Response;
  let data: Partial<Answer> & { error?: string };
  try {
    res = await fetch("/api/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, history, demo }) });
    data = await res.json();
  } catch {
    throw new Error("Can't reach the assistant. Check your connection.");
  }
  if (!res.ok || !data.answer) throw new Error(data.error || "The assistant is unavailable.");
  return { answer: data.answer, mode: data.mode ?? "live" };
}

// ───────── grading ─────────

export async function grade(question: string, guess: string, reference: string, answerType: string, demo: boolean): Promise<GradeResult | null> {
  const r = await post<{ grade: GradeResult }>("/api/grade", { mode: "grade", question, guess, reference, answer_type: answerType, demo }, TF.grade.TIMEOUT_MS);
  return r?.grade ?? null;
}

export async function hint(question: string, reference: string, demo: boolean): Promise<string | null> {
  const r = await post<{ hint: string }>("/api/grade", { mode: "hint", question, reference, demo }, 2500);
  return r?.hint ?? null;
}

export async function restate(question: string, guess: string, reference: string, demo: boolean): Promise<GradeResult | null> {
  const r = await post<{ grade: GradeResult }>("/api/grade", { mode: "restate", question, guess, reference, demo }, TF.grade.TIMEOUT_MS);
  return r?.grade ?? null;
}

export async function onTrack(question: string, sketch: string, answerText: string, demo: boolean): Promise<boolean | null> {
  const r = await post<{ on_track: boolean }>("/api/grade", { mode: "ontrack", question, sketch, answer: answerText, demo }, TF.grade.TIMEOUT_MS);
  return r ? r.on_track : null;
}

export async function dispute(question: string, guess: string, reference: string, why: string, demo: boolean): Promise<{ upheld: boolean; reason: string } | null> {
  return post<{ upheld: boolean; reason: string }>("/api/grade", { mode: "dispute", question, guess, reference, why: why || undefined, demo }, 10000);
}
