/**
 * Server-only model access for triage, grading, hints, on-track checks and disputes (Section 17.8).
 * TF_AI_PROVIDER picks demo | anthropic | openai. Without it the app keeps its earlier order:
 * OpenAI when its key is set, then Anthropic, else demo. Keys never leave the server.
 */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

export type Provider = "demo" | "anthropic" | "openai";
export type Role = "triage" | "grade" | "dispute" | "assistant";

export function provider(forceDemo = false): Provider {
  if (forceDemo) return "demo";
  const chosen = process.env.TF_AI_PROVIDER?.toLowerCase();
  if (chosen === "demo") return "demo";
  if (chosen === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (chosen === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return "demo";
}

const ENV: Record<Role, string> = {
  triage: "TF_TRIAGE_MODEL",
  grade: "TF_GRADE_MODEL",
  dispute: "TF_DISPUTE_MODEL",
  assistant: "TF_ASSISTANT_MODEL",
};

export function modelFor(p: Exclude<Provider, "demo">, role: Role): string {
  const own = process.env[ENV[role]];
  if (own) return own;
  if (p === "openai") return process.env.OPENAI_MODEL || "gpt-4o-mini";
  if (role === "assistant") return process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  if (role === "dispute") return "claude-sonnet-5-5";
  return "claude-haiku-5-5";
}

export class ProviderError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

type Call = { role: Role; system: string; user: string; maxTokens: number; timeoutMs: number; json?: boolean };

/** One model call. Returns the reply text. Throws on timeout, refusal or an API error. */
export async function complete(p: Exclude<Provider, "demo">, call: Call): Promise<string> {
  const model = modelFor(p, call.role);
  const started = Date.now();
  try {
    if (p === "openai") {
      const client = new OpenAI({ timeout: call.timeoutMs, maxRetries: 0 });
      const res = await client.chat.completions.create({
        model,
        max_tokens: call.maxTokens,
        temperature: 0,
        ...(call.json ? { response_format: { type: "json_object" as const } } : {}),
        messages: [
          { role: "system", content: call.system },
          { role: "user", content: call.user },
        ],
      });
      return res.choices[0]?.message?.content?.trim() ?? "";
    }
    const client = new Anthropic({ timeout: call.timeoutMs, maxRetries: 0 });
    const opts = { timeout: call.timeoutMs, maxRetries: 0 };
    // Sonnet models get server-side refusal fallbacks; Haiku has none, so it uses the plain endpoint.
    const res = model.startsWith("claude-sonnet-5-5")
      ? await client.beta.messages.create(
          {
            model,
            max_tokens: call.maxTokens,
            system: call.system,
            output_config: { effort: "low" },
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            messages: [{ role: "user", content: call.user }],
          },
          opts,
        )
      : await client.messages.create(
          { model, max_tokens: call.maxTokens, system: call.system, output_config: { effort: "low" }, messages: [{ role: "user", content: call.user }] },
          opts,
        );
    if (res.stop_reason === "refusal") throw new ProviderError("The model declined this one.", 422);
    let text = "";
    for (const block of res.content) if (block.type === "text") text += block.text;
    return text.trim();
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Anthropic.APIConnectionTimeoutError || error instanceof OpenAI.APIConnectionTimeoutError) throw new ProviderError("timeout", 504);
    if (error instanceof Anthropic.RateLimitError || error instanceof OpenAI.RateLimitError) throw new ProviderError("rate limited", 429);
    if (error instanceof Anthropic.APIError || error instanceof OpenAI.APIError) throw new ProviderError(`model error ${error.status ?? ""}`.trim(), 502);
    throw new ProviderError(error instanceof Error ? error.message : "model error", 502);
  } finally {
    if (process.env.NODE_ENV === "development") console.info(`[tf] ${p} ${call.role} ${model} ${Date.now() - started} ms`);
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
