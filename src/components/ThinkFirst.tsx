"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Phone } from "@/components/Phone";
import HomeScreen from "@/components/HomeScreen";
import Confetti from "@/components/Confetti";
import Assistant from "@/components/Assistant";
import CalendarApp from "@/components/CalendarApp";
import DemoPanel from "@/components/DemoPanel";
import Onboarding from "@/components/Onboarding";
import Recap from "@/components/Recap";
import WarmUp from "@/components/WarmUp";
import ThinkFirstApp, { SAMPLE_QUESTION, type Tab } from "@/components/ThinkFirstApp";
import * as A from "@/lib/thinkfirst/actions";
import { levelInfo } from "@/lib/thinkfirst/levels";
import { seedHistory } from "@/lib/thinkfirst/demo/seed";
import { CHAT_KEY, dispatch, onNotes, replaceState, useTF } from "@/lib/thinkfirst/store";
import { widgetLine } from "@/lib/thinkfirst/streak";
import { clock, clockTime, localDate, minutesOfDay } from "@/lib/thinkfirst/time";
import type { TFState } from "@/lib/thinkfirst/types";

/** The app's clock (time travel included), ticking every second while the page is open. */
function useClock(): number {
  return useSyncExternalStore(
    (fn) => {
      const id = window.setInterval(fn, 1000);
      const off = clock.subscribe(fn);
      return () => {
        window.clearInterval(id);
        off();
      };
    },
    () => Math.floor(clock.now() / 1000) * 1000,
    () => 0,
  );
}

export default function ThinkFirst() {
  const tf = useTF();
  if (!tf) {
    return (
      <Phone light>
        <HomeScreen openAssistant={() => {}} openThinkFirst={() => {}} widget={{ streak: 0, today: 0, goal: 3, passes: 0, xp: 0, level: 1 }} />
      </Phone>
    );
  }
  return <Loaded tf={tf} />;
}

