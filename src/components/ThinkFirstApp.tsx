"use client";

import { useState, type ReactNode } from "react";
import Friends from "@/components/Friends";
import Settings from "@/components/Settings";
import { Back, Bulb, Check, Chevron, Help as HelpIcon, Plus, Retry, Shield, TabIcon } from "@/components/icons";
import * as A from "@/lib/thinkfirst/actions";
import { CATEGORY_LABEL, TF } from "@/lib/thinkfirst/config";
import { gutScore } from "@/lib/thinkfirst/gut";
import { levelInfo } from "@/lib/thinkfirst/levels";
import { milestones, nearestStrength } from "@/lib/thinkfirst/milestones";
import { brainFirstRate, hitRate, knewIt, percent, recentWins, strengths, triesIn, weekRange } from "@/lib/thinkfirst/stats";
import { streakCalendar, streakLabel, type CalendarDay } from "@/lib/thinkfirst/streak";
import { addDays, clockTime, HOUR, localDate, startOfDate, weekdayOf } from "@/lib/thinkfirst/time";
import type { AttemptRecord, TFState } from "@/lib/thinkfirst/types";
import { CONFIDENCE_LABEL, CONFIDENCES } from "@/lib/thinkfirst/types";

export type Tab = "today" | "friends" | "you";

export const SAMPLE_QUESTION = "What's the capital of Australia?";

type Props = {
  tf: TFState;
  now: number;
  tab: Tab;
  setTab: (t: Tab) => void;
  onBack?: () => void; // set when Think First was opened from the Assistant
  onAsk: (question?: string) => void;
  onReset: (kind: "sample" | "empty") => void;
  toast: (text: string) => void;
  onWarmup: () => void;
  openDemo?: () => void;
};

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "today", label: "Today" },
  { id: "friends", label: "Friends" },
  { id: "you", label: "You" },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A row of thin bars, filled from the left: the segmented meter from the reference. */
export function Ticks({ value, total, count = 28, label }: { value: number; total: number; count?: number; label: string }) {
  const on = total > 0 ? Math.round((Math.min(value, total) / total) * count) : 0;
  return (
    <span className="ticks" role="img" aria-label={label}>
      {Array.from({ length: count }, (_, i) => <i key={i} className={i < on ? "on" : ""} />)}
    </span>
  );
}

