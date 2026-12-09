import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

/**
 * Decides whether the guess sheet should open for a message, and whether the question has a right answer.
 * Answers { decided: false } when no key is set or the model fails: the client then uses its own rules.
 */

const GATE_RULES = `You decide whether a chat app should ask the person to guess before the AI answers. The point is to keep people thinking for themselves on everyday questions, without getting in the way of a conversation.
Sort the new message into exactly one category:
- "question": a new question the person could form their own answer or opinion on. Everyday facts, quick math, food, cooking and storage, household, travel, general knowledge, etiquette, personal decisions. A new, unrelated question in the middle of a chat is still "question". When unsure, choose "question".
- "small_talk": thanks, greetings, reactions, emoji.
- "follow_up": continues the previous answer ("why?", "what about pizza", "are you sure?", "I changed my mind"). Needs an earlier answer in the chat.
- "about_ai": asks the AI about itself or about what it just said ("you like it?").
- "task": asks the AI to write, rewrite, translate or summarise text.
- "sensitive": symptoms, medicines and doses, diagnoses, pregnancy, mental health crises (topic Health); legal advice, rights, contracts, immigration (topic Legal); current events, live prices, the weather right now, sports scores and anything else that needs today's data (topic News); writing or debugging code (topic Coding). Food storage, cooking, arithmetic and tips are never sensitive.
kind is "choice" when the question has no single right answer: taste, preference, or a personal decision such as what to eat, wear, buy or give. Otherwise kind is "fact".
Respond with JSON only, in this exact shape: {"category": string, "kind": "fact" | "choice", "topic": null | "Health" | "Legal" | "News" | "Coding"}.`;

type Turn = { role: "user" | "assistant"; text: string };
type Gate = { ask: boolean; kind: "fact" | "choice"; topic: string | null };
const TOPICS = new Set(["Health", "Legal", "News", "Coding"]);

function prompt(message: string, history: Turn[]): string {
  const earlier = history.map((t) => `${t.role === "user" ? "Person" : "AI"}: ${t.text}`).join("\n");
  return `${earlier ? `Earlier in the chat:\n${earlier}\n\n` : "This is the first message of the chat.\n\n"}New message: ${message}`;
}

const CATEGORIES = new Set(["question", "small_talk", "follow_up", "about_ai", "task", "sensitive"]);

/** Only a named reason keeps the sheet closed: anything unclear opens it. */
function parse(text: string, hasHistory: boolean): Gate | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  try {
    const obj = JSON.parse(text.slice(start, end + 1)) as { category?: unknown; kind?: unknown; topic?: unknown };
    const category = typeof obj.category === "string" && CATEGORIES.has(obj.category) ? obj.category : "question";
    const topic = typeof obj.topic === "string" && TOPICS.has(obj.topic) ? obj.topic : null;
    const kind = obj.kind === "choice" ? "choice" : "fact";
    // A follow-up needs something to follow, and a sensitive question needs a topic.
    const open = category === "question" || (category === "follow_up" && !hasHistory) || (category === "sensitive" && !topic);
    return { ask: open, kind, topic: open ? null : topic };
  } catch {
    return null;
  }
}

async function viaOpenAI(content: string): Promise<string> {
  const completion = await new OpenAI().chat.completions.create({
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    max_tokens: 80,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: GATE_RULES },
      { role: "user", content },
    ],
  });
  return completion.choices[0]?.message?.content ?? "";
}

async function viaAnthropic(content: string): Promise<string> {
  const response = await new Anthropic().messages.create({
    model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
    max_tokens: 100,
    system: GATE_RULES,
    output_config: { effort: "low" },
    messages: [{ role: "user", content }],
  });
  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
}

export async function POST(request: Request) {
  let message = "";
  let history: Turn[] = [];
  try {
    const body = (await request.json()) as { message?: unknown; history?: unknown };
    message = typeof body.message === "string" ? body.message.trim() : "";
    if (Array.isArray(body.history)) {
      history = body.history
        .filter((t): t is Turn => !!t && (t.role === "user" || t.role === "assistant") && typeof t.text === "string")
        .slice(-6)
        .map((t) => ({ role: t.role, text: t.text.slice(0, 600) }));
    }
  } catch {
    return Response.json({ decided: false });
  }
  if (!message) return Response.json({ decided: false });

  try {
    const content = prompt(message, history);
    let text = "";
    if (process.env.OPENAI_API_KEY) text = await viaOpenAI(content);
    else if (process.env.ANTHROPIC_API_KEY) text = await viaAnthropic(content);
    else return Response.json({ decided: false });
    const gate = parse(text, history.length > 0);
    return Response.json(gate ? { decided: true, ...gate } : { decided: false });
  } catch (error) {
    console.warn("[gate] model call failed, the client falls back to its own rules:", error instanceof Error ? error.message : error);
    return Response.json({ decided: false });
  }
}
