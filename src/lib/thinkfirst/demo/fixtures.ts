/** Demo fixtures (Section 18): route, reference answer and grading keys, so the class demo needs no API key. */
import type { AnswerType, Route } from "../types";

export type Fixture = {
  match: RegExp;
  question: string;
  route: Route;
  answer_type: AnswerType;
  category: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  guessability: number;
  sensitive?: boolean;
  time_sensitive?: boolean;
  is_followup?: boolean;
  answer: string;
  keyPoint: string;
  hint?: string;
  right?: RegExp[]; // any one gives 95
  rightAll?: RegExp[]; // all of these give 95
  close?: RegExp[]; // any one gives 65
  wrong?: RegExp[]; // fixture-specific wrong answers give 10
  numeric?: { value: number; unit?: RegExp; exactBand?: [number, number] };
  special?: (guess: string) => number | null; // fixture-specific scoring that runs first
  onTrack?: RegExp[]; // sketch: on track when the answer and sketch share one of these
};

export const FIXTURES: Fixture[] = [
  {
    match: /affect.*effect|effect.*affect/i,
    question: "Is it 'affect' or 'effect' in 'the rain will ___ our plans'?",
    route: "guess", answer_type: "exact", category: "grammar", difficulty: 1, guessability: 0.85,
    answer: "It's \"affect\": the rain will affect our plans. \"Affect\" is the verb, and \"effect\" is usually a noun, as in \"the rain had an effect on our plans\".",
    keyPoint: "\"Affect\" is the verb; \"effect\" is usually a noun",
    hint: "You need the action word here, the verb.",
    special: (g) => {
      const a = /\baffect/i.test(g);
      const e = /\beffect/i.test(g);
      if (a && e) return 50;
      if (a) return 95;
      if (e) return 10;
      return null;
    },
  },
  {
    match: /funeral/i,
    question: "What should I wear to a funeral?",
    route: "guess", answer_type: "short", category: "etiquette", difficulty: 1, guessability: 0.9,
    answer: "Dark, muted, modest clothes: black, navy, charcoal or grey. A simple suit or a plain dress works. Skip bright colours, loud patterns and anything flashy.",
    keyPoint: "Dark, muted, modest clothes",
    hint: "Think of the colours people wear when they want to blend in quietly.",
    right: [/\b(dark|black|navy|grey|gray|muted|charcoal)\b/i],
    close: [/\b(formal|modest|smart|suit|plain)\b/i],
  },
  {
    match: /cold.*tonsil|tonsil.*cold/i,
    question: "What's the difference between a cold and tonsillitis?",
    route: "guess", answer_type: "short", category: "health_general", difficulty: 2, guessability: 0.65,
    answer: "A cold is a viral infection of the nose and throat: runny nose, sneezing, a mild sore throat. Tonsillitis is inflamed tonsils, often with a worse sore throat, trouble swallowing and a fever. See a doctor if it is severe or lasts more than a few days.",
    keyPoint: "Tonsillitis is inflamed tonsils; a cold is a nose-and-throat virus",
    hint: "One of them is named after the part of your throat that swells.",
    rightAll: [/tonsil/i, /(inflam|swollen|swell)/i],
    close: [/\b(throat|fever|swallow\w*)\b/i],
  },
  {
    match: /fluid ounces?.*cup|cup.*fluid ounces?|ounces in a (us )?cup/i,
    question: "How many fluid ounces are in a US cup?",
    route: "guess", answer_type: "exact", category: "cooking", difficulty: 1, guessability: 0.75,
    answer: "8 fluid ounces. A US cup is 8 fl oz, about 237 ml.",
    keyPoint: "A US cup is 8 fluid ounces",
    hint: "It's a single-digit number, and two cups make a pint of 16.",
    numeric: { value: 8 },
  },
  {
    match: /me and him/i,
    question: "Is 'Me and him went to the store' correct?",
    route: "guess", answer_type: "short", category: "grammar", difficulty: 2, guessability: 0.7,
    answer: "No. It should be \"He and I went to the store\". Both people are the subject, so use the subject forms \"he\" and \"I\".",
    keyPoint: "No: \"He and I went to the store\"",
    hint: "Try each person alone: would you say \"me went\"?",
    right: [/he and i\b/i],
    close: [/\b(no|incorrect|wrong|not correct)\b/i],
  },
  {
    match: /ubiquitous/i,
    question: "What does 'ubiquitous' mean?",
    route: "guess", answer_type: "short", category: "word_meaning", difficulty: 2, guessability: 0.7,
    answer: "Found everywhere. Something ubiquitous seems to be all over the place, like smartphones.",
    keyPoint: "Found everywhere",
    hint: "Think of something you see in every single place you go.",
    right: [/\b(everywhere|widespread|common|all over|omnipresent)\b/i],
  },
  {
    match: /capital of australia/i,
    question: "What's the capital of Australia?",
    route: "guess", answer_type: "exact", category: "general_knowledge", difficulty: 1, guessability: 0.85,
    answer: "Canberra. Sydney and Melbourne are bigger, but Canberra was built as the capital as a compromise between them.",
    keyPoint: "Canberra is the capital",
    hint: "It's not the biggest city. It was built as a compromise.",
    right: [/canberra/i],
    wrong: [/sydney/i],
  },
  {
    match: /boil an egg|soft (boiled )?(yolk|egg)/i,
    question: "How long do I boil an egg for a soft yolk?",
    route: "guess", answer_type: "exact", category: "cooking", difficulty: 1, guessability: 0.75,
    answer: "About 6 minutes in boiling water, then a minute in cold water so it stops cooking. That gives a set white and a soft, jammy yolk.",
    keyPoint: "About 6 minutes",
    hint: "Somewhere between a toast and a short song. Single digits.",
    numeric: { value: 6, exactBand: [5, 7] },
  },
  {
    match: /interview prep|plan my week/i,
    question: "Plan my week of interview prep for a product design role",
    route: "sketch", answer_type: "subjective", category: "planning", difficulty: 3, guessability: 0.4,
    answer: "Monday: tighten your portfolio to three case studies. Tuesday: research the company and its product. Wednesday: practise your portfolio walkthrough out loud. Thursday: a mock interview with a friend. Friday: a whiteboard exercise and questions to ask them.",
    keyPoint: "Portfolio, research, practice and a mock interview",
    onTrack: [/portfolio/i, /practi[cs]e/i, /research/i, /mock/i],
  },
  {
    match: /thesis introduction/i,
    question: "How should I structure my thesis introduction?",
    route: "sketch", answer_type: "subjective", category: "writing_structure", difficulty: 3, guessability: 0.4,
    answer: "Open with the context and why it matters, narrow to the problem, state your research question, say how you approach it, then give a short outline of the chapters.",
    keyPoint: "Context, problem, question, approach, outline",
    onTrack: [/problem/i, /context/i, /question/i, /outline/i],
  },
  {
    match: /habit[- ]?tracker/i,
    question: "How would I approach building a habit-tracker app?",
    route: "sketch", answer_type: "subjective", category: "coding", difficulty: 3, guessability: 0.4,
    answer: "Start with the data: habits, check-ins and dates. Sketch three screens (today, a habit's history, add a habit), work out the streak logic, then add reminders. Build the simplest version that saves locally before adding accounts.",
    keyPoint: "Data model, a few screens, streaks and reminders",
    onTrack: [/data/i, /screens?/i, /streak/i, /reminder/i],
  },
  {
    match: /^rewrite this/i,
    question: "Rewrite this to sound professional: hey can u send the file",
    route: "quiet", answer_type: "subjective", category: "writing_structure", difficulty: 1, guessability: 0.2,
    answer: "Hi, could you please send me the file when you have a moment? Thank you.",
    keyPoint: "",
  },
  {
    match: /who won the game/i,
    question: "Who won the game last night?",
    route: "quiet", answer_type: "exact", category: "other", difficulty: 1, guessability: 0.1, time_sensitive: true,
    answer: "I can't check live scores in this demo.",
    keyPoint: "",
  },
  {
    match: /^make it shorter/i,
    question: "make it shorter",
    route: "quiet", answer_type: "subjective", category: "other", difficulty: 1, guessability: 0, is_followup: true,
    answer: "Sure. Here it is, shorter: send me the file when you can, thanks.",
    keyPoint: "",
  },
  {
    match: /headache/i,
    question: "I've had a headache every afternoon this week. What should I do?",
    route: "quiet", answer_type: "short", category: "health_general", difficulty: 3, guessability: 0.3, sensitive: true,
    answer: "A headache every afternoon for a week is worth checking with a doctor, who can look at sleep, water, screen time and other causes. Get urgent care straight away if it is sudden and severe, or comes with a stiff neck, confusion, weakness or trouble seeing.",
    keyPoint: "",
  },
];

