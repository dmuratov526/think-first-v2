"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { ask } from "@/lib/ask";
import { Back, Check, Chevron, Help as HelpIcon, Plus, TabIcon } from "@/components/icons";
import {
  type Saved,
  DAILY_GOAL,
  FRIEND_STREAK,
  GUESS_OFF,
  MAX_PASSES,
  TEAM_GOAL,
  XP,
  addGuess,
  board,
  isEmptyGuess,
  dayKey,
  daysToNextPass,
  isPaused,
  level,
  matchLabel,
  pendingSkips,
  setMatch,
  streak,
  streakLabel,
  todayCount,
  totalXp,
  uid,
  weekDays,
  weekGuesses,
  weekXp,
  xpFor,
} from "@/lib/store";

export type Tab = "today" | "friends" | "you";

type Props = {
  saved: Saved;
  update: Dispatch<SetStateAction<Saved>>;
  tab: Tab;
  setTab: (t: Tab) => void;
  onBack?: () => void; // set when Think First was opened from the Assistant
  onAsk: () => void;
  onSecondChances: () => void;
  onReset: (kind: "sample" | "empty") => void;
  onDemo: () => void;
  onGoal: () => void;
};

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "today", label: "Today" },
  { id: "friends", label: "Friends" },
  { id: "you", label: "You" },
];

/** A row of thin bars, filled from the left: the segmented meter from the reference. */
export function Ticks({ value, total, count = 28, label }: { value: number; total: number; count?: number; label: string }) {
  const on = Math.round((Math.min(value, total) / total) * count);
  return (
    <span className="ticks" role="img" aria-label={label}>
      {Array.from({ length: count }, (_, i) => <i key={i} className={i < on ? "on" : ""} />)}
    </span>
  );
}

