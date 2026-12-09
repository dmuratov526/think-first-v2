"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Phone } from "@/components/Phone";
import HomeScreen from "@/components/HomeScreen";
import Confetti from "@/components/Confetti";
import ThinkFirstApp, { type Tab } from "@/components/ThinkFirstApp";
import { Back, Chevron, Dots, Retry, Up } from "@/components/icons";
import { ask, gate, type Kind, type Turn } from "@/lib/ask";
import {
  type Guess,
  type Saved,
  type Skip,
  type Confidence,
  CONFIDENCE_LABEL,
  calibrated,
  XP,
  level,
  totalXp,
  xpFor,
  DAILY_GOAL,
  EMPTY,
  isEmptyGuess,
  addGuess,
  dayKey,
  exemptTopic,
  isChatter,
  looksLikeChoice,
  within,
  isPaused,
  load,
  matchLabel,
  pauseLeft,
  pauseUntil,
  pendingSkips,
  sampleData,
  save,
  setMatch,
  shouldNudge,
  streak,
  streakLabel,
  todayCount,
  uid,
  whenSkipped,
} from "@/lib/store";

type Scoring = { g: Guess; statusId: string; extra: string };
/** How to send a question: a scored fact guess, or a choice question with the person's pick. */
type Send = { scoring?: Scoring; kind?: Kind; pick?: string };
type Msg = { id: string; at?: string; role: "user" | "bot" | "status" | "error"; text: string; sub?: string; tone?: "lav" | "good" | "plain"; xp?: number; retry?: { question: string; send?: Send } };

type Chat = { id: string; at: string; msgs: Msg[] };
type Chats = { list: Chat[]; currentId: string | null };

const CHAT_KEY = "think-first-chats-v2";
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

