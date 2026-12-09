import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { modelFor, provider, sleep, type Provider } from "@/lib/thinkfirst/ai/provider";
import { DEMO_LATENCY } from "@/lib/thinkfirst/demo/demoGrader";
import { demoAnswer } from "@/lib/thinkfirst/demo/fixtures";

/**
 * The Assistant route (Section 17.8): answers a message with the last turns of its chat.
 * Grading moved to /api/grade, so this route only answers.
 */

const ANSWER_RULES =
  "You answer small everyday questions. Earlier turns of the chat may come first: read the new message in their light, and answer thanks or small talk in a few words. Reply in two or three plain sentences. Give the answer first, then one useful detail if there is one. No lists, no headings, no emoji. Write plainly, like a person texting a friend: no em dashes, no 'Great question', no 'Here's the thing', no 'It's not just X, it's Y', no words like delve, crucial, navigate or elevate. When the person shares their own take before the question, follow what they ask for in the message. For personal symptoms, distress or emergencies, answer briefly and responsibly and point to a doctor or urgent help.";

type Turn = { role: "user" | "assistant"; text: string };
type Result = { answer: string; mode: "live" | "demo" } | { error: string; status: number };

async function askOpenAI(question: string, history: Turn[]): Promise<Result> {
  const client = new OpenAI();
  try {
    const completion = await client.chat.completions.create({
      model: modelFor("openai", "assistant"),
      max_tokens: 500,
      messages: [{ role: "system", content: ANSWER_RULES }, ...history.map((t) => ({ role: t.role, content: t.text })), { role: "user", content: question }],
    });
    const text = completion.choices[0]?.message?.content?.trim() || "";
    return { answer: text || "The assistant sent an empty reply.", mode: "live" };
  } catch (error) {
    if (error instanceof OpenAI.AuthenticationError) {
      console.warn("[answer] OPENAI_API_KEY was rejected, answering from demo text.");
      return { answer: demoAnswer(question), mode: "demo" };
    }
    if (error instanceof OpenAI.RateLimitError) return { error: "Rate limited or out of quota on the OpenAI account. Check Billing in the OpenAI dashboard.", status: 429 };
    if (error instanceof OpenAI.APIError) {
      console.error(`[answer] OpenAI error ${error.status}: ${error.message}`);
      return { error: `The assistant is unavailable (${error.status}).`, status: 502 };
    }
    return { error: "The assistant is unavailable.", status: 502 };
  }
}

async function askAnthropic(question: string, history: Turn[]): Promise<Result> {
  const model = modelFor("anthropic", "assistant");
  const messages = [...history.map((t) => ({ role: t.role, content: t.text })), { role: "user" as const, content: question }];
  try {
    const client = new Anthropic();
    // Sonnet 5.5 gets server-side refusal fallbacks; other models use the plain endpoint as before.
    const response = model.startsWith("claude-sonnet-5-5")
      ? await client.beta.messages.create({ model, max_tokens: 1000, system: ANSWER_RULES, output_config: { effort: "low" }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", messages })
      : await client.messages.create({ model, max_tokens: 1000, system: ANSWER_RULES, output_config: { effort: "low" }, messages });
    if (response.stop_reason === "refusal") return { answer: "The assistant did not answer this one.", mode: "live" };
    let text = "";
    for (const block of response.content) if (block.type === "text") text += block.text;
    return { answer: text.trim() || "The assistant sent an empty reply.", mode: "live" };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      console.warn("[answer] ANTHROPIC_API_KEY was rejected, answering from demo text.");
      return { answer: demoAnswer(question), mode: "demo" };
    }
    if (error instanceof Anthropic.RateLimitError) return { error: "Rate limited. Try again in a moment.", status: 429 };
    if (error instanceof Anthropic.APIError) {
      console.error(`[answer] Anthropic error ${error.status}: ${error.message}`);
      if (/credit balance/i.test(error.message)) return { error: "The Anthropic account has no credits. Add credits under Plans and Billing.", status: 402 };
      return { error: `The assistant is unavailable (${error.status}).`, status: 502 };
    }
    return { error: "The assistant is unavailable.", status: 502 };
  }
}

/** Keep well-formed turns only, the last six, alternating and starting with the person (the Anthropic API needs that). */
function cleanHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  const turns: Turn[] = [];
  for (const t of raw.slice(-6)) {
    if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.text !== "string" || !t.text.trim()) continue;
    const turn = { role: t.role as Turn["role"], text: t.text.slice(0, 2000) };
    if (turns.at(-1)?.role === turn.role) turns[turns.length - 1] = turn;
    else turns.push(turn);
  }
  while (turns[0]?.role === "assistant") turns.shift();
  // The new question is a user turn, so history must end with the assistant.
  while (turns.at(-1)?.role === "user") turns.pop();
  return turns;
}

export async function POST(request: Request) {
  let question = "";
  let history: Turn[] = [];
  let forceDemo = false;
  try {
    const body = (await request.json()) as { question?: unknown; history?: unknown; demo?: unknown };
    history = cleanHistory(body.history);
    question = typeof body.question === "string" ? body.question.trim().slice(0, 8000) : "";
    forceDemo = body.demo === true;
  } catch {
    return Response.json({ error: "Expected JSON with a question." }, { status: 400 });
  }
  if (!question) return Response.json({ error: "Question is empty." }, { status: 400 });

  const p: Provider = provider(forceDemo);
  let result: Result;
  if (p === "openai") result = await askOpenAI(question, history);
  else if (p === "anthropic") result = await askAnthropic(question, history);
  else {
    await sleep(DEMO_LATENCY.answer);
    result = { answer: demoAnswer(question), mode: "demo" };
  }

  if ("error" in result) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result);
}