function Loaded({ tf }: { tf: TFState }) {
  const now = useClock();
  const [screen, setScreen] = useState<"home" | "assistant" | "thinkfirst" | "calendar">("home");
  const [opening, setOpening] = useState(false);
  // Think First opened from the Assistant goes back to the Assistant. Back never leaves an app: only the home indicator does.
  const [cameFromChat, setCameFromChat] = useState(false);
  const [tfTab, setTfTab] = useState<Tab>("today");
  const [closing, setClosing] = useState(false);
  const [demoLabel, setDemoLabel] = useState(false);
  const [party, setParty] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  // A question to send as soon as the Assistant opens (the day-1 sample question).
  const [startWith, setStartWith] = useState<{ text: string; key: number } | null>(null);
  const [warmup, setWarmup] = useState(false);
  // The recap week closed this session, so it doesn't reopen before it is marked seen.
  const [recapClosed, setRecapClosed] = useState<string | null>(null);
  // A recap opened from the demo panel, whatever the day.
  const [recapForced, setRecapForced] = useState<string | null>(null);
  // The demo panel: ?demo=1, a triple tap on the status-bar clock, or Settings.
  const [demoPanel, setDemoPanel] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1");

  function toast(text: string) {
    setNote(text);
    window.setTimeout(() => setNote((n) => (n === text ? null : n)), 2600);
  }

  // Store notes (level ups, streak milestones, quest done) become toasts; some also get confetti.
  useEffect(
    () =>
      onNotes((notes) => {
        const last = notes.at(-1);
        if (last) toast(last.text);
        if (notes.some((n) => n.celebrate)) setParty((p) => p + 1);
      }),
    [],
  );

  // Close out past days, end expired pauses and roll the weekly quest: on open and every minute.
  const minute = Math.floor(now / 60_000);
  useEffect(() => {
    if (!now) return;
    dispatch((s, n) => A.sync(s, n));
    // The daily reminder (Section 11): once, at the chosen time, only if the Assistant was opened without a try.
    // Simulated friends may nudge after 18:00 without credit (Section 15).
    dispatch((s, n) => A.maybeReceiveNudge(s, n));
    // The sample Calendar event, and the Warm-up reminder an hour before an interview or quiz.
    dispatch((s, n) => A.seedCalendar(s, n));
    dispatch((s, n) => {
      const e = A.warmupReminder(s, n);
      if (!e) return s;
      return { state: A.markWarmupReminder(s, e.id), notes: [{ text: `${e.title} within the hour. A 5-minute warm-up in Think First?` }] };
    });
    // Its text goes out as a store note, which the note listener above turns into a toast.
    dispatch((s, n) => {
      if (!A.reminderDue(s, n)) return s;
      const text = s.streak.current > 0 ? `Got a minute? One quick guess keeps your ${s.streak.current}-day streak.` : "Got a minute? One quick guess starts your streak.";
      return { state: A.reminderShown(s, n), notes: [{ text }] };
    });
  }, [minute]); // eslint-disable-line react-hooks/exhaustive-deps

  function open(next: "assistant" | "thinkfirst" | "calendar", fromChat = false) {
    setCameFromChat(fromChat);
    setScreen(next);
    setOpening(true);
    if (next === "assistant") dispatch((s, n) => A.assistantOpened(s, n));
    window.setTimeout(() => setOpening(false), 360);
  }
  function goHome() {
    if (screen === "home") return;
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      setScreen("home");
    }, 220);
  }

  const recapWeek = A.recapDue(tf, now);
  const appClass = `app-screen ${opening ? "opening" : ""} ${closing ? "closing" : ""}`;
  const todayRec = A.dayOf(tf, localDate(now));
  const lvl = levelInfo(tf.xp.total, tf.xp.levelMax);
  const line = widgetLine({ streak: tf.streak, today: todayRec, minutesNow: minutesOfDay(now), pausedUntil: A.isPaused(tf, now) && tf.pause ? clockTime(tf.pause.until) : null });

  return (
    <Phone light={screen === "home"} onHome={goHome} onClockTripleTap={() => setDemoPanel(true)}>
      {screen === "home" && (
        <HomeScreen
          openAssistant={() => open("assistant")}
          openThinkFirst={() => open("thinkfirst")}
          openCalendar={() => open("calendar")}
          widget={{ streak: tf.streak.current, today: todayRec.tries, goal: tf.settings.dailyGoal, passes: tf.streak.freezes, xp: tf.xp.total, level: lvl.n, line: line.big }}
        />
      )}

      {screen === "thinkfirst" && (
        <div className={appClass}>
          <ThinkFirstApp
            tf={tf}
            now={now}
            tab={tfTab}
            setTab={setTfTab}
            toast={toast}
            onAsk={(question) => {
              if (question) setStartWith({ text: question, key: Date.now() });
              open("assistant");
            }}
            onBack={cameFromChat ? () => open("assistant") : undefined}
            onWarmup={() => setWarmup(true)}
            openDemo={() => setDemoPanel(true)}
            onReset={(kind) => {
              const n = clock.now();
              if (kind === "sample") replaceState(seedHistory(n));
              else {
                replaceState(A.emptyState(n));
                try {
                  window.localStorage.removeItem(CHAT_KEY);
                } catch {
                  // Nothing saved to clear.
                }
              }
              toast(kind === "sample" ? "Sample history loaded" : "Started from zero");
            }}
          />
        </div>
      )}

      {screen === "assistant" && (
        <div className={appClass}>
          <Assistant tf={tf} now={now} toast={toast} openThinkFirst={() => open("thinkfirst", true)} demoLabel={demoLabel} setDemoLabel={setDemoLabel} startWith={startWith} onStarted={() => setStartWith(null)} />
        </div>
      )}

      {screen === "calendar" && (
        <div className={appClass}>
          <CalendarApp tf={tf} now={now} onBack={goHome} />
        </div>
      )}

      {screen === "thinkfirst" && warmup && <WarmUp tf={tf} onClose={() => setWarmup(false)} />}
      {screen === "thinkfirst" && !warmup && tf.onboarding.done && !recapForced && recapWeek && recapWeek !== recapClosed && (
        <Recap tf={tf} ws={recapWeek} onClose={() => setRecapClosed(recapWeek)} />
      )}
      {recapForced && <Recap tf={tf} ws={recapForced} onClose={() => { setRecapClosed(recapForced); setRecapForced(null); }} />}
      {demoPanel && <DemoPanel tf={tf} now={now} toast={toast} onClose={() => setDemoPanel(false)} onRecap={setRecapForced} />}
      {(screen === "thinkfirst" || screen === "assistant") && !tf.onboarding.done && (
        <Onboarding
          onDone={() => {
            // The first sample question, in the Assistant.
            setStartWith({ text: SAMPLE_QUESTION, key: Date.now() });
            if (screen !== "assistant") open("assistant");
          }}
        />
      )}

      {note && <div className="toast" role="status">{note}</div>}
      {party > 0 && <div className="party" key={party}><Confetti /></div>}
    </Phone>
  );
}
