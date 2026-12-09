/** Canned answers and a word-overlap score, used when no API key is configured. */
const DEMO: Array<{ match: RegExp; answer: string }> = [
  {
    match: /mom|mum|birthday|gift/i,
    answer:
      "A few ideas for her 60th: a photo book of family memories, a weekend trip together, or a piece of jewelry with her birth year engraved.",
  },
  {
    match: /green tea|steep/i,
    answer: "Green tea steeps for 2 to 3 minutes in water around 80°C. Longer or hotter and it turns bitter.",
  },
  {
    match: /dishwasher/i,
    answer: "Only if your electricity plan has cheaper off-peak hours. On a flat rate the time of day makes no difference.",
  },
  {
    match: /flowers/i,
    answer: "Most cut flowers last 7 to 10 days. Trimming the stems and changing the water every two days gets you to the longer end.",
  },
  {
    match: /mile/i,
    answer: "A mile is longer. One mile is about 1.61 km, so it beats 1.5 km by roughly 110 metres.",
  },
  {
    match: /egg/i,
    answer:
      "For a soft, jammy yolk, boil the egg for about 6 to 7 minutes, then move it to cold water for a minute so it stops cooking.",
  },
  {
    match: /lol ok|rude|reply/i,
    answer:
      "On its own, \"lol ok\" can read as dismissive, especially in a text. Adding a few words, like \"lol ok, sounds good\", makes it land as friendly.",
  },
  {
    match: /18\s*%.*62|62.*18\s*%|tip/i,
    answer: "18% of $62 is $11.16. A quick way to get there: 10% is $6.20, 8% is $4.96, and together that is $11.16.",
  },
  {
    match: /pasta|fridge|leftover/i,
    answer: "Cooked pasta keeps 3 to 5 days in a sealed container in the fridge. Throw it out sooner if it smells sour or turns slimy.",
  },
  {
    match: /subject line|email/i,
    answer:
      "Shorter usually wins. Lead with the specific thing the reader gets or needs to do, and drop any word that does not change the meaning.",
  },
];

/** Demo answers for a question of taste: back the person's pick, never call it wrong. */
export function demoChoice(question: string, pick: string | null): string | null {
  if (/tacos|pasta or/i.test(question)) {
    if (!pick) return "It comes down to time and appetite: pasta is easier when you are tired, tacos are more fun to share. If you cannot decide, go with tacos.";
    return /taco/i.test(pick)
      ? "Tacos are a good call: quick to put together and everyone builds their own. The only catch is a bit more chopping than a pot of pasta."
      : `${pick.trim().replace(/^./, (c) => c.toUpperCase())} works: it is the easy, filling option for a weeknight. The trade-off is that it is less fun to share than tacos.`;
  }
  if (/mom|mum|birthday|gift/i.test(question) && pick) {
    return `${pick.trim().replace(/^./, (c) => c.toUpperCase())} is a thoughtful pick, the kind of gift that shows you paid attention. If you want to add something, a handwritten card goes a long way.`;
  }
  return null;
}

export function demoAnswer(question: string): string {
  const hit = DEMO.find((d) => d.match.test(question));
  if (hit) return hit.answer;
  return "This is demo mode, so there is no live answer for that question. Add an API key to .env.local to get real answers. The sample questions on the start screen have built-in answers.";
}

const STOP = new Set(["the", "a", "an", "to", "of", "and", "or", "it", "is", "in", "for", "on", "then", "that", "this", "with", "you", "your", "i", "so", "if", "about"]);

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9$%. ]/g, " ")
      .split(/\s+/)
      .map((w) => w.replace(/\.$/, ""))
      .filter((w) => w.length > 1 && !STOP.has(w)),
  );
}

/** Rough closeness for demo mode: share of the guess's content words that also appear in the answer. */
export function demoMatch(guess: string, answer: string): { match: number; note: string } {
  const g = words(guess);
  const a = words(answer);
  if (g.size === 0) return { match: 0, note: "Nothing to compare." };
  let shared = 0;
  for (const w of g) if (a.has(w)) shared += 1;
  const match = Math.min(100, Math.round((shared / g.size) * 100) + 10);
  return { match, note: "" };
}