/** Today's goal as a ring of three segments, one per guess. */
function GoalRing({ done, goal }: { done: number; goal: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const gap = 14;
  const seg = c / goal - gap;
  return (
    <svg className="ring" viewBox="0 0 112 112" width="112" height="112" role="img" aria-label={`${Math.min(done, goal)} of ${goal} guesses today`}>
      {Array.from({ length: goal }, (_, i) => (
        <circle
          key={i}
          cx="56"
          cy="56"
          r={r}
          fill="none"
          className={i < done ? "on" : ""}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${seg} ${c - seg}`}
          strokeDashoffset={-(i * (c / goal)) - gap / 2}
          transform="rotate(-90 56 56)"
        />
      ))}
      <text x="56" y="60" textAnchor="middle" className="ring-n">{Math.min(done, goal)}/{goal}</text>
      <text x="56" y="77" textAnchor="middle" className="ring-l">today</text>
    </svg>
  );
}

/** The one thing the app is about: today's three guesses and the streak they protect. */
function Hero({ saved }: { saved: Saved }) {
  const run = streak(saved);
  const today = todayCount(saved);
  const left = DAILY_GOAL - today;
  const onPass = saved.passDays.includes(dayKey(new Date()));
  const paused = isPaused(saved) && saved.pause?.kind === "today";
  let title: string;
  let sub: string;
  if (left <= 0) [title, sub] = ["Today's goal is done", run > 0 ? `Your streak is now ${run} ${run === 1 ? "day" : "days"}.` : "Your streak starts today."];
  else if (onPass || paused) [title, sub] = ["Paused for today", onPass ? `A pause pass is keeping your ${streakLabel(run)}.` : "Questions go straight to AI until tomorrow."];
  else [title, sub] = [`${left} more ${left === 1 ? "guess" : "guesses"} today`, run > 0 ? `to keep your ${streakLabel(run)}` : "to start a streak"];
  return (
    <div className="card hero">
      <div className="hero-top">
        <div className="hero-text">
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
        <GoalRing done={today} goal={DAILY_GOAL} />
      </div>
      <div className="week-head"><b>{streakLabel(run)}</b><span>This week</span></div>
      <div className="week" aria-label="This week">
        {weekDays(saved).map((d) => (
          <div key={d.label} className={`day ${d.done ? "done" : ""} ${d.today ? "today" : ""} ${d.future ? "future" : ""}`} aria-label={`${d.label} ${d.date}${d.done ? ", goal reached" : ""}`}>
            <span>{d.label}</span>
            <b>{d.date}</b>
            <i>{d.done && <Check size={11} />}</i>
          </div>
        ))}
      </div>
    </div>
  );
}

function GuessOff({ saved, update, onDemo, onGoal }: Pick<Props, "saved" | "update" | "onDemo" | "onGoal">) {
  const [guess, setGuess] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [state, setState] = useState<{ phase: "input" | "loading" } | { phase: "result"; mine: string; answer: string; match: number | null; xp: number }>({ phase: "input" });
  const g = GUESS_OFF;

  async function play() {
    const text = guess.trim();
    if (state.phase !== "input") return;
    if (isEmptyGuess(text)) return setInvalid(true);
    const next = addGuess(saved, { id: uid(), question: g.question, guess: text, match: null, at: new Date().toISOString() });
    const row = next.guesses[0];
    update({ ...next, guessOffDone: true });
    if (todayCount(next) === DAILY_GOAL) onGoal();
    setState({ phase: "loading" });
    try {
      const r = await ask(g.question, { guess: text });
      if (r.mode === "demo") onDemo();
      const match = typeof r.match === "number" ? r.match : null;
      update((s) => setMatch(s, row.id, match));
      setState({ phase: "result", mine: text, answer: r.answer, match, xp: xpFor({ ...row, match }) });
    } catch (e) {
      setState({ phase: "result", mine: text, answer: e instanceof Error ? e.message : "The assistant is unavailable.", match: null, xp: row.xp });
    }
  }

  if (saved.guessOffDone && state.phase === "input") return null;
  if (state.phase === "result") {
    const won = state.match !== null && state.match > g.friendMatch;
    return (
      <div className="card todo">
        <div className="todo-tag"><b>{state.match === null ? "Guess saved" : won ? "You were closer" : `${g.friend} was closer`}</b><span className="s-xp">+{state.xp} XP</span></div>
        <h3>{g.question}</h3>
        <div className="versus">
          <div className={won ? "win" : ""}><small>You{state.match !== null ? `, ${matchLabel(state.match).toLowerCase()}` : ""}</small>{state.mine}</div>
          <div className={!won && state.match !== null ? "win" : ""}><small>{g.friend}, {matchLabel(g.friendMatch).toLowerCase()}</small>{g.friendGuess}</div>
        </div>
        <div className="reveal"><small>AI answer</small>{state.answer}</div>
      </div>
    );
  }
  return (
    <div className="card todo">
      <div className="todo-tag">
        <b>Guess-off</b>
        <em>from {g.friend}</em>
      </div>
      <h3>{g.question}</h3>
      <p>{g.friend}&apos;s guess stays hidden until you answer.</p>
      {state.phase === "loading" ? (
        <div className="typing"><i /><i /><i /></div>
      ) : (
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void play(); }}>
          <input value={guess} className={invalid ? "bad" : ""} onChange={(e) => { setGuess(e.target.value); setInvalid(false); }} placeholder="Your guess" aria-label="Your guess" autoComplete="off" />
          <button className="btn primary" disabled={!guess.trim()}>Guess</button>
        </form>
      )}
      {invalid && <p className="hint">A rough guess is enough.</p>}
    </div>
  );
}

function Today({ saved, update, setTab, onSecondChances, onDemo, onGoal, openHelp }: Props & { openHelp: () => void }) {
  const waiting = pendingSkips(saved).length;
  const xp = totalXp(saved);
  const lv = level(xp);
  const toPass = daysToNextPass(saved);
  return (
    <>
      <Hero saved={saved} />

      <h2 className="label">Up next</h2>
      {waiting > 0 ? (
        <div className="card todo">
          <div className="todo-tag"><b>Second chances</b><em>{waiting} waiting</em></div>
          <h3>Guess a question you skipped</h3>
          <p>Each one counts toward today, same as a fresh guess.</p>
          <button className="btn soft" onClick={onSecondChances}>Guess one now</button>
        </div>
      ) : (
        <div className="card todo quiet">
          <div className="todo-tag"><b>Second chances</b></div>
          <h3>Nothing waiting</h3>
          <p>Questions you skip in the Assistant wait here.</p>
        </div>
      )}
      <GuessOff saved={saved} update={update} onDemo={onDemo} onGoal={onGoal} />

      <div className="tiles">
        <button className="card mini" onClick={() => setTab("you")}>
          <small>Level {lv.n}</small>
          <b>{xp}<span> XP</span></b>
          <Ticks value={lv.into} total={lv.size} count={16} label={`${lv.into} of ${lv.size} XP into this level`} />
          <em>{lv.size - lv.into} XP to level {lv.n + 1}</em>
        </button>
        <button className="card mini" onClick={openHelp}>
          <small>Pause passes</small>
          <b>{saved.passes}<span> of {MAX_PASSES}</span></b>
          <span className="passes">{Array.from({ length: MAX_PASSES }, (_, i) => <i key={i} className={i < saved.passes ? "on" : ""} />)}</span>
          <em>{saved.passes >= MAX_PASSES ? "You hold the maximum" : `Next in ${toPass} streak ${toPass === 1 ? "day" : "days"}`}</em>
        </button>
      </div>
    </>
  );
}

function Friends({ saved, update, onDemo, onGoal, toast }: Pick<Props, "saved" | "update" | "onDemo" | "onGoal"> & { toast: (t: string) => void }) {
  const rows = board(saved);
  const me = rows.findIndex((r) => r.me);
  const ahead = me > 0 ? rows[me - 1] : null;
  const today = todayCount(saved);
  const mine = weekGuesses(saved);
  const team = mine + TEAM_GOAL.friendGuesses;
  let standing = "You lead this week.";
  if (ahead) {
    const gap = ahead.days - rows[me].days;
    standing = gap > 0 ? `You are ${gap} ${gap === 1 ? "day" : "days"} behind ${ahead.name}.` : `You are tied with ${ahead.name}, more guesses break the tie.`;
  }
  return (
    <>
      <h1 className="page">Friends this week</h1>
      <p className="lead">Ranked by days you reached the goal this week, not by XP or level, so everyone starts even on Monday. <b>{standing}</b></p>
      <div className="card board">
        {rows.map((r, i) => (
          <div key={r.name} className={`brow ${r.me ? "me" : ""}`}>
            <span className="rank">{i + 1}</span>
            <span className="avatar">{r.name[0]}</span>
            <span className="who">
              <b>{r.name}</b>
              <small>{r.streak > 0 && (r.me || r.days > 0) ? streakLabel(r.streak) : "No streak yet"}</small>
            </span>
            <span className="score">
              <b>{r.days} / 7 days</b>
              <small>{r.guesses} {r.guesses === 1 ? "guess" : "guesses"}</small>
            </span>
          </div>
        ))}
      </div>
      <p className="fine">Resets every Monday, so a friend who joined yesterday can win this week. Friends are sample data in this prototype.</p>

      <h2 className="label">Together</h2>
      <div className="card together">
        <div className="card-head"><b>{TEAM_GOAL.target} guesses with {TEAM_GOAL.friend}</b><span className="muted">{Math.min(team, TEAM_GOAL.target)} of {TEAM_GOAL.target}</span></div>
        <Ticks value={team} total={TEAM_GOAL.target} count={TEAM_GOAL.target} label={`${Math.min(team, TEAM_GOAL.target)} of ${TEAM_GOAL.target} guesses`} />
        <div className="split"><span>You: {mine}</span><span>{TEAM_GOAL.friend}: {TEAM_GOAL.friendGuesses}</span></div>
        <p className="note">{team >= TEAM_GOAL.target ? "You both made it this week." : `A shared goal for this week, ${TEAM_GOAL.target - team} to go.`}</p>
        <hr />
        <div className="card-head"><b>Streak with {FRIEND_STREAK.friend}</b><span className="muted">{FRIEND_STREAK.days + (today > 0 ? 1 : 0)} days</span></div>
        <p className="note">{today > 0 ? "You both guessed today." : `${FRIEND_STREAK.friend} guessed today. One guess from you keeps it going.`}</p>
      </div>
      <GuessOff saved={saved} update={update} onDemo={onDemo} onGoal={onGoal} />
      <div className="pair">
        <button className="btn outline" onClick={() => toast(`Question sent to ${GUESS_OFF.friend}`)}>Start a guess-off</button>
        <button className="btn primary" onClick={() => toast("Invite link copied")}>Invite a friend</button>
      </div>
    </>
  );
}

function You({ saved, onReset, openHelp, openWhy }: Pick<Props, "saved" | "onReset"> & { openHelp: () => void; openWhy: () => void }) {
  const xp = totalXp(saved);
  const lv = level(xp);
  const scored = saved.guesses.filter((g) => g.match !== null);
  const accuracy = scored.length ? Math.round(scored.reduce((sum, g) => sum + (g.match ?? 0), 0) / scored.length) : 0;
  return (
    <>
      <div className="profile">
        <span className="avatar big">Y</span>
        <div>
          <h1>Level {lv.n}</h1>
          <p>{xp} XP, {lv.size - lv.into} to level {lv.n + 1}</p>
        </div>
      </div>
      <Ticks value={lv.into} total={lv.size} count={30} label={`${lv.into} of ${lv.size} XP into this level`} />

      <div className="card stats">
        <div><b>{streak(saved)}</b><small>day streak</small></div>
        <div><b>{weekXp(saved)}</b><small>XP this week</small></div>
        <div><b>{weekGuesses(saved)}</b><small>guesses this week</small></div>
        <div><b>{accuracy}%</b><small>average accuracy</small></div>
      </div>

      <h2 className="label">Recent guesses</h2>
      {saved.guesses.length === 0 ? (
        <div className="card todo quiet"><p>Nothing yet. Ask the Assistant something and guess first.</p></div>
      ) : (
        <div className="card rows">
          {saved.guesses.slice(0, 6).map((g) => {
            const verdict = g.solo ? "On your own" : g.choice ? "Your pick" : matchLabel(g.match);
            const tone = g.solo || g.choice ? "plain" : g.match === null ? "plain" : g.match >= 80 ? "good" : g.match >= 50 ? "mid" : "off";
            return (
              <div key={g.id} className="rule">
                <span><b>{g.question}</b><small>{g.guess}</small></span>
                <em className={tone}>{verdict}<small>+{g.xp} XP</small></em>
              </div>
            );
          })}
        </div>
      )}

      <h2 className="label">About</h2>
      <div className="card rows">
        <button className="link" onClick={openHelp}><span><b>How it works</b><small>Goal, streak, pause passes and XP</small></span><Chevron /></button>
        <button className="link" onClick={openWhy}><span><b>Why guess first</b><small>What the research says</small></span><Chevron /></button>
      </div>

      <h2 className="label">Prototype data</h2>
      <div className="card rows">
        <button className="link" onClick={() => onReset("sample")}><span><b>Load sample history</b><small>A 10-day streak with one pass</small></span></button>
        <button className="link" onClick={() => onReset("empty")}><span><b>Start from zero</b><small>Clears guesses, skips and chats</small></span></button>
      </div>
    </>
  );
}

const EARN: Array<[string, string]> = [
  ["Guess, then ask", `+${XP.guess}`],
  ["Spot on", `+${XP.spotOn}`],
  ["Close enough", `+${XP.close}`],
  ["Confidence matched the result", `+${XP.calibrated}`],
  ["Kept your own answer, no AI", `+${XP.solo}`],
];

function Help() {
  return (
    <>
      <h2>How it works</h2>
      <div className="help">
        <section>
          <h3>Three guesses make a day</h3>
          <p>Before AI answers, you guess. Three guesses and today counts. Skipping is free, it just does not count, and the question waits in Second chances.</p>
        </section>
        <section>
          <h3>Streak and pause passes</h3>
          <p>Days in a row are your streak. Every 7th streak day earns a pause pass, two at most. A pass keeps the streak on a day you pause.</p>
        </section>
        <section>
          <h3>XP</h3>
          <div className="earn">
            {EARN.map(([what, gain]) => <div key={what}><span>{what}</span><b>{gain}</b></div>)}
          </div>
          <p>After 10 guesses in a day each next one is worth half, so asking more never beats thinking better.</p>
        </section>
      </div>
    </>
  );
}

function Why() {
  return (
    <>
      <h2>Why guess first</h2>
      <p className="lead">What the research says</p>
      <div className="help">
        <section>
          <h3>Trying first makes it stick</h3>
          <p>People remember an answer better when they tried to produce it themselves first, even when the attempt was wrong.<cite>Kornell, Hays and Bjork, 2009</cite></p>
        </section>
        <section>
          <h3>Committing beats explaining</h3>
          <p>Committing to your own judgment before seeing the AI answer cuts blind acceptance of wrong suggestions.<cite>Buçinca, Malaya and Gajos, CSCW 2021</cite></p>
        </section>
        <section>
          <h3>Answers on request cost you</h3>
          <p>Students who practised with an AI that gave answers on request did 17% worse without it. Hints instead of answers showed no such drop.<cite>Bastani et al., PNAS 2025</cite></p>
        </section>
      </div>
    </>
  );
}

export default function ThinkFirstApp(props: Props) {
  const { saved, tab, setTab } = props;
  const [info, setInfo] = useState<"help" | "why" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const toast = (t: string) => {
    setNote(t);
    window.setTimeout(() => setNote(null), 1800);
  };

  return (
    <section className="screen tf">
      <header className="tf-top">
        {props.onBack ? (
          <button className="back" onClick={props.onBack}><span className="round"><Back size={16} /></span>Assistant</button>
        ) : (
          <span className="brandmark">Think First</span>
        )}
        <button className="round" aria-label="How it works" onClick={() => setInfo("help")}><HelpIcon size={19} /></button>
      </header>

      <div className="scroll" key={tab}>
        {tab === "today" && <Today {...props} openHelp={() => setInfo("help")} />}
        {tab === "friends" && <Friends saved={saved} update={props.update} onDemo={props.onDemo} onGoal={props.onGoal} toast={toast} />}
        {tab === "you" && <You saved={saved} onReset={props.onReset} openHelp={() => setInfo("help")} openWhy={() => setInfo("why")} />}
      </div>

      <div className="tabdock">
        <nav className="tabbar" aria-label="Think First">
          {TABS.map((t) => {
            const I = TabIcon[t.id];
            return (
              <button key={t.id} className={tab === t.id ? "on" : ""} aria-current={tab === t.id ? "page" : undefined} aria-label={t.label} onClick={() => setTab(t.id)}>
                <I size={20} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
        <button className="fab" aria-label="Ask the Assistant" onClick={props.onAsk}><Plus /></button>
      </div>

      {info && (
        <>
          <div className="dim" onClick={() => setInfo(null)} />
          <div className="sheet info" role="dialog" aria-label={info === "help" ? "How it works" : "Why guess first"}>
            <div className="grab" />
            {info === "help" ? <Help /> : <Why />}
            <button className="btn primary" onClick={() => setInfo(null)}>Got it</button>
          </div>
        </>
      )}
      {note && <div className="toast">{note}</div>}
    </section>
  );
}
