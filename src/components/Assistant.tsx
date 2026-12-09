"use client";

import { useEffect, useRef, useState } from "react";
import ConfidenceControl, { confidenceHint } from "@/components/ConfidenceControl";
import { Back, Book, Chat, Check, Chevron, Dots, Flame, Help, Pause, Retry, Up } from "@/components/icons";
import * as A from "@/lib/thinkfirst/actions";
import * as api from "@/lib/thinkfirst/client";
import { CATEGORY_LABEL, TF } from "@/lib/thinkfirst/config";
import { demoTriage } from "@/lib/thinkfirst/demo/demoGrader";
import { isGenuineSketch, isNonAttempt, looksPasted, mergeSketch } from "@/lib/thinkfirst/guess";
import { nextSkipCost, type PauseDuration } from "@/lib/thinkfirst/skips";
import { streakLabel } from "@/lib/thinkfirst/streak";
import { clock, clockTime, localDate, uid } from "@/lib/thinkfirst/time";
import { localFilter, stripChatter, textHash } from "@/lib/thinkfirst/triage/localFilter";
import { canShowCard, canShowChip, chatReady, inQuietHours } from "@/lib/thinkfirst/triggers";
import { historyFor } from "@/lib/thinkfirst/xp";
import type { AttemptRecord, Confidence, TFState, TriageResult, Verdict } from "@/lib/thinkfirst/types";
import { CHAT_KEY, dispatch, getState } from "@/lib/thinkfirst/store";

// ───────── chat model (saved under think-first-chats-v2, same shape as before plus new kinds) ─────────

type RevealData = {
  attemptId: string;
  question: string;
  guess: string;
  category: string;
  subjective: boolean;
  hint?: string;
};
export type Msg = {
  id: string;
  at?: string;
  role: "user" | "bot" | "status" | "error" | "hidden" | "reveal";
  text: string;
  sub?: string;
  tone?: "lav" | "good" | "plain";
  xp?: number;
  retry?: { question: string };
  reveal?: RevealData;
  flagged?: boolean;
};
/** cardAt: when this chat last showed a proactive card (the 5-minute rule is per chat). */
type Chat = { id: string; at: string; msgs: Msg[]; cardAt?: number };
type Chats = { list: Chat[]; currentId: string | null };

function loadChats(): Chats {
  try {
    const raw = window.localStorage.getItem(CHAT_KEY);
    return raw ? (JSON.parse(raw) as Chats) : { list: [], currentId: null };
  } catch {
    return { list: [], currentId: null };
  }
}

function chatTitle(c: Chat): string {
  return c.msgs.find((m) => m.role === "user")?.text ?? "Chat";
}

