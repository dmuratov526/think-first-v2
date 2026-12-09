"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Phone } from "@/components/Phone";
import HomeScreen from "@/components/HomeScreen";
import Confetti from "@/components/Confetti";
import Assistant from "@/components/Assistant";
import ThinkFirstApp, { type Tab } from "@/components/ThinkFirstApp";
import * as A from "@/lib/thinkfirst/actions";
import { levelInfo } from "@/lib/thinkfirst/levels";
import { dispatch, onNotes, useTF } from "@/lib/thinkfirst/store";
import { widgetLine } from "@/lib/thinkfirst/streak";
import { clock, clockTime, localDate, minutesOfDay } from "@/lib/thinkfirst/time";
import type { TFState } from "@/lib/thinkfirst/types";
import { EMPTY, load, sampleData, save, type Saved } from "@/lib/store";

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
  const [screen, setScreen] = useState<"home" | "assistant" | "thinkfirst">("home");
  const [opening, setOpening] = useState(false);
  // Think First opened from the Assistant goes back to the Assistant. Back never leaves an app: only the home indicator does.
  const [cameFromChat, setCameFromChat] = useState(false);
  const [tfTab, setTfTab] = useState<Tab>("today");
  const [closing, setClosing] = useState(false);
  const [demoLabel, setDemoLabel] = useState(false);
  const [party, setParty] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  // The Think First tabs still read the first version's data until they move to the new engine.
  const [saved, setSaved] = useState<Saved>(load);

  useEffect(() => {
    save(saved);
  }, [saved]);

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
    if (now) dispatch((s, n) => A.sync(s, n));
  }, [minute]); // eslint-disable-line react-hooks/exhaustive-deps

  function open(next: "assistant" | "thinkfirst", fromChat = false) {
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

  const appClass = `app-screen ${opening ? "opening" : ""} ${closing ? "closing" : ""}`;
  const todayRec = A.dayOf(tf, localDate(now));
  const lvl = levelInfo(tf.xp.total, tf.xp.levelMax);
  const line = widgetLine({ streak: tf.streak, today: todayRec, minutesNow: minutesOfDay(now), pausedUntil: A.isPaused(tf, now) && tf.pause ? clockTime(tf.pause.until) : null });

  return (
    <Phone light={screen === "home"} onHome={goHome}>
      {screen === "home" && (
        <HomeScreen
          openAssistant={() => open("assistant")}
          openThinkFirst={() => open("thinkfirst")}
          widget={{ streak: tf.streak.current, today: todayRec.tries, goal: tf.settings.dailyGoal, passes: tf.streak.freezes, xp: tf.xp.total, level: lvl.n, line: line.big }}
        />
      )}

      {screen === "thinkfirst" && (
        <div className={appClass}>
          <ThinkFirstApp
            saved={saved}
            update={setSaved}
            onDemo={() => setDemoLabel(true)}
            onGoal={() => setParty((p) => p + 1)}
            tab={tfTab}
            setTab={setTfTab}
            onAsk={() => open("assistant")}
            onBack={cameFromChat ? () => open("assistant") : undefined}
            onSecondChances={() => {}}
            onReset={(kind) => setSaved(kind === "sample" ? sampleData() : EMPTY)}
          />
        </div>
      )}

      {screen === "assistant" && (
        <div className={appClass}>
          <Assistant tf={tf} now={now} toast={toast} openThinkFirst={() => open("thinkfirst", true)} demoLabel={demoLabel} setDemoLabel={setDemoLabel} />
        </div>
      )}

      {note && screen !== "thinkfirst" && <div className="toast" role="status">{note}</div>}
      {party > 0 && <div className="party" key={party}><Confetti /></div>}
    </Phone>
  );
}
