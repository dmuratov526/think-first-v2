export type Turn = { role: "user" | "assistant"; text: string };
export type Kind = "fact" | "choice";
export type Scored = { answer: string; match?: number; note?: string; mode: "live" | "demo" };

/**
 * Ask the assistant. Earlier turns of the chat go along so follow-ups and "thanks" are read in context.
 * A fact question with a guess attached also gets a 0 to 100 closeness score and a one-line note.
 * A choice question is answered around the person's pick and never scored.
 */
export async function ask(question: string, opts: { guess?: string; history?: Turn[]; kind?: Kind } = {}): Promise<Scored> {
  let res: Response;
  let data: Partial<Scored> & { error?: string };
  try {
    res = await fetch("/api/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, guess: opts.guess, history: opts.history ?? [], kind: opts.kind ?? "fact" }),
    });
    data = await res.json();
  } catch {
    throw new Error("Can't reach the assistant. Check your connection.");
  }
  if (!res.ok || !data.answer) throw new Error(data.error || "The assistant is unavailable.");
  return { answer: data.answer, match: data.match, note: data.note, mode: data.mode ?? "live" };
}