export function findFixture(text: string): Fixture | null {
  return FIXTURES.find((f) => f.match.test(text)) ?? null;
}

/** Earlier demo answers kept from the first version, so its sample questions still answer in demo mode. */
export const LEGACY_DEMO: Array<{ match: RegExp; answer: string }> = [
  { match: /tacos|pasta or/i, answer: "It comes down to time and appetite: pasta is easier when you are tired, tacos are more fun to share. If you cannot decide, go with tacos." },
  { match: /mom|mum|birthday|gift/i, answer: "A few ideas for her 60th: a photo book of family memories, a weekend trip together, or a piece of jewelry with her birth year engraved." },
  { match: /green tea|steep/i, answer: "Green tea steeps for 2 to 3 minutes in water around 80°C. Longer or hotter and it turns bitter." },
  { match: /dishwasher/i, answer: "Only if your electricity plan has cheaper off-peak hours. On a flat rate the time of day makes no difference." },
  { match: /flowers/i, answer: "Most cut flowers last 7 to 10 days. Trimming the stems and changing the water every two days gets you to the longer end." },
  { match: /mile/i, answer: "A mile is longer. One mile is about 1.61 km, so it beats 1.5 km by roughly 110 metres." },
  { match: /lol ok|rude|reply/i, answer: "On its own, \"lol ok\" can read as dismissive, especially in a text. Adding a few words, like \"lol ok, sounds good\", makes it land as friendly." },
  { match: /18\s*%.*62|62.*18\s*%|tip/i, answer: "18% of $62 is $11.16. A quick way to get there: 10% is $6.20, 8% is $4.96, and together that is $11.16." },
  { match: /pasta|fridge|leftover/i, answer: "Cooked pasta keeps 3 to 5 days in a sealed container in the fridge. Throw it out sooner if it smells sour or turns slimy." },
  { match: /subject line|email/i, answer: "Shorter usually wins. Lead with the specific thing the reader gets or needs to do, and drop any word that does not change the meaning." },
];

export const GENERIC_DEMO_ANSWER =
  "This is demo mode, so there is no live answer for that question. Add an API key to .env.local to get real answers. The sample questions have built-in answers.";

/** The demo assistant's answer for a message. */
export function demoAnswer(text: string): string {
  const f = findFixture(text);
  if (f) return f.answer;
  return LEGACY_DEMO.find((d) => d.match.test(text))?.answer ?? GENERIC_DEMO_ANSWER;
}