function chatWhen(iso: string): string {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

type Second = {
  skip: Skip;
  pos: number;
  total: number;
  guess: string;
  invalid: boolean;
  phase: "input" | "loading" | "result";
  answer?: string;
  verdict?: string;
};

/** The guess sheet and the two sheets it can open. All three carry the question, the draft guess and the kind of question. */
type FlowBase = { question: string; guess: string; kind: Kind; confidence?: Confidence; invalid?: boolean };
type Flow = FlowBase & { step: "guess" | "more" | "nopass" };
const backToGuess = (f: Flow): Flow => ({ ...f, step: "guess", invalid: false });

const SAMPLES = ["What should I get my mom for her 60th birthday?", "How long does cooked pasta keep in the fridge?", "What's 18% of $62?", "Is \"lol ok\" a rude reply?"];

/** Ten minutes: a message sent this soon after an answer in the same chat continues that conversation. */
const FOLLOW_UP_WINDOW = 10 * 60 * 1000;

/** Without the model: the guess belongs to the start of a conversation, never to what follows it. */
function fallbackGate(q: string, recent: boolean): { ask: boolean; kind: Kind; topic: string | null } {
  const kind: Kind = looksLikeChoice(q) ? "choice" : "fact";
  if (recent) return { ask: false, kind, topic: null };
  const topic = exemptTopic(q);
  return { ask: !topic, kind, topic };
}

const goalLine = (n: number) => (n >= DAILY_GOAL ? "today's goal done" : `today's goal: ${n} of ${DAILY_GOAL}`);

function useNow(active: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

export default function ThinkFirst() {
  // False during server render and hydration, true afterwards. Everything that reads storage or the clock waits for it.
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
  if (!ready) {
    return (
      <Phone light>
        <HomeScreen openAssistant={() => {}} openThinkFirst={() => {}} widget={{ streak: 0, today: 0, goal: DAILY_GOAL, passes: 0, xp: 0, level: 1 }} />
      </Phone>
    );
  }
  return <Loaded />;
}

function Loaded() {
  const [screen, setScreen] = useState<"home" | "assistant" | "thinkfirst">("home");
  const [opening, setOpening] = useState(false);
  // Think First opened from the Assistant goes back to the Assistant. Back never leaves an app: only the home indicator does.
  const [cameFromChat, setCameFromChat] = useState(false);
  const [tfTab, setTfTab] = useState<Tab>("today");
  const [closing, setClosing] = useState(false);
  const [saved, setSaved] = useState<Saved>(load);
  // Every conversation is kept. currentId is null on the Assistant start screen.
  const [chats, setChats] = useState<Chats>(loadChats);
  const currentId = chats.currentId;
  const chat = chats.list.find((c) => c.id === currentId)?.msgs ?? [];
  const [input, setInput] = useState("");
  const [flow, setFlow] = useState<Flow | null>(null);
  const [second, setSecond] = useState<Second | null>(null);
  const [nudgeId, setNudgeId] = useState<string | null>(null); // chat the rush nudge belongs to
  const [busyId, setBusyId] = useState<string | null>(null); // chat that is waiting for an answer
  const busy = busyId !== null;
  const nudge = nudgeId !== null && nudgeId === currentId;
  const [demo, setDemo] = useState(false);
  const [party, setParty] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    save(saved);
  }, [saved]);
  useEffect(() => {
    try {
      window.localStorage.setItem(CHAT_KEY, JSON.stringify(chats));
    } catch {
      // The chats still work for the session.
    }
  }, [chats]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [chat.length, busy, nudge, currentId]);

  const now = useNow(!!saved.pause);
  const paused = isPaused(saved, now);
  const today = todayCount(saved);
  const run = streak(saved);
  const waiting = pendingSkips(saved);

  function open(next: "assistant" | "thinkfirst", fromChat = false) {
    setCameFromChat(fromChat);
    setScreen(next);
    setOpening(true);
    window.setTimeout(() => setOpening(false), 360);
  }
  function goHome() {
    if (screen === "home") return;
    // A pending guess step survives the trip home, so its question is never left without an answer.
    if (second && second.phase !== "loading") setSecond(null);
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      setScreen("home");
    }, 220);
  }

  const setCurrent = (id: string | null) => setChats((c) => ({ ...c, currentId: id }));

  /** Add messages to a chat. A chat that does not exist yet is created at the top of the list. */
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

  /** When the assistant last answered in a chat, if it has (chats saved before times were kept have none). */
  function lastAt(chatId: string): string | undefined {
    return (chats.list.find((c) => c.id === chatId)?.msgs ?? []).findLast((m) => m.role === "bot")?.at;
  }

  /** The last few turns of a chat before this question, so the assistant can follow a conversation. */
  function history(chatId: string, question: string): Turn[] {
    const msgs = (chats.list.find((c) => c.id === chatId)?.msgs ?? []).filter((m) => m.role === "user" || m.role === "bot");
    const last = msgs.at(-1);
    const before = last?.role === "user" && last.text === question ? msgs.slice(0, -1) : msgs;
    return before.slice(-6).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
  }

  /** Send the question and show the answer in its chat. With a guess attached, the status line gets the closeness verdict. */
  async function answer(chatId: string, question: string, send: Send = {}) {
    const { scoring, kind = "fact", pick } = send;
    setBusyId(chatId);
    try {
      const r = await ask(question, { guess: scoring?.g.guess ?? pick, history: history(chatId, question), kind });
      if (r.mode === "demo") setDemo(true);
      push(chatId, { role: "bot", text: r.answer });
      if (scoring && typeof r.match === "number") {
        const match = r.match;
        const matched = calibrated(scoring.g, match);
        setSaved((s) => setMatch(s, scoring.g.id, match));
        patch(scoring.statusId, {
          xp: xpFor({ ...scoring.g, match }),
          sub: `Your guess: ${scoring.g.guess}. ${matchLabel(match)}${r.note ? `: ${r.note}` : "."}${matched ? " You judged your confidence right." : ""}${scoring.extra}`,
        });
      }
    } catch (e) {
      push(chatId, { role: "error", text: e instanceof Error ? e.message : "The assistant is unavailable.", retry: { question, send } });
    } finally {
      setBusyId(null);
    }
  }

  function retry(m: Msg) {
    if (!m.retry || busy || !currentId) return;
    mapMsgs((msgs) => msgs.filter((x) => x.id !== m.id));
    void answer(currentId, m.retry.question, m.retry.send);
  }

  function clearChats() {
    if (busy) return;
    setChats({ list: [], currentId: null });
    setNudgeId(null);
  }

  /**
   * Send a message. The guess sheet opens only for a new question someone could answer on their own:
   * the model decides, and without it (no key, an error, too slow) the rules below do.
   */
  async function submit(text = input) {
    const q = text.trim();
    if (!q || busy || flow) return;
    const id = currentId ?? uid();
    const earlier = currentId ? history(currentId, q) : [];
    const recent = !!currentId && within(lastAt(currentId), FOLLOW_UP_WINDOW);
    setInput("");
    setNudgeId(null);
    push(id, { role: "user", text: q });
    setCurrent(id);
    if (paused || isChatter(q)) return void answer(id, q);
    setBusyId(id);
    const decided = await gate(q, earlier);
    setBusyId(null);
    const d = decided ?? fallbackGate(q, recent);
    if (!d.ask) {
      if (d.topic) push(id, { role: "status", tone: "plain", text: "No guess needed", sub: `${d.topic} questions go straight to AI and never count as skips.` });
      return void answer(id, q, { kind: d.kind });
    }
    setFlow({ step: "guess", question: q, guess: "", invalid: false, kind: d.kind });
  }

  /** Tap outside the guess sheet: the question is taken back, nothing is sent and nothing counts as a skip. */
  function cancelQuestion() {
    if (flow?.step !== "guess" || !currentId) return;
    const q = flow.question;
    const last = chat.at(-1);
    if (last?.role === "user" && last.text === q) {
      // A chat that only held this question goes away with it, back to the start screen.
      if (chat.length === 1) setChats((c) => ({ list: c.list.filter((x) => x.id !== currentId), currentId: null }));
      else mapMsgs((msgs) => msgs.filter((m) => m.id !== last.id));
    }
    setInput(q);
    setFlow(null);
  }

  /** Save the guess. With `solo` the person keeps their own answer and AI is not asked at all. */
  async function saveGuess(solo = false) {
    if (flow?.step !== "guess" || !currentId) return;
    const cid = currentId;
    const text = flow.guess.trim();
    if (isEmptyGuess(text)) return setFlow({ ...flow, invalid: true });
    const choice = flow.kind === "choice";
    const next = addGuess(saved, { id: uid(), question: flow.question, guess: text, match: null, at: new Date().toISOString(), confidence: choice ? null : flow.confidence ?? 3, solo, choice });
    const g = next.guesses[0];
    const n = todayCount(next);
    const reached = n === DAILY_GOAL;
    const earned = next.passes > saved.passes;
    setSaved(next);
    setFlow(null);
    if (reached) setParty((p) => p + 1);
    const title = reached ? `Goal reached, ${streakLabel(streak(next))}` : `${solo ? "Decided on your own" : choice ? "Picked" : "Guessed"}, ${goalLine(n)}`;
    const extra = earned ? " You earned a pause pass." : "";
    if (solo) return void push(cid, { role: "status", tone: reached ? "good" : "lav", text: title, xp: g.xp, sub: `Your ${choice ? "choice" : "answer"}: ${text}. AI was not asked.${extra}` });
    const [statusId] = push(cid, { role: "status", tone: reached ? "good" : "lav", text: title, xp: g.xp, sub: `Your ${choice ? "pick" : "guess"}: ${text}.${extra}` });
    // A choice is not scored: AI answers around the pick.
    if (choice) return void (await answer(cid, g.question, { kind: "choice", pick: text }));
    await answer(cid, g.question, { scoring: { g, statusId, extra } });
  }

  function skip() {
    if (flow?.step !== "guess" || !currentId) return;
    const choice = flow.kind === "choice";
    // A skipped choice is not saved to Second chances: deciding tonight's dinner tomorrow is no use.
    const s: Skip = { id: uid(), question: flow.question, at: new Date().toISOString(), resolved: choice };
    let next: Saved = { ...saved, skips: [s, ...saved.skips] };
    const rush = shouldNudge(next);
    if (rush) next = { ...next, nudgedOn: dayKey(new Date()) };
    setSaved(next);
    setFlow(null);
    setNudgeId(rush ? currentId : null);
    push(currentId, {
      role: "status",
      tone: "lav",
      text: `Skipped, ${goalLine(today)}`,
      sub: rush || choice ? undefined : "Saved to Second chances. Guessing it later still counts toward today.",
    });
    void answer(currentId, s.question, { kind: flow.kind });
  }

  function pause15(question?: string) {
    setSaved((s) => ({ ...s, pause: { until: pauseUntil("15m"), kind: "15m" } }));
    setFlow(null);
    setNudgeId(null);
    if (question && currentId) void answer(currentId, question, { kind: flow?.kind });
  }

  function pauseToday(question: string, anyway = false) {
    if (!currentId) return;
    const goalDone = today >= DAILY_GOAL;
    if (!goalDone && saved.passes === 0 && !anyway) return setFlow(flow ? { ...flow, step: "nopass" } : { step: "nopass", question, guess: "", kind: "fact" });
    const usePass = !goalDone && saved.passes > 0;
    setSaved((s) => ({
      ...s,
      pause: { until: pauseUntil("today"), kind: "today" },
      passes: usePass ? s.passes - 1 : s.passes,
      passDays: usePass ? [...s.passDays, dayKey(new Date())] : s.passDays,
    }));
    setFlow(null);
    if (usePass) push(currentId, { role: "status", tone: "lav", text: "Paused for today, 1 pause pass used", sub: `Your ${streakLabel(run)} is safe.` });
    void answer(currentId, question, { kind: flow?.kind });
  }

  const resume = () => setSaved((s) => ({ ...s, pause: null }));

  function openSecond(pos = 1, total = waiting.length) {
    const skipItem = pendingSkips(saved)[0];
    if (!skipItem) return setSecond(null);
    setSecond({ skip: skipItem, pos, total, guess: "", invalid: false, phase: "input" });
  }

  async function guessSecond() {
    if (!second || second.phase !== "input") return;
    const text = second.guess.trim();
    if (isEmptyGuess(text)) return setSecond({ ...second, invalid: true });
    const base = { ...saved, skips: saved.skips.map((s) => (s.id === second.skip.id ? { ...s, resolved: true } : s)) };
    const next = addGuess(base, { id: uid(), question: second.skip.question, guess: text, match: null, at: new Date().toISOString(), secondChance: true });
    const g = next.guesses[0];
    const n = todayCount(next);
    setSaved(next);
    if (n === DAILY_GOAL) setParty((p) => p + 1);
    const current: Second = { ...second, guess: text, phase: "loading" };
    setSecond(current);
    const counts = n === DAILY_GOAL ? `Goal reached, ${streakLabel(streak(next))}.` : `Counts toward today: ${Math.min(n, DAILY_GOAL)} of ${DAILY_GOAL}.`;
    try {
      const r = await ask(g.question, { guess: text });
      if (r.mode === "demo") setDemo(true);
      const match = typeof r.match === "number" ? r.match : null;
      setSaved((s) => setMatch(s, g.id, match));
      setSecond({ ...current, phase: "result", answer: r.answer, verdict: `${matchLabel(match)}, +${xpFor({ ...g, match })} XP. ${counts}` });
    } catch (e) {
      setSecond({ ...current, phase: "result", answer: e instanceof Error ? e.message : "The assistant is unavailable.", verdict: `Guess saved, +${g.xp} XP. ${counts}` });
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (second) {
        if (second.phase !== "loading") setSecond(null);
      } else if (!flow) return;
      else if (flow.step === "guess") cancelQuestion();
      else setFlow(backToGuess(flow));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });


  const appClass = `app-screen ${opening ? "opening" : ""} ${closing ? "closing" : ""}`;
  const inAssistant = screen === "assistant";
  const shown = Math.min(today, DAILY_GOAL);

  return (
    <Phone light={screen === "home"} onHome={goHome}>
      {screen === "home" && (
        <HomeScreen openAssistant={() => open("assistant")} openThinkFirst={() => open("thinkfirst")} widget={{ streak: run, today, goal: DAILY_GOAL, passes: saved.passes, xp: totalXp(saved), level: level(totalXp(saved)).n }} />
      )}

      {screen === "thinkfirst" && (
        <div className={appClass}>
          <ThinkFirstApp
            saved={saved}
            update={setSaved}
            onDemo={() => setDemo(true)}
            onGoal={() => setParty((p) => p + 1)}
            tab={tfTab}
            setTab={setTfTab}
            onAsk={() => open("assistant")}
            onBack={cameFromChat ? () => open("assistant") : undefined}
            onSecondChances={() => openSecond()}
            onReset={(kind) => {
              setSaved(kind === "sample" ? sampleData() : EMPTY);
              setChats({ list: [], currentId: null });
            }}
          />
        </div>
      )}

      {inAssistant && (
        <div className={appClass}>
          <section className="screen">
            <header className="chat-top">
              <span className="side">
                {currentId && <button className="round" aria-label="Back to chats" onClick={() => setCurrent(null)}><Back size={18} /></button>}
              </span>
              <h1>{currentId ? "Chat" : "Assistant"}{demo && <small>Demo answers</small>}</h1>
              <span className="side right">
                <button className="today-pill" onClick={() => open("thinkfirst", true)} aria-label={`Today ${shown} of ${DAILY_GOAL}. Open Think First`}>
                  Today {shown}/{DAILY_GOAL}
                </button>
              </span>
            </header>
            <div className="scroll chat" ref={scrollRef}>
              {!currentId ? (
                <div className={`empty ${chats.list.length ? "with-recent" : ""}`}>
                  <h2>What can I help with?</h2>
                  <div className="samples">
                    {SAMPLES.map((s) => (
                      <button key={s} className="sample" onClick={() => submit(s)}>{s}</button>
                    ))}
                  </div>
                  {chats.list.length > 0 && (
                    <div className="recent-chats">
                      <div className="rc-head"><b>Recent chats</b><button onClick={clearChats} disabled={busy}>Clear</button></div>
                      <div className="card rows">
                        {chats.list.slice(0, 5).map((c) => (
                          <button key={c.id} className="link" onClick={() => setCurrent(c.id)}>
                            <span><b>{chatTitle(c)}</b><small>{chatWhen(c.at)}</small></span>
                            <Chevron />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                chat.map((m) =>
                  m.role === "status" ? (
                    <div key={m.id} className={`status ${m.tone ?? "lav"}`}>
                      <span className="s-body">
                        <b>{m.text}</b>
                        {m.sub && <span>{m.sub}</span>}
                      </span>
                      {m.xp ? <em className="s-xp">+{m.xp} XP</em> : null}
                    </div>
                  ) : m.role === "bot" ? (
                    <div key={m.id} className="msg bot">{m.text}</div>
                  ) : (
                    <div key={m.id} className={`msg ${m.role}`}>
                      {m.text}
                      {m.retry && <button onClick={() => retry(m)} disabled={busy}><Retry size={14} />Try again</button>}
                    </div>
                  ),
                )
              )}
              {busyId !== null && busyId === currentId && (
                <div className="typing" aria-label="Assistant is typing"><i /><i /><i /></div>
              )}
            </div>

            <div className="dockarea">
              {nudge && !paused && (
                <div className="nudge" role="dialog" aria-label="Pause suggestion">
                  <h3>Looks like you&apos;re in a rush</h3>
                  <p>Pause for 15 minutes instead? Questions go straight to AI, then the guess step turns back on.</p>
                  <div className="pair">
                    <button className="btn primary" onClick={() => pause15()}>Pause 15 min</button>
                    <button className="btn outline" onClick={() => setNudgeId(null)}>Not now</button>
                  </div>
                </div>
              )}
              {paused && saved.pause && (
                <div className="paused">
                  <span className="p-text">Think First paused, {saved.pause.kind === "15m" ? `${pauseLeft(saved, now)} left` : "until tomorrow"}</span>
                  <button onClick={resume}>Resume</button>
                </div>
              )}
              {!paused && !nudge && waiting.length > 0 && (
                <button className="second-chip" onClick={() => openSecond()}>
                  Second chances <span className="count">{waiting.length}</span>
                </button>
              )}
            </div>

            <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask anything" aria-label="Your question" autoComplete="off" />
              <button type="submit" className="send" disabled={busy || !input.trim()} aria-label="Send"><Up /></button>
            </form>
          </section>
        </div>
      )}

      {inAssistant && flow?.step === "guess" && (
        <>
          <div className="dim" onClick={cancelQuestion} />
          <div className="sheet" role="dialog" aria-label={flow.kind === "choice" ? "What are you leaning toward?" : "Take a guess first"}>
            <div className="grab" />
            <div className="sheet-head">
              <span className="brandmark">Think First</span>
              <span className="head-meta">Today {shown}/{DAILY_GOAL}, {streakLabel(run)}</span>
            </div>
            <div className="asked"><small>You asked</small>{flow.question}</div>
            <h2>{flow.kind === "choice" ? "What are you leaning toward?" : "Take a guess first"}</h2>
            <p className="lead">{flow.kind === "choice" ? "There is no right answer here. Pick first, AI will weigh in on your pick." : "What would you say before AI answers?"}</p>
            <textarea
              className={`field ${flow.invalid ? "bad" : ""}`}
              value={flow.guess}
              ref={(el) => el?.focus({ preventScroll: true })}
              placeholder={flow.kind === "choice" ? "Your pick" : "Type your guess"}
              aria-label={flow.kind === "choice" ? "Your pick" : "Your guess"}
              onChange={(e) => setFlow({ ...flow, guess: e.target.value, invalid: false })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void saveGuess();
                }
              }}
            />
            {flow.invalid && <p className="hint">{flow.kind === "choice" ? "Any pick is fine. Or tap Skip, it is free." : "A rough guess is enough. Or tap Skip, it is free."}</p>}
            {flow.kind === "fact" && (
              <div className="sure">
                <div className="slider-head">
                  <span>How sure are you?</span>
                  <span className="slider-val">{CONFIDENCE_LABEL[flow.confidence ?? 3]}</span>
                </div>
                <div className="slider-wrap">
                  <span className="slider-ticks" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= (flow.confidence ?? 3) ? "on" : ""} />)}
                  </span>
                  <input
                    className="slider"
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={flow.confidence ?? 3}
                    aria-label="How sure are you"
                    aria-valuetext={CONFIDENCE_LABEL[flow.confidence ?? 3]}
                    onChange={(e) => setFlow({ ...flow, confidence: Number(e.target.value) as Confidence })}
                  />
                </div>
                <div className="slider-ends"><span>Not sure</span><span>Sure</span></div>
              </div>
            )}
            <button className="btn primary" onClick={() => void saveGuess()}>{flow.kind === "choice" ? "Save pick and ask" : "Save guess and ask"}</button>
            <button className="btn text solo" onClick={() => void saveGuess(true)}>{flow.kind === "choice" ? "Keep my choice, don't ask AI" : "Keep my answer, don't ask AI"} <em>+{XP.solo} XP</em></button>
            <div className="outs">
              <button className="strong" onClick={skip}>Skip</button>
              <button onClick={() => pause15(flow.question)}>Pause 15 min</button>
              <button className="dots3" aria-label="More options" onClick={() => setFlow({ ...flow, step: "more" })}><Dots /></button>
            </div>
          </div>
        </>
      )}

      {inAssistant && flow?.step === "more" && (
        <>
          <div className="dim" onClick={() => setFlow(backToGuess(flow))} />
          <div className="actions" role="dialog" aria-label="More options">
            <div className="group">
              <div className="cap">More options</div>
              <button className="row" onClick={() => pauseToday(flow.question)}>
                <span>
                  <b>Pause for today</b>
                  <small>{today >= DAILY_GOAL ? "Today's goal is done, no pass needed" : saved.passes > 0 ? `Uses 1 pause pass and keeps your ${streakLabel(run)}` : "No pause passes left"}</small>
                </span>
                {today < DAILY_GOAL && <span className="muted-n">{saved.passes} left</span>}
              </button>
              <button className="row" onClick={() => { setFlow(backToGuess(flow)); open("thinkfirst", true); }}>
                <span><b>Think First settings</b><small>Streak, goal, friends and rules</small></span>
                <Chevron />
              </button>
            </div>
            <button className="group cancel" onClick={() => setFlow(backToGuess(flow))}>Cancel</button>
          </div>
        </>
      )}

      {inAssistant && flow?.step === "nopass" && (
        <div className="modal-wrap">
          <div className="dim" onClick={() => setFlow(backToGuess(flow))} />
          <div className="modal" role="dialog" aria-label="Pause for today">
            <h2>Pause for today?</h2>
            <div className="asked"><small>You asked</small>{flow.question}</div>
            <p>You have no pause passes left. If you don&apos;t reach today&apos;s goal, your {streakLabel(run).replace("No streak yet", "streak")} starts over.</p>
            <div className="stake">
              <span>Today&apos;s goal</span>
              <b>{today} of {DAILY_GOAL} guesses</b>
            </div>
            <button className="btn primary" onClick={() => setFlow(backToGuess(flow))}>Go back and guess</button>
            <button className="btn text" onClick={() => pauseToday(flow.question, true)}>Pause anyway</button>
          </div>
        </div>
      )}

      {screen !== "home" && second && (
        <div className="modal-wrap">
          <div className="dim" onClick={() => second.phase !== "loading" && setSecond(null)} />
          <div className="modal" role="dialog" aria-label="Second chance">
            <div className="modal-head">
              <b className="m-title">Second chance</b>
              <span className="pos">{second.pos} of {second.total}</span>
            </div>
            <p className="when">{whenSkipped(second.skip.at)}</p>
            <h2 className="q">{second.skip.question}</h2>
            {second.phase === "input" ? (
              <>
                <textarea
                  className={`field ${second.invalid ? "bad" : ""}`}
                  value={second.guess}
                  ref={(el) => el?.focus({ preventScroll: true })}
                  placeholder="Type your guess"
                  aria-label="Your guess"
                  onChange={(e) => setSecond({ ...second, guess: e.target.value, invalid: false })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void guessSecond();
                    }
                  }}
                />
                {second.invalid && <p className="hint">A rough guess is enough.</p>}
                <button className="btn primary" onClick={() => void guessSecond()}>Guess it now</button>
                <button className="btn text" onClick={() => setSecond(null)}>Close</button>
              </>
            ) : (
              <>
                <div className="reveal mine"><small>Your guess</small>{second.guess}</div>
                <div className="reveal">
                  <small>AI answer</small>
                  {second.phase === "loading" ? <span className="typing"><i /><i /><i /></span> : second.answer}
                </div>
                {second.phase === "result" && (
                  <>
                    <p className={`verdict ${second.verdict?.startsWith("Not quite") ? "off" : ""}`}>{second.verdict}</p>
                    {waiting.length > 0 && second.pos < second.total ? (
                      <button className="btn primary" onClick={() => openSecond(second.pos + 1, second.total)}>Next one</button>
                    ) : (
                      <button className="btn primary" onClick={() => setSecond(null)}>Done</button>
                    )}
                    {waiting.length > 0 && second.pos < second.total && <button className="btn text" onClick={() => setSecond(null)}>Close</button>}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {party > 0 && <div className="party" key={party}><Confetti /></div>}
    </Phone>
  );
}
