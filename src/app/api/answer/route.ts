import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { demoAnswer, demoChoice, demoMatch } from "@/lib/demo";

const ANSWER_RULES =
  "You answer small everyday questions. Earlier turns of the chat may come first: read the new message in their light, and answer thanks or small talk in a few words. Reply in two or three plain sentences. Give the answer first, then one useful detail if there is one. No lists, no headings, no emoji. Write plainly, like a person texting a friend: no em dashes, no 'Great question', no 'Here's the thing', no 'It's not just X, it's Y', no words like delve, crucial, navigate or elevate.";

const SCORE_RULES =
  "The person wrote their own guess before asking. After answering, compare their guess with your answer and score how close it is from 0 to 100: 100 means the guess has the same substance as your answer, 50 means partly right or missing a key part, 0 means wrong or empty. Judge meaning, not wording. When the question asks for a personal choice or taste, there is no wrong pick: score how reasonable the person's own choice is, not whether it matches yours. Then write one short sentence (under 15 words) saying what the guess got right or missed. " +
  'Respond with JSON only, in this exact shape: {"answer": string, "match": number, "note": string}';

const CHOICE_RULES =
  "This question has no single right answer, it is a matter of taste or a personal decision. Do not pretend one option is correct and do not dodge with 'both are good'. If the person shared their own pick, back it with one reason and at most one trade-off, and do not talk them out of it. If they did not, name the one or two things that decide it, then give a default pick for when they cannot decide.";

type Kind = "fact" | "choice";

type Scored = { answer: string; match?: number; note?: string };
type Turn = { role: "user" | "assistant"; text: string };
type Result = (Scored & { mode: "live" | "demo" }) | { error: string; status: number };

function userContent(question: string, guess: string | null, kind: Kind): string {
  if (!guess) return question;
  return kind === "choice" ? `Question: ${question}\n\nThe person's own pick: ${guess}` : `Question: ${question}\n\nThe person's own guess: ${guess}`;
}

/** Choice questions are answered around the person's pick and never scored. */
function system(guess: string | null, kind: Kind): string {
  if (kind === "choice") return `${ANSWER_RULES} ${CHOICE_RULES}`;
  return guess ? `${ANSWER_RULES} ${SCORE_RULES}` : ANSWER_RULES;
}

function parseScored(text: string): Scored {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return { answer: text.trim() };
  try {
    const obj = JSON.parse(text.slice(start, end + 1)) as Partial<Scored>;
    const match = typeof obj.match === "number" ? Math.max(0, Math.min(100, Math.round(obj.match))) : undefined;
    return { answer: typeof obj.answer === "string" ? obj.answer.trim() : text.trim(), match, note: typeof obj.note === "string" ? obj.note.trim() : undefined };
  } catch {
    return { answer: text.trim() };
  }
}

function demo(question: string, guess: string | null, kind: Kind = "fact"): Result {
  if (kind === "choice") return { answer: demoChoice(question, guess) ?? demoAnswer(question), mode: "demo" };
  const answer = demoAnswer(question);
  if (!guess) return { answer, mode: "demo" };
  return { answer, ...demoMatch(guess, answer), mode: "demo" };
}

async function askOpenAI(question: string, guess: string | null, history: Turn[], kind: Kind): Promise<Result> {
  const scored = !!guess && kind === "fact";
  const client = new OpenAI();
  try {
    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      max_tokens: 400,
      ...(scored ? { response_format: { type: "json_object" as const } } : {}),
      messages: [
        { role: "system", content: system(guess, kind) },
        ...history.map((t) => ({ role: t.role, content: t.text })),
        { role: "user", content: userContent(question, guess, kind) },
      ],
    });
    const text = completion.choices[0]?.message?.content?.trim() || "";
    if (!text) return { answer: "The assistant sent an empty reply.", mode: "live" };
    return { ...(scored ? parseScored(text) : { answer: text }), mode: "live" };
  } catch (error) {
    if (error instanceof OpenAI.AuthenticationError) {
      console.warn("[answer] OPENAI_API_KEY was rejected, answering from demo text.");
      return demo(question, guess, kind);
    }
    if (error instanceof OpenAI.RateLimitError) {
      return { error: "Rate limited or out of quota on the OpenAI account. Check Billing in the OpenAI dashboard.", status: 429 };
    }
    if (error instanceof OpenAI.APIError) {
      console.error(`[answer] OpenAI error ${error.status}: ${error.message}`);
      return { error: `The assistant is unavailable (${error.status}).`, status: 502 };
    }
    return { error: "The assistant is unavailable.", status: 502 };
  }
}

async function askAnthropic(question: string, guess: string | null, history: Turn[], kind: Kind): Promise<Result> {
  const scored = !!guess && kind === "fact";
  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      max_tokens: 600,
      system: system(guess, kind),
      output_config: { effort: "low" },
      messages: [...history.map((t) => ({ role: t.role, content: t.text })), { role: "user", content: userContent(question, guess, kind) }],
    });
    if (response.stop_reason === "refusal") return { answer: "The assistant did not answer this one.", mode: "live" };
    const text = response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("")
      .trim();
    if (!text) return { answer: "The assistant sent an empty reply.", mode: "live" };
    return { ...(scored ? parseScored(text) : { answer: text }), mode: "live" };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      console.warn("[answer] ANTHROPIC_API_KEY was rejected, answering from demo text.");
      return demo(question, guess, kind);
    }
    if (error instanceof Anthropic.RateLimitError) return { error: "Rate limited. Try again in a moment.", status: 429 };
    if (error instanceof Anthropic.APIError) {
      console.error(`[answer] Anthropic error ${error.status}: ${error.message}`);
      if (/credit balance/i.test(error.message)) {
        return { error: "The Anthropic account has no credits. Add credits under Plans and Billing.", status: 402 };
      }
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
  let guess: string | null = null;
  let history: Turn[] = [];
  let kind: Kind = "fact";
  try {
    const body = (await request.json()) as { question?: unknown; guess?: unknown; history?: unknown; kind?: unknown };
    kind = body.kind === "choice" ? "choice" : "fact";
    history = cleanHistory(body.history);
    question = typeof body.question === "string" ? body.question.trim() : "";
    guess = typeof body.guess === "string" && body.guess.trim() ? body.guess.trim() : null;
  } catch {
    return Response.json({ error: "Expected JSON with a question." }, { status: 400 });
  }
  if (!question) return Response.json({ error: "Question is empty." }, { status: 400 });

  // Provider by configured key: OpenAI first, then Anthropic, otherwise demo text.
  let result: Result;
  if (process.env.OPENAI_API_KEY) result = await askOpenAI(question, guess, history, kind);
  else if (process.env.ANTHROPIC_API_KEY) result = await askAnthropic(question, guess, history, kind);
  else result = demo(question, guess, kind);

  if ("error" in result) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result);
}