/** Today's goal as a ring, one segment per try. */
function GoalRing({ done, goal }: { done: number; goal: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const gap = goal > 1 ? 14 : 0;
  const seg = c / goal - gap;
  return (
    <svg className="ring" viewBox="0 0 112 112" width="112" height="112" role="img" aria-label={`${Math.min(done, goal)} of ${goal} tries today`}>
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

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_ICON: Partial<Record<CalendarDay["status"], ReactNode>> = {
  try: <Check size={11} />,
  aifree: <Bulb size={12} />,
  freeze: <Shield size={11} />,
  repaired: <Retry size={11} />,
};
const DAY_WORDS: Record<CalendarDay["status"], string> = {
  try: "tried first",
  aifree: "AI-free day",
  freeze: "freeze used",
  repaired: "repaired",
  missed: "missed",
  today: "today",
  none: "",
};

/** The last 14 days in two rows of the existing week strip. */
function StreakCalendar({ tf, today }: { tf: TFState; today: string }) {
  const days = streakCalendar(tf.days, today, tf.installedOn);
  const todayCredit = A.dayOf(tf, today).streakCredit;
  const rows = [days.slice(0, 7), days.slice(7)];
  return (
    <>
      {rows.map((row, r) => (
        <div key={r} className="week" aria-label={r === 0 ? "Last week" : "This week"}>
          {row.map((d) => {
            const isToday = d.date === today;
            const status = isToday && todayCredit ? "try" : d.status;
            const done = !!DAY_ICON[status];
            const n = Number(d.date.slice(8));
            const words = DAY_WORDS[status];
            return (
              <div key={d.date} className={`day ${done ? "done" : ""} ${isToday ? "today" : ""}`} aria-label={`${WEEKDAY[weekdayOf(d.date)]} ${n}${words && !isToday ? `, ${words}` : ""}`}>
                <span>{WEEKDAY[weekdayOf(d.date)]}</span>
                <b>{n}</b>
                <i>{DAY_ICON[status]}</i>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

/** Today's goal, the streak it keeps and the last two weeks. */
function Hero({ tf, now }: { tf: TFState; now: number }) {
  const today = localDate(now);
  const day = A.dayOf(tf, today);
  const goal = tf.settings.dailyGoal;
  const n = tf.streak.current;
  const left = goal - day.tries;
  const paused = A.isPaused(tf, now) && tf.pause;
  let title: string;
  let sub: string;
  if (left <= 0) [title, sub] = ["Today's goal is done", n > 0 ? `Your streak is ${plural(n, "day")}.` : "Your streak starts today."];
  else if (paused) [title, sub] = [`Quiet until ${clockTime(paused.until)}`, "Questions go straight to the AI until then. Pausing never touches your streak."];
  else {
    title = `${left} more ${left === 1 ? "try" : "tries"} today`;
    if (day.streakCredit) sub = `Your ${n}-day streak is safe today.`;
    else if (n > 0) sub = `One try keeps your ${n}-day streak.`;
    else if (tf.streak.best > 0) sub = `Day 1 of a new streak, best: ${plural(tf.streak.best, "day")}.`;
    else sub = "Your first guess starts your streak.";
  }
  return (
    <div className="card hero">
      <div className="hero-top">
        <div className="hero-text">
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
        <GoalRing done={day.tries} goal={goal} />
      </div>
      <div className="week-head"><b>{streakLabel(n)}</b><span>{tf.streak.best > n ? `Best: ${plural(tf.streak.best, "day")}` : "Last 14 days"}</span></div>
      <StreakCalendar tf={tf} today={today} />
    </div>
  );
}

function weekXp(tf: TFState, today: string, weeksAgo = 0): number {
  const r = weekRange(today, weeksAgo);
  return Object.values(tf.days).filter((d) => d.localDate >= r.from && d.localDate <= r.to).reduce((sum, d) => sum + d.earned - d.penalties, 0);
}

/** Section 13: this week's numbers in the existing stats grid. */
function WeekStats({ tf, today }: { tf: TFState; today: string }) {
  const r = weekRange(today);
  const brain = brainFirstRate(tf.eligible, r);
  const before = brainFirstRate(tf.eligible, weekRange(today, 1));
  const hits = hitRate(tf.attempts, r);
  const knew = knewIt(tf.attempts, r);
  const tries = triesIn(tf.attempts, tf.sketches, r);
  let change = "";
  if (brain.rate !== null && before.rate !== null) {
    const d = Math.round((brain.rate - before.rate) * 100);
    change = d === 0 ? ", same as last week" : `, ${d > 0 ? "up" : "down"} ${Math.abs(d)} from last week`;
  }
  return (
    <div className="card stats">
      <div><b>{percent(brain.rate)}</b><small>brain first{change}</small></div>
      <div><b>{percent(hits.rate)}</b><small>right{hits.closeShare ? `, ${percent(hits.closeShare)} close` : ""}</small></div>
      <div><b>{knew.length}</b><small>knew it</small></div>
      <div><b>{tries}</b><small>{tries === 1 ? "try" : "tries"}</small></div>
    </div>
  );
}

function GutCard({ tf }: { tf: TFState }) {
  const g = gutScore(tf.attempts);
  const levels = CONFIDENCES.filter((c) => g.levels[c].n > 0).map((c) => `${CONFIDENCE_LABEL[c]} ${percent(g.levels[c].rate)}`);
  return (
    <div className="card todo">
      <div className="todo-tag"><b>Gut Score</b><em>{g.tier}</em></div>
      <h3>{g.insight}</h3>
      <p>{levels.length ? `Right when you said ${levels.join(", ")}.` : "Pick how sure you are when you guess, and this fills in."}</p>
    </div>
  );
}

const VERDICT_TEXT: Record<string, [string, string]> = {
  right: ["Right", "good"],
  close: ["So close", "mid"],
  not_quite: ["Not quite", "off"],
  subjective: ["Your call", "plain"],
};

function AttemptRows({ rows, tag }: { rows: AttemptRecord[]; tag?: string }) {
  return (
    <div className="card rows">
      {rows.map((a) => {
        const [verdict, tone] = a.grade ? VERDICT_TEXT[a.grade.verdict] : ["Guess saved", "plain"];
        return (
          <div key={a.id} className="rule">
            <span><b>{a.question}</b><small>{a.guess}</small></span>
            <em className={tone}>{tag ?? verdict}<small>+{a.awarded} XP</small></em>
          </div>
        );
      })}
    </div>
  );
}

function Today({ tf, now, setTab, onAsk, onWarmup, openHelp }: Props & { openHelp: () => void }) {
  const today = localDate(now);
  const lv = levelInfo(tf.xp.total, tf.xp.levelMax);
  const fresh = tf.attempts.length === 0 && tf.streak.best === 0;
  const toFreeze = TF.streak.FREEZE_EVERY_DAYS - (tf.streak.current % TF.streak.FREEZE_EVERY_DAYS);
  const wins = recentWins(tf.attempts);
  const repair = A.repairOpen(tf, now) && tf.streak.brokenOn ? startOfDate(addDays(tf.streak.brokenOn, 1)) + TF.streak.REPAIR_WINDOW_HOURS * HOUR : null;
  return (
    <>
      <Hero tf={tf} now={now} />

      {fresh && (
        <>
          <h2 className="label">Up next</h2>
          <div className="card todo">
            <div className="todo-tag"><b>Start here</b></div>
            <h3>Your first guess starts your streak</h3>
            <p>Ask the Assistant something you can probably answer, and guess before the answer shows.</p>
            <button className="btn soft" onClick={() => onAsk(SAMPLE_QUESTION)}>Try a sample question</button>
          </div>
        </>
      )}

      {!fresh && (
        <>
          <h2 className="label">Up next</h2>
          <div className="card todo">
            <div className="todo-tag"><b>Warm-up</b><em>{repair ? "Repairs your streak" : "5 questions"}</em></div>
            {repair ? (
              <>
                <h3>Get your {tf.streak.brokenStreak}-day streak back</h3>
                <p>Finish a 5-question warm-up by {clockTime(repair) === "12:00 am" ? `the end of ${new Date(repair - 1).toLocaleDateString("en-US", { weekday: "long" })}` : `${new Date(repair).toLocaleDateString("en-US", { weekday: "long" })} ${clockTime(repair)}`}.</p>
              </>
            ) : (
              <>
                <h3>Interview or quiz soon?</h3>
                <p>5-minute warm-up from your recent questions.</p>
              </>
            )}
            <button className="btn soft" onClick={onWarmup}>Start warm-up</button>
          </div>
        </>
      )}

      <div className="tiles">
        <button className="card mini" onClick={() => setTab("you")}>
          <small>Level {lv.n}</small>
          <b>{tf.xp.total}<span> XP</span></b>
          <Ticks value={lv.into} total={lv.size} count={16} label={`${lv.into} of ${lv.size} XP into this level`} />
          <em>{lv.toNext} XP to level {lv.n + 1}</em>
        </button>
        <button className="card mini" onClick={openHelp}>
          <small>Streak freezes</small>
          <b>{tf.streak.freezes}<span> of {TF.streak.MAX_FREEZES}</span></b>
          <span className="passes">{Array.from({ length: TF.streak.MAX_FREEZES }, (_, i) => <i key={i} className={i < tf.streak.freezes ? "on" : ""} />)}</span>
          <em>{tf.streak.freezes >= TF.streak.MAX_FREEZES ? "You hold the maximum" : `Next in ${plural(toFreeze, "streak day")}`}</em>
        </button>
      </div>

      {!fresh && (
        <>
          <h2 className="label">This week</h2>
          <WeekStats tf={tf} today={today} />
          <GutCard tf={tf} />
        </>
      )}

      {wins.length > 0 && (
        <>
          <h2 className="label">Recent wins</h2>
          <AttemptRows rows={wins} tag="Knew it" />
        </>
      )}
    </>
  );
}

function You({ tf, now, onReset, toast, openDemo, openHelp, openWhy }: Pick<Props, "tf" | "now" | "onReset" | "toast" | "openDemo"> & { openHelp: () => void; openWhy: () => void }) {
  const today = localDate(now);
  const lv = levelInfo(tf.xp.total, tf.xp.levelMax);
  const st = strengths(tf.attempts, tf.catchUps);
  const next = milestones(tf);
  const nearest = nearestStrength(tf);
  return (
    <>
      <div className="profile">
        <span className="avatar big">Y</span>
        <div>
          <h1>Level {lv.n}</h1>
          <p>{tf.xp.total} XP, {lv.toNext} to level {lv.n + 1}</p>
        </div>
      </div>
      <Ticks value={lv.into} total={lv.size} count={30} label={`${lv.into} of ${lv.size} XP into this level`} />

      <div className="card stats">
        <div><b>{tf.streak.current}</b><small>day streak</small></div>
        <div><b>{tf.streak.best}</b><small>best streak</small></div>
        <div><b>{weekXp(tf, today)}</b><small>XP this week</small></div>
        <div><b>{triesIn(tf.attempts, tf.sketches, weekRange(today))}</b><small>tries this week</small></div>
      </div>

      <h2 className="label">Next milestones</h2>
      <div className="card rows">
        {next.map((m) => (
          <div key={m.key} className="rule">
            <span><b>{m.title}</b><small>{m.detail}</small></span>
            <em className={m.value > 0 ? "mid" : "off"}>{m.value}<small>of {m.target}</small></em>
          </div>
        ))}
      </div>

      {st.top.length === 0 && !st.leaning && (
        <>
          <h2 className="label">Strengths</h2>
          <div className="card todo quiet">
            <p>{nearest ? `${nearest.label} is ${nearest.need - nearest.n} graded ${nearest.need - nearest.n === 1 ? "guess" : "guesses"} from your first strength.` : "Your strongest topics show here after 5 graded guesses in one topic."}</p>
          </div>
        </>
      )}

      {(st.top.length > 0 || st.leaning) && (
        <>
          <h2 className="label">Strengths</h2>
          <div className="card rows">
            {st.top.map((t) => (
              <div key={t.category} className="rule">
                <span><b>{CATEGORY_LABEL[t.category] ?? t.category}</b><small>{plural(t.n, "graded guess", "graded guesses")}</small></span>
                <em className="good">{percent(t.rate)}<small>right</small></em>
              </div>
            ))}
            {st.leaning && (
              <div className="rule">
                <span><b>Leaning on AI most</b><small>{CATEGORY_LABEL[st.leaning] ?? st.leaning}</small></span>
              </div>
            )}
          </div>
        </>
      )}

      <h2 className="label">Recent guesses</h2>
      {tf.attempts.length === 0 ? (
        <div className="card todo quiet"><p>Nothing yet. Ask the Assistant something and guess first.</p></div>
      ) : (
        <AttemptRows rows={tf.attempts.slice(0, 6)} />
      )}

      <Settings tf={tf} now={now} toast={toast} openDemo={openDemo} />

      <h2 className="label">About</h2>
      <div className="card rows">
        <button className="link" onClick={openHelp}><span><b>How it works</b><small>Goal, streak, freezes and XP</small></span><Chevron /></button>
        <button className="link" onClick={openWhy}><span><b>Why guess first</b><small>What the research says</small></span><Chevron /></button>
      </div>

      <h2 className="label">Prototype data</h2>
      <div className="card rows">
        <button className="link" onClick={() => onReset("sample")}><span><b>Load sample history</b><small>12 days of guesses with one freeze</small></span></button>
        <button className="link" onClick={() => onReset("empty")}><span><b>Start from zero</b><small>Clears guesses, skips and chats</small></span></button>
      </div>
    </>
  );
}

const EARN: Array<[string, string]> = [
  ["Guess before the answer", `+${TF.xp.TRY}`],
  ["Closeness", `up to +${TF.xp.CLOSENESS_MAX}`],
  ["Right when Pretty sure or Certain", "x1.5 to x2"],
  ["Certain and wrong", `−${TF.xp.MISS.CERTAIN_STAKE}`],
  ["Hint", `−${TF.xp.HINT_COST}`],
  ["Say it in your own words", `+${TF.xp.RESTATE_BONUS}`],
  ["Today's goal", `+${TF.xp.DAILY_GOAL_BONUS}`],
];

function Help() {
  return (
    <>
      <h2>How it works</h2>
      <div className="help">
        <section>
          <h3>Guess first, then see the answer</h3>
          <p>When you ask the Assistant something you can probably answer, Think First asks for your guess. The answer is already on its way and shows as soon as you guess or skip.</p>
        </section>
        <section>
          <h3>Streak and freezes</h3>
          <p>One try a day keeps your streak, and so does a day without the Assistant. Every 7 streak days earn a freeze, two at most. A freeze covers a day you miss.</p>
        </section>
        <section>
          <h3>XP</h3>
          <div className="earn">
            {EARN.map(([what, gain]) => <div key={what}><span>{what}</span><b>{gain}</b></div>)}
          </div>
          <p>Skips cost 2, then 4, then 6 inside three hours, and today never goes below zero. Boosts unlock when your confidence matches your results. After {TF.xp.DAILY_SOFT_CAP_TRIES} guesses in a day each next one is worth half.</p>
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
  const { tf, now, tab, setTab } = props;
  const [info, setInfo] = useState<"help" | "why" | null>(null);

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
        {tab === "friends" && <Friends tf={tf} now={now} toast={props.toast} weekXp={weekXp(tf, localDate(now))} Ticks={Ticks} />}
        {tab === "you" && <You tf={tf} now={now} onReset={props.onReset} toast={props.toast} openDemo={props.openDemo} openHelp={() => setInfo("help")} openWhy={() => setInfo("why")} />}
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
        <button className="fab" aria-label="Ask the Assistant" onClick={() => props.onAsk()}><Plus /></button>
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
    </section>
  );
}