function chatWhen(iso: string, now: number): string {
  const d = new Date(iso);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

/** Wall-clock time for typing speed (paste detection), not the app clock. */
const realNow = () => Date.now();

const SAMPLES = ["What should I get my mom for her 60th birthday?", "How long does cooked pasta keep in the fridge?", "What's 18% of $62?", "Is \"lol ok\" a rude reply?"];

// ───────── flows ─────────

type AnswerSlot = { promise: Promise<api.Answer | null>; result?: api.Answer | null; error?: string };

type GuessFlow = {
  cardId: string;
  chatId: string;
  question: string;
  triage: TriageResult;
  hiddenId: string;
  eligibleId: string;
  source: "card" | "chip" | "legacy";
  guess: string;
  confidence: Confidence;
  pasted: boolean;
  firstKeyAt: number | null;
  hint: string | null;
  hintLoading: boolean;
  usedHint: boolean;
};

type SketchFlow = { cardId: string; chatId: string; question: string; text: string; preview: boolean; edited: string | null };

type RestateUi = { text: string; tries: number; busy: boolean; result?: "pass" | "fail" };

const VERDICT: Record<Verdict | "plot" | "saved", { label: string; Icon: (p: { size?: number }) => React.ReactNode; tone: "good" | "lav" | "plain" }> = {
  right: { label: "Right!", Icon: Check, tone: "good" },
  close: { label: "So close!", Icon: Flame, tone: "lav" },
  not_quite: { label: "Not quite. Now it'll stick.", Icon: Book, tone: "lav" },
  plot: { label: "Plot twist!", Icon: Retry, tone: "lav" },
  subjective: { label: "Your call.", Icon: Chat, tone: "plain" },
  saved: { label: "Guess saved", Icon: Help, tone: "plain" },
};

function verdictKey(a: AttemptRecord | undefined): keyof typeof VERDICT {
  if (!a?.grade) return "saved";
  if (a.grade.verdict === "not_quite" && a.confidence === "certain") return "plot";
  return a.grade.verdict;
}

/** "+15 tried, +19 accuracy, x1.5 Pretty sure = +44 XP" */
function xpLine(lines: string[]): string {
  const last = lines.at(-1) ?? "";
  return `${lines.slice(0, -1).join(", ")} ${last}`.trim();
}

type Props = {
  tf: TFState;
  now: number;
  toast: (text: string) => void;
  openThinkFirst: () => void;
  demoLabel: boolean;
  setDemoLabel: (v: boolean) => void;
  /** A question to send in a new chat as soon as the Assistant opens. */
  startWith?: { text: string; key: number } | null;
  onStarted?: () => void;
};

export default function Assistant({ tf, now, toast, openThinkFirst, demoLabel, setDemoLabel, startWith, onStarted }: Props) {
  const [chats, setChats] = useState<Chats>(loadChats);
  const chatsRef = useRef(chats);
  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);
  const currentId = chats.currentId;
  const chat = chats.list.find((c) => c.id === currentId)?.msgs ?? [];
  const [input, setInput] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const busy = busyId !== null;
  const [flow, setFlow] = useState<GuessFlow | null>(null);
  const [sketch, setSketch] = useState<SketchFlow | null>(null);
  const [pauseOffer, setPauseOffer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [disputeFor, setDisputeFor] = useState<{ attemptId: string; answerMsgId: string | null; why: string; busy: boolean } | null>(null);
  const [restates, setRestates] = useState<Record<string, RestateUi>>({});
  const [chip, setChip] = useState<{ text: string; key: string } | null>(null);
  const [ready, setReady] = useState<Record<string, true>>({});
  const answers = useRef(new Map<string, AnswerSlot>());
  const prefetchTimer = useRef<number | null>(null);
  const chipSeen = useRef(new Set<string>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const demo = tf.settings.forceDemo;
  const paused = A.isPaused(tf, now);
  const goal = tf.settings.dailyGoal;
  const todayRec = A.dayOf(tf, localDate(now));
  const shown = Math.min(todayRec.tries, goal);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAT_KEY, JSON.stringify(chats));
    } catch {
      // The chats still work for the session.
    }
  }, [chats]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [chat.length, busy, currentId, sketch?.cardId]);

  // ───────── chat helpers ─────────

  const setCurrent = (id: string | null) => setChats((c) => ({ ...c, currentId: id }));

  function push(chatId: string, ...msgs: Omit<Msg, "id">[]): string[] {
    const withIds = msgs.map((m) => ({ ...m, id: uid(), at: new Date().toISOString() }));
    setChats((c) => ({
      ...c,
      list: c.list.some((x) => x.id === chatId)
        ? c.list.map((x) => (x.id === chatId ? { ...x, msgs: [...x.msgs, ...withIds] } : x))
        : [{ id: chatId, at: new Date().toISOString(), msgs: withIds }, ...c.list],
    }));
    return withIds.map((m) => m.id);
  }
  const mapMsgs = (fn: (msgs: Msg[]) => Msg[]) => setChats((c) => ({ ...c, list: c.list.map((x) => ({ ...x, msgs: fn(x.msgs) })) }));
  const patch = (id: string, change: Partial<Msg>) => mapMsgs((msgs) => msgs.map((m) => (m.id === id ? { ...m, ...change } : m)));
  /** Replace one message (the hidden-answer placeholder) with several. Returns the new ids. */
  function replace(id: string, ...msgs: Omit<Msg, "id">[]): string[] {
    const withIds = msgs.map((m) => ({ ...m, id: uid(), at: new Date().toISOString() }));
    mapMsgs((list) => list.flatMap((m) => (m.id === id ? withIds : [m])));
    return withIds.map((m) => m.id);
  }

  function chatMsgs(chatId: string): Msg[] {
    return chatsRef.current.list.find((c) => c.id === chatId)?.msgs ?? [];
  }

  /** The last turns before this question, so the assistant can follow a conversation. */
  function history(chatId: string, question: string): api.Turn[] {
    const msgs = chatMsgs(chatId).filter((m) => m.role === "user" || m.role === "bot");
    const last = msgs.at(-1);
    const before = last?.role === "user" && last.text === question ? msgs.slice(0, -1) : msgs;
    return before.slice(-6).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
  }

  function lastUserText(chatId: string | null): string | null {
    if (!chatId) return null;
    return chatMsgs(chatId).findLast((m) => m.role === "user")?.text ?? null;
  }

  function chatCardAt(chatId: string | null): number | null {
    if (!chatId) return null;
    return chatsRef.current.list.find((c) => c.id === chatId)?.cardAt ?? null;
  }

  function markCard(chatId: string) {
    const at = clock.now();
    setChats((c) => ({ ...c, list: c.list.map((x) => (x.id === chatId ? { ...x, cardAt: at } : x)) }));
  }

  function startAnswer(key: string, question: string, hist: api.Turn[]): AnswerSlot {
    const slot: AnswerSlot = {
      promise: api
        .answer(question, hist, demo)
        .then((r) => {
          slot.result = r;
          if (r.mode === "demo") setDemoLabel(true);
          setReady((m) => ({ ...m, [key]: true }));
          return r;
        })
        .catch((e: unknown) => {
          slot.result = null;
          slot.error = e instanceof Error ? e.message : "The assistant is unavailable.";
          setReady((m) => ({ ...m, [key]: true }));
          return null;
        }),
    };
    answers.current.set(key, slot);
    return slot;
  }

  /** Send normally and show the answer. Guess-route questions asked without a guess are saved for Warm-up. */
  async function sendPlain(chatId: string, question: string, opts: { prompt?: string; catchUp?: TriageResult | null; after?: (answer: string) => void } = {}) {
    setBusyId(chatId);
    const slot = startAnswer(uid(), opts.prompt ?? question, history(chatId, question));
    const r = await slot.promise;
    setBusyId(null);
    if (!r) {
      push(chatId, { role: "error", text: slot.error ?? "The assistant is unavailable.", retry: { question } });
      return;
    }
    push(chatId, { role: "bot", text: r.answer });
    if (opts.catchUp) dispatch((s, n) => A.saveCatchUp(s, n, { question, answer: r.answer, category: opts.catchUp!.category }));
    opts.after?.(r.answer);
  }

  function retry(m: Msg) {
    if (!m.retry || busy || !currentId) return;
    mapMsgs((msgs) => msgs.filter((x) => x.id !== m.id));
    void sendPlain(currentId, m.retry.question);
  }

  function clearChats() {
    if (busy) return;
    setChats({ list: [], currentId: null });
  }

  // ───────── sending ─────────

  /** Enter in the composer (Section 6). Every Think First step fails open: the message just sends. */
  async function submit(text = input, opts: { forceGuess?: boolean; newChat?: boolean; sample?: boolean } = {}) {
    const q = text.trim();
    if (!q || busy || flow || sketch) return;
    const base = opts.newChat ? null : currentId;
    const existing = base && chatMsgs(base).some((m) => m.role === "user") ? base : null;
    const chatId = base ?? uid();
    const previous = lastUserText(existing);
    // "hi, what's the capital of Canada?" is a question: triage and the card use it without the greeting.
    const core = stripChatter(q);
    setInput("");
    setChip(null);
    push(chatId, { role: "user", text: q });
    setCurrent(chatId);
    if (!existing) dispatch((s, n) => s.events.some((e) => e.id === `chat:${chatId}`) ? s : { ...s, events: [...s.events, { id: `chat:${chatId}`, type: "chat_created", ts: n, localDate: localDate(n), tz: "" }] });

    const local = localFilter(core);
    if (local && !opts.forceGuess) return void sendPlain(chatId, q);

    setBusyId(chatId);
    // The onboarding sample question is known, so its card never waits on (or loses to) a slow triage call.
    // When the AI triage misses its 600 ms, the on-device heuristic decides, so a new chat never loses its card.
    const muted = tf.settings.mutedCategories;
    // The heuristic cannot tell a topic: its "general_knowledge" default is a guess, so it becomes "other",
    // which no mute matches. Otherwise muting general knowledge would silence every slow-triage card.
    const onDevice = (): TriageResult => {
      const t = demoTriage(core, previous);
      const category = t.category === "general_knowledge" ? "other" : t.category;
      return { ...t, category, route: muted.includes(category) ? "quiet" : t.route, source: "timeout" };
    };
    const triage = opts.sample ? demoTriage(core) : ((await api.triageForSend(core, previous, { muted, demo })) ?? onDevice());
    setBusyId(null);

    const s = getState();
    const n = clock.now();
    const cardsToday = s.cards.filter((c) => localDate(c.ts) === localDate(n)).length;
    const gate = canShowCard({
      cardsEnabled: s.settings.cardsEnabled,
      onboardingDone: s.onboarding.done,
      paused: A.isPaused(s, n),
      quietHours: inQuietHours(s.settings.quietHours, n),
      chatCardAt: chatCardAt(existing),
      cardsToday,
      backoffUntil: s.backoffUntil,
      route: triage.route,
      now: n,
    });
    const legacy = s.settings.legacyGuessOnEveryMessage && s.onboarding.done && !A.isPaused(s, n) && triage.route !== "quiet";

    if (opts.sample && triage.route === "guess") return openGuess(chatId, core, triage, "card");
    if (opts.forceGuess || legacy || (gate.ok && triage.route === "guess")) {
      if (triage.route === "sketch" && !opts.forceGuess && gate.ok) return openSketch(chatId, core);
      return openGuess(chatId, core, triage, opts.forceGuess ? "chip" : legacy && !gate.ok ? "legacy" : "card");
    }
    if (gate.ok && triage.route === "sketch") return openSketch(chatId, core);
    if (triage.route === "guess") {
      const id = uid();
      dispatch((st, at) => A.eligibleQuestion(st, at, id, triage.category, false));
      return void sendPlain(chatId, q, { catchUp: triage });
    }
    return void sendPlain(chatId, q);
  }


  function openGuess(chatId: string, question: string, triage: TriageResult, source: GuessFlow["source"]) {
    const cardId = uid();
    const eligibleId = cardId;
    if (source === "card") {
      dispatch((s, n) => A.cardShown(s, n, cardId, "guess"));
      markCard(chatId);
    }
    if (source === "chip") dispatch((s, n) => ({ ...s, events: [...s.events, { id: `${cardId}:chip`, type: "chip_tapped", ts: n, localDate: localDate(n), tz: "" }] }));
    dispatch((s, n) => A.eligibleQuestion(s, n, eligibleId, triage.category, false));
    // The question goes to the AI now; its answer stays hidden until a guess or a skip.
    startAnswer(cardId, question, history(chatId, question));
    const [hiddenId] = push(chatId, { role: "hidden", text: "Answer hidden until you guess or skip" });
    setFlow({ cardId, chatId, question, triage, hiddenId, eligibleId, source, guess: "", confidence: "not_sure", pasted: false, firstKeyAt: null, hint: null, hintLoading: false, usedHint: false });
  }

  function openSketch(chatId: string, question: string) {
    const cardId = uid();
    dispatch((s, n) => A.cardShown(s, n, cardId, "sketch"));
    markCard(chatId);
    setSketch({ cardId, chatId, question, text: "", preview: false, edited: null });
  }

  // ───────── guess card ─────────

  async function checkGuess() {
    const f = flow;
    if (!f) return;
    const text = f.guess.trim();
    if (isNonAttempt(text, f.question)) return void skipGuess("That looked like a skip, no worries.");
    const pasted = looksPasted({ pasteEvent: f.pasted, length: text.length, typingMs: f.firstKeyAt === null ? null : realNow() - f.firstKeyAt });
    setFlow(null);
    patch(f.hiddenId, { text: "Checking your guess" });
    const slot = answers.current.get(f.cardId);
    const ans = slot ? await slot.promise : null;
    const subjective = f.triage.answer_type === "subjective";
    const grade = ans ? await api.grade(f.question, text, ans.answer, f.triage.answer_type, demo) : null;
    let attempt: AttemptRecord | null = null;
    dispatch((s, n) => {
      const r = A.recordGuess(s, n, {
        id: f.cardId, threadId: f.chatId, messageId: f.hiddenId, question: f.question, guess: text,
        confidence: subjective || !s.settings.confidenceControl ? (subjective ? null : "not_sure") : f.confidence,
        usedHint: f.usedHint, pasted, grade, category: f.triage.category, answerType: f.triage.answer_type, kind: "guess",
        answer: ans?.answer, eligibleId: f.eligibleId,
      });
      attempt = r.attempt;
      return r;
    });
    const a = attempt as AttemptRecord | null;
    const reveal: Omit<Msg, "id"> = {
      role: "reveal",
      text: "",
      xp: a?.awarded,
      reveal: { attemptId: f.cardId, question: f.question, guess: text, category: f.triage.category, subjective: subjective || grade?.verdict === "subjective", hint: f.hint ?? undefined },
    };
    const after = getState();
    const day = A.dayOf(after, localDate(clock.now()));
    const statusLine: Omit<Msg, "id"> = { role: "status", tone: "plain", text: `Today ${Math.min(day.tries, after.settings.dailyGoal)}/${after.settings.dailyGoal}, ${streakLabel(after.streak.current)}` };
    if (!ans) {
      replace(f.hiddenId, reveal, { role: "error", text: "Couldn't reach the AI. Your XP is safe.", retry: { question: f.question } }, statusLine);
      return;
    }
    if (!grade) toast("Couldn't reach the AI. Your XP is safe.");
    replace(f.hiddenId, reveal, { role: "bot", text: ans.answer }, statusLine);
  }

  /** "Just show me", Esc, a tap outside, or a guess that failed the quality gate. */
  async function skipGuess(lead?: string) {
    const f = flow;
    if (!f) return;
    setFlow(null);
    let out = { cost: 0, applied: 0, offerPause: false };
    dispatch((s, n) => {
      const r = A.skip(s, n, { cardId: f.cardId, kind: f.source === "chip" ? "chip" : "guess", fromCard: f.source === "card" });
      out = r;
      return r;
    });
    // The skip line goes where the hidden answer was, and the answer follows it.
    const [, waitId] = replace(f.hiddenId, { role: "status", tone: "lav", text: lead ?? A.skipCopy(out.cost, out.applied), sub: lead ? A.skipCopy(out.cost, out.applied) : undefined }, { role: "hidden", text: "Getting the answer" });
    if (out.offerPause) setPauseOffer(true);
    const slot = answers.current.get(f.cardId);
    const ans = slot ? await slot.promise : null;
    if (!ans) {
      replace(waitId, { role: "error", text: slot?.error ?? "The assistant is unavailable.", retry: { question: f.question } });
      return;
    }
    replace(waitId, { role: "bot", text: ans.answer });
    dispatch((s, n) => A.saveCatchUp(s, n, { question: f.question, answer: ans.answer, category: f.triage.category }));
  }

  async function askHint() {
    const f = flow;
    if (!f || f.usedHint || f.hintLoading) return;
    setFlow({ ...f, hintLoading: true });
    const slot = answers.current.get(f.cardId);
    const ans = slot ? await slot.promise : null;
    const h = ans ? await api.hint(f.question, ans.answer, demo) : null;
    dispatch((s, n) => A.hintUsed(s, n, f.cardId));
    setFlow((cur) => (cur && cur.cardId === f.cardId ? { ...cur, hintLoading: false, usedHint: true, hint: h ?? "No hint this time. Go with your gut." } : cur));
  }

  // ───────── reveal actions ─────────

  async function sendRestate(attempt: AttemptRecord) {
    const ui = restates[attempt.id] ?? { text: "", tries: 0, busy: false };
    const text = ui.text.trim();
    if (!text || ui.busy || ui.tries >= 2) return;
    setRestates((r) => ({ ...r, [attempt.id]: { ...ui, busy: true } }));
    const reference = `${attempt.grade?.key_point ?? ""}\n${attempt.answer ?? ""}`.trim();
    const g = reference ? await api.restate(attempt.question, text, reference, demo) : null;
    const pass = !!g && g.agreement >= 70;
    if (pass) dispatch((s, n) => A.restated(s, n, attempt.id));
    setRestates((r) => ({ ...r, [attempt.id]: { text, tries: ui.tries + 1, busy: false, result: pass ? "pass" : "fail" } }));
  }

  async function sendDispute() {
    const d = disputeFor;
    if (!d || d.busy) return;
    const a = getState().attempts.find((x) => x.id === d.attemptId);
    if (!a || !a.answer) return setDisputeFor(null);
    setDisputeFor({ ...d, busy: true });
    dispatch((s, n) => A.disputeSubmitted(s, n, a.id));
    const r = await api.dispute(a.question, a.guess, a.answer, d.why, demo);
    setDisputeFor(null);
    if (!r) {
      toast("Couldn't reach the AI. Your XP is safe.");
      dispatch((s) => ({ ...s, attempts: s.attempts.map((x) => (x.id === a.id ? { ...x, disputed: undefined } : x)) }));
      return;
    }
    let gained = 0;
    dispatch((s, n) => {
      const out = A.disputeResolved(s, n, a.id, r.upheld);
      gained = out.gained;
      return out;
    });
    if (r.upheld) {
      if (d.answerMsgId) patch(d.answerMsgId, { flagged: true });
      toast(gained ? `You were right. +${gained} XP` : "You were right.");
    } else toast(r.reason || "The reference answer stands.");
  }

  function muteCategory(category: string) {
    dispatch((s, n) => A.muteCategory(s, n, category));
    toast(`Got it. No more ${(CATEGORY_LABEL[category] ?? category).toLowerCase()} cards. Undo here or in You > Settings.`);
  }

  function unmuteCategory(category: string) {
    dispatch((s) => ({ ...s, settings: { ...s.settings, mutedCategories: s.settings.mutedCategories.filter((c) => c !== category) } }));
    toast(`${CATEGORY_LABEL[category] ?? category} is back on.`);
  }

  // ───────── sketch card ─────────

  function sendSketch(withIdea: boolean) {
    const f = sketch;
    if (!f) return;
    setSketch(null);
    const idea = f.text.trim();
    if (!withIdea || !idea) {
      dispatch((s, n) => A.skip(s, n, { cardId: f.cardId, kind: "sketch", fromCard: true }));
      return void sendPlain(f.chatId, f.question);
    }
    const genuine = isGenuineSketch(idea, f.question);
    dispatch((s, n) => A.sketchSubmitted(s, n, f.cardId, genuine));
    push(f.chatId, { role: "status", tone: "lav", text: genuine ? "Your take is in" : "Sent with your idea", sub: `Your idea: ${idea}${genuine ? "" : `. A line of ${TF.xp.SKETCH_MIN_WORDS} or more words earns +${TF.xp.SKETCH_TRY}.`}`, xp: genuine ? TF.xp.SKETCH_TRY : undefined });
    const prompt = f.edited ?? mergeSketch(f.question, idea);
    void sendPlain(f.chatId, f.question, {
      prompt,
      after: async (answerText) => {
        if (!genuine) return;
        const ok = await api.onTrack(f.question, idea, answerText, demo);
        if (ok === null) return;
        dispatch((s, n) => A.sketchOnTrack(s, n, f.cardId, ok));
        if (ok) push(f.chatId, { role: "status", tone: "good", text: `The AI built on your idea (+${TF.xp.SKETCH_ON_TRACK_BONUS})`, xp: TF.xp.SKETCH_ON_TRACK_BONUS });
      },
    });
  }

  // ───────── pause and Rush ─────────

  function acceptPause(duration: PauseDuration) {
    setPauseOffer(false);
    dispatch((s, n) => A.acceptPauseOffer(s, n, duration));
  }
  function declinePause() {
    setPauseOffer(false);
    dispatch((s, n) => A.declinePauseOffer(s, n));
  }
  function rush(duration: PauseDuration) {
    setMenu(false);
    dispatch((s, n) => A.startRush(s, n, duration));
  }
  const resume = () => dispatch((s) => A.resume(s));

  // ───────── prefetch and the "Guess first?" chip ─────────

  function onType(value: string) {
    setInput(value);
    if (chip && chip.text !== value) setChip(null);
    if (prefetchTimer.current) window.clearTimeout(prefetchTimer.current);
    const text = stripChatter(value.trim());
    if (!TF.triage.PREFETCH || text.length < 6 || localFilter(text)) return;
    const chatId = currentId && chatMsgs(currentId).some((m) => m.role === "user") ? currentId : null;
    const previous = lastUserText(chatId);
    prefetchTimer.current = window.setTimeout(async () => {
      const t = await api.triage(text, previous, { muted: getState().settings.mutedCategories, demo });
      if (!t || !chatId) return;
      const s = getState();
      const n = clock.now();
      if (chatReady(chatCardAt(chatId), n)) return; // the chat is ready for a card, so Enter shows it instead
      if (!canShowChip({ route: t.route, guessability: t.guessability, paused: A.isPaused(s, n), cardsEnabled: s.settings.cardsEnabled, onboardingDone: s.onboarding.done })) return;
      const key = textHash(text);
      setChip((c) => (c?.key === key ? c : { text: value, key }));
      if (!chipSeen.current.has(key)) {
        chipSeen.current.add(key);
        dispatch((st, at) => ({ ...st, events: [...st.events, { id: `chip:${key}:${at}`, type: "chip_shown", ts: at, localDate: localDate(at), tz: "" }] }));
      }
    }, TF.triage.PREFETCH_PAUSE_MS);
  }

  // The day-1 sample question: sent once in a new chat.
  const started = useRef<number | null>(null);
  useEffect(() => {
    if (!startWith || started.current === startWith.key) return;
    started.current = startWith.key;
    onStarted?.();
    void submit(startWith.text, { newChat: true, sample: true });
  });

  // Esc on the Guess card is a skip; on the other sheets it closes them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (disputeFor && !disputeFor.busy) setDisputeFor(null);
      else if (pauseOffer) declinePause();
      else if (menu) setMenu(false);
      else if (flow) void skipGuess();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ───────── render ─────────

  const answerMsgAfter = (revealId: string): string | null => {
    const i = chat.findIndex((m) => m.id === revealId);
    const next = chat.slice(i + 1).find((m) => m.role === "bot");
    return next?.id ?? null;
  };

  const skipCost = nextSkipCost(tf.skips, now, { grace: A.inGrace(tf, now), paused });
  const rushCost = A.rushCostNow(tf, now);
  const flowReady = flow ? !!ready[flow.cardId] : false;

  return (
    <>
      <section className="screen">
        <header className="chat-top">
          <span className="side">
            {currentId && <button className="round" aria-label="Back to chats" onClick={() => setCurrent(null)}><Back size={18} /></button>}
            <button className="round" aria-label="Think First menu" aria-haspopup="dialog" onClick={() => setMenu(true)}><Dots /></button>
          </span>
          <h1>{currentId ? "Chat" : "Assistant"}{(demoLabel || demo) && <small>Demo answers</small>}</h1>
          <span className="side right">
            <button className="today-pill" onClick={openThinkFirst} aria-label={`Today ${shown} of ${goal}. Open Think First`}>
              Today {shown}/{goal}
            </button>
          </span>
        </header>
        <div className="scroll chat" ref={scrollRef}>
          {!currentId ? (
            <div className={`empty ${chats.list.length ? "with-recent" : ""}`}>
              <h2>What can I help with?</h2>
              <div className="samples">
                {SAMPLES.map((s) => (
                  <button key={s} className="sample" onClick={() => void submit(s)}>{s}</button>
                ))}
              </div>
              {chats.list.length > 0 && (
                <div className="recent-chats">
                  <div className="rc-head"><b>Recent chats</b><button onClick={clearChats} disabled={busy}>Clear</button></div>
                  <div className="card rows">
                    {chats.list.slice(0, 5).map((c) => (
                      <button key={c.id} className="link" onClick={() => setCurrent(c.id)}>
                        <span><b>{chatTitle(c)}</b><small>{chatWhen(c.at, now)}</small></span>
                        <Chevron />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            chat.map((m) => {
              if (m.role === "reveal" && m.reveal) {
                const attempt = tf.attempts.find((a) => a.id === m.reveal!.attemptId);
                return (
                  <Reveal
                    key={m.id}
                    m={m}
                    attempt={attempt}
                    restate={restates[m.reveal.attemptId]}
                    setRestate={(text) => setRestates((r) => ({ ...r, [m.reveal!.attemptId]: { ...(r[m.reveal!.attemptId] ?? { tries: 0, busy: false }), text } }))}
                    onRestate={() => attempt && void sendRestate(attempt)}
                    onDispute={() => setDisputeFor({ attemptId: m.reveal!.attemptId, answerMsgId: answerMsgAfter(m.id), why: "", busy: false })}
                    canDispute={A.canDispute(tf, now)}
                    onMute={() => muteCategory(m.reveal!.category)}
                    onUnmute={() => unmuteCategory(m.reveal!.category)}
                    muted={tf.settings.mutedCategories.includes(m.reveal.category)}
                    onPick={(pick) => dispatch((s) => A.subjectivePick(s, m.reveal!.attemptId, pick))}
                  />
                );
              }
              if (m.role === "status")
                return (
                  <div key={m.id} className={`status ${m.tone ?? "lav"}`}>
                    <span className="s-body">
                      <b>{m.text}</b>
                      {m.sub && <span>{m.sub}</span>}
                    </span>
                    {m.xp ? <em className="s-xp">+{m.xp} XP</em> : null}
                  </div>
                );
              if (m.role === "hidden")
                return (
                  <div key={m.id} className="status plain" aria-live="polite">
                    <span className="s-body">
                      <span>{m.text}</span>
                      <span className="typing" aria-hidden="true"><i /><i /><i /></span>
                    </span>
                  </div>
                );
              if (m.role === "bot")
                return (
                  <div key={m.id} className="msg bot">
                    {m.flagged && <div className="status plain"><span className="s-body"><b>The AI may have been wrong here</b></span></div>}
                    {m.text}
                  </div>
                );
              return (
                <div key={m.id} className={`msg ${m.role}`}>
                  {m.text}
                  {m.retry && <button onClick={() => retry(m)} disabled={busy}><Retry size={14} />Try again</button>}
                </div>
              );
            })
          )}
          {busyId !== null && busyId === currentId && <div className="typing" aria-label="Assistant is typing"><i /><i /><i /></div>}
        </div>

        <div className="dockarea">
          {sketch && sketch.chatId === currentId && (
            <div className="nudge" role="dialog" aria-label="Big question! Your take first?">
              <h3>Big question! Your take first?</h3>
              <p>One line is enough. I&apos;ll ask the AI to build on it.</p>
              <textarea
                className="field"
                value={sketch.text}
                ref={(el) => el?.focus({ preventScroll: true })}
                placeholder="My idea is…"
                aria-label="My idea"
                onChange={(e) => setSketch({ ...sketch, text: e.target.value, edited: null })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendSketch(!!sketch.text.trim());
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    sendSketch(false);
                  }
                }}
              />
              {sketch.preview && (
                <textarea
                  className="field"
                  aria-label="Prompt the AI will get"
                  value={sketch.edited ?? mergeSketch(sketch.question, sketch.text || "…")}
                  onChange={(e) => setSketch({ ...sketch, edited: e.target.value })}
                />
              )}
              <div className="pair">
                <button className="btn primary" onClick={() => sendSketch(true)} disabled={!sketch.text.trim()}>Send with my idea (+{TF.xp.SKETCH_TRY})</button>
                <button className="btn outline" onClick={() => sendSketch(false)}>Send as is</button>
              </div>
              <button className="btn text" aria-expanded={sketch.preview} onClick={() => setSketch({ ...sketch, preview: !sketch.preview })}>{sketch.preview ? "Hide prompt" : "Preview prompt"}</button>
            </div>
          )}
          {paused && tf.pause && (
            <div className="paused">
              <span className="p-text">Quiet until {clockTime(tf.pause.until)}</span>
              <button onClick={resume}>Resume</button>
            </div>
          )}
          {!paused && chip && chip.text === input && !flow && !sketch && (
            <button className="second-chip" onClick={() => void submit(input, { forceGuess: true })}>
              Guess first?
            </button>
          )}
        </div>

        <form className="composer" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <input value={input} onChange={(e) => onType(e.target.value)} placeholder="Ask anything" aria-label="Your question" autoComplete="off" disabled={!!sketch} />
          <button type="submit" className="send" disabled={busy || !input.trim() || !!flow || !!sketch} aria-label="Send"><Up /></button>
        </form>
      </section>

      {flow && (
        <>
          <div className="dim" onClick={() => void skipGuess()} />
          <div className="sheet" role="dialog" aria-label="Take a guess first">
            <div className="grab" />
            <div className="sheet-head">
              <span className="brandmark">Think First</span>
              <span className="head-meta" aria-live="polite">{flowReady ? "Answer ready" : `Today ${shown}/${goal}, ${streakLabel(tf.streak.current)}`}</span>
            </div>
            <div className="asked"><small>You asked</small>{flow.question}</div>
            <h2>{flow.triage.answer_type === "subjective" ? "What's your take?" : "Take a guess first"}</h2>
            <p className="lead">{flow.triage.answer_type === "subjective" ? "There is no right answer here. Say yours, then compare it with the AI's." : "What would you say before AI answers?"}</p>
            <textarea
              className="field"
              value={flow.guess}
              ref={(el) => el?.focus({ preventScroll: true })}
              placeholder={flow.triage.answer_type === "subjective" ? "Your take" : "Type your guess"}
              aria-label="Your guess"
              onPaste={() => setFlow({ ...flow, pasted: true })}
              onChange={(e) => setFlow({ ...flow, guess: e.target.value, firstKeyAt: flow.firstKeyAt ?? realNow() })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void checkGuess();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  void skipGuess();
                }
              }}
            />
            {flow.hint && <p className="lead">Hint: {flow.hint}</p>}
            {flow.triage.answer_type !== "subjective" && tf.settings.confidenceControl && (
              <ConfidenceControl
                value={flow.confidence}
                onChange={(c) => setFlow({ ...flow, confidence: c })}
                hint={confidenceHint(flow.confidence, historyFor(tf.attempts, flow.confidence))}
              />
            )}
            <button className="btn primary" onClick={() => void checkGuess()}>Check my guess</button>
            <div className="outs">
              <button className="strong" onClick={() => void skipGuess()}>Just show me</button>
              {flow.triage.answer_type !== "subjective" && (
                <button onClick={() => void askHint()} disabled={flow.usedHint || flow.hintLoading}>{flow.hintLoading ? "Getting a hint" : flow.usedHint ? "Hint used" : `Need a hint? (−${TF.xp.HINT_COST})`}</button>
              )}
              <button className="dots3" aria-label="More options" onClick={() => setMenu(true)}><Dots /></button>
            </div>
            <p className="fine">{flow.source === "chip" || skipCost === 0 ? "Skips are free today." : `Skip costs ${skipCost} XP.`}{flowReady ? "" : " Answer hidden until you guess or skip."}</p>
          </div>
        </>
      )}

      {menu && (
        <>
          <div className="dim" style={{ zIndex: 21 }} onClick={() => setMenu(false)} />
          <div className="actions" style={{ zIndex: 22 }} role="dialog" aria-label="Rush mode">
            <div className="group">
              <div className="cap">Rush mode: Think First stays quiet</div>
              {paused ? (
                <button className="row" onClick={() => { resume(); setMenu(false); }}>
                  <span><b>Resume Think First</b><small>{tf.pause ? `Quiet until ${clockTime(tf.pause.until)}` : ""}</small></span>
                </button>
              ) : (
                ([["1h", "Quiet for 1 hour"], ["2h", "Quiet for 2 hours"], ["tomorrow", "Quiet until tomorrow"]] as Array<[PauseDuration, string]>).map(([d, label]) => (
                  <button key={d} className="row" onClick={() => rush(d)}>
                    <span><b>{label}</b><small>{rushCost ? `Costs ${rushCost} XP` : "Free, your first one today"}</small></span>
                  </button>
                ))
              )}
              <button className="row" onClick={() => { setMenu(false); openThinkFirst(); }}>
                <span><b>Think First settings</b><small>Goal, streak, friends and rules</small></span>
                <Chevron />
              </button>
            </div>
            <button className="group cancel" onClick={() => setMenu(false)}>Cancel</button>
          </div>
        </>
      )}

      {pauseOffer && (
        <>
          <div className="dim" onClick={declinePause} />
          <div className="actions" role="dialog" aria-label="Busy day? I'll stay quiet.">
            <div className="group">
              <div className="cap">Busy day? I&apos;ll stay quiet.</div>
              <button className="row" onClick={() => acceptPause("2h")}>
                <span><b>Quiet for 2 hours</b><small>−{TF.skips.PAUSE_COST} XP</small></span>
              </button>
              <button className="row" onClick={() => acceptPause("tomorrow")}>
                <span><b>Quiet until tomorrow</b><small>−{TF.skips.PAUSE_COST} XP</small></span>
              </button>
              <div className="cap">Start a Rush Pass yourself next time. Your first one each day is free.</div>
            </div>
            <button className="group cancel" onClick={declinePause}>Keep asking me</button>
          </div>
        </>
      )}

      {disputeFor && (
        <div className="modal-wrap">
          <div className="dim" onClick={() => !disputeFor.busy && setDisputeFor(null)} />
          <div className="modal" role="dialog" aria-label="I think I was right">
            <h2>I think I was right</h2>
            <p>A stronger model takes a second look. If it agrees, you get the full XP.</p>
            <textarea className="field" placeholder="Why? (optional)" aria-label="Why" value={disputeFor.why} onChange={(e) => setDisputeFor({ ...disputeFor, why: e.target.value })} />
            <button className="btn primary" onClick={() => void sendDispute()} disabled={disputeFor.busy}>{disputeFor.busy ? "Checking" : "Ask for a second look"}</button>
            <button className="btn text" onClick={() => setDisputeFor(null)} disabled={disputeFor.busy}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}

// ───────── the reveal ─────────

function Reveal(props: {
  m: Msg;
  attempt: AttemptRecord | undefined;
  restate: RestateUi | undefined;
  setRestate: (text: string) => void;
  onRestate: () => void;
  onDispute: () => void;
  canDispute: boolean;
  onMute: () => void;
  onUnmute: () => void;
  muted: boolean;
  onPick: (p: "mine" | "ai" | "mix") => void;
}) {
  const { m, attempt: a, restate } = props;
  const r = m.reveal!;
  const key = verdictKey(a);
  const v = VERDICT[key];
  const subjective = r.subjective || a?.grade?.verdict === "subjective";
  const agreement = a?.grade?.agreement;
  const notQuite = a?.grade?.verdict === "not_quite";
  const label = CATEGORY_LABEL[r.category] ?? r.category;
  return (
    <>
      <div className={`status ${v.tone}`} role="status" aria-live="polite">
        <span className="s-body">
          <b><span style={{ display: "inline-flex", verticalAlign: "-2px", marginRight: 6 }}><v.Icon size={14} /></span>{v.label}</b>
          <span>Your guess: {r.guess}</span>
          {typeof agreement === "number" && <span>{agreement}% match</span>}
          {a?.xp && <span>{xpLine(a.xp.lines)}</span>}
          {a?.grade?.key_point && <span>Key point: {a.grade.key_point}</span>}
          {a?.grade && a.grade.verdict !== "right" && a.grade.missing && !subjective && <span>Missed: {a.grade.missing}</span>}
          {a?.grade?.feedback && <span>{a.grade.feedback}</span>}
          {a?.disputed === "upheld" && <span>Second look: you were right.</span>}
          {a?.disputed === "rejected" && <span>Second look: the reference answer stands.</span>}
        </span>
        {a ? <em className="s-xp">+{a.awarded} XP</em> : null}
      </div>
      {a?.grade && !subjective && (
        <div className="rv-acts">
          {!a.disputed && (
            <button onClick={props.onDispute} disabled={!props.canDispute}>
              <Retry size={15} />
              {props.canDispute ? "I was right" : "No second looks left today"}
            </button>
          )}
          {r.category === "other" ? null : !props.muted ? (
            <button onClick={props.onMute}>
              <Pause size={14} />
              Mute {label.toLowerCase()}
            </button>
          ) : (
            <button className="done" onClick={props.onUnmute} aria-label={`Muted ${label.toLowerCase()}. Undo`}>
              <Check size={14} />Muted {label.toLowerCase()}<u>Undo</u>
            </button>
          )}
        </div>
      )}
      {subjective && a && (
        <div className="card todo">
          <div className="versus">
            <div><small>Your version</small>{r.guess}</div>
            <div><small>AI&apos;s version</small>{a.answer ? `${a.answer.slice(0, 140)}${a.answer.length > 140 ? "…" : ""}` : "Below"}</div>
          </div>
          <p>Which would you send?</p>
          <div className="outs" role="group" aria-label="Which would you send?">
            {(["mine", "ai", "mix"] as const).map((p) => (
              <button key={p} className={a.pick === p ? "picked" : ""} aria-pressed={a.pick === p} onClick={() => props.onPick(p)}>{p === "mine" ? "Mine" : p === "ai" ? "AI's" : "Mix"}</button>
            ))}
          </div>
          {a.pick && <p className="fine" role="status">{a.pick === "mine" ? "Yours it is." : a.pick === "ai" ? "The AI's version it is." : "A mix of both."} Saved to your stats, tap another to change it.</p>}
        </div>
      )}
      {notQuite && a && !a.restated && (restate?.tries ?? 0) < 2 && (
        <div className="card todo">
          <p>Plot twist: say the right answer in your own words (+{TF.xp.RESTATE_BONUS})</p>
          <form className="inline" onSubmit={(e) => { e.preventDefault(); props.onRestate(); }}>
            <input value={restate?.text ?? ""} onChange={(e) => props.setRestate(e.target.value)} placeholder="In my words" aria-label="Say the right answer in your own words" autoComplete="off" />
            <button className="btn primary" disabled={!restate?.text?.trim() || restate?.busy}>{restate?.busy ? "Checking" : "Check"}</button>
          </form>
          {restate?.result === "fail" && <p className="hint">Not quite yet. One more go.</p>}
        </div>
      )}
      {a?.restated && (
        <div className="status good"><span className="s-body"><b>Now it&apos;ll stick.</b></span><em className="s-xp">+{TF.xp.RESTATE_BONUS} XP</em></div>
      )}
    </>
  );
}

