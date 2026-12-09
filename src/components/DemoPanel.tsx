"use client";

import type { ReactNode } from "react";
import * as A from "@/lib/thinkfirst/actions";
import { breakStreak, finishQuest, nudgeNow, reminderNow } from "@/lib/thinkfirst/demo/panel";
import { seedHistory, type GutScenario } from "@/lib/thinkfirst/demo/seed";
import { CHAT_KEY, dispatch, replaceState } from "@/lib/thinkfirst/store";
import { addDays, clock, DAY, HOUR, localDate, startOfDate, weekStart } from "@/lib/thinkfirst/time";
import type { TFState } from "@/lib/thinkfirst/types";

/**
 * The prototype's demo panel (Section 18) in the info sheet with settings-style rows (AUDIT.md, Needs design 11).
 * Opened with ?demo=1, a triple tap on the status-bar clock, or Settings.
 */
export default function DemoPanel({ tf, now, toast, onClose, onRecap }: { tf: TFState; now: number; toast: (t: string) => void; onClose: () => void; onRecap: (ws: string) => void }) {
  const travel = (ms: number, label: string) => {
    clock.setOffset(clock.offset() + ms);
    dispatch((s, n) => A.sync(s, n));
    toast(label);
  };
  const seed = (gut?: GutScenario) => {
    replaceState(seedHistory(clock.now(), { gut }));
    toast(gut ? `Gut Score: ${gut}` : "12-day history loaded");
  };
  const row = (title: string, sub: string, onClick: () => void, value?: string): ReactNode => (
    <button key={title} className="link" onClick={onClick}>
      <span><b>{title}</b><small>{sub}</small></span>
      {value && <span className="muted-n">{value}</span>}
    </button>
  );
  const when = new Date(now).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const local = new Date(now - new Date(now).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

  return (
    <>
      <div className="dim" onClick={onClose} />
      <div className="sheet info" role="dialog" aria-label="Demo panel">
        <div className="grab" />
        <h2>Demo panel</h2>
        <p className="lead">Prototype only. App time: {when}{clock.offset() ? " (travelled)" : ""}.</p>

        <h2 className="label">Time</h2>
        <div className="card rows">
          {row("+1 hour", "Move the app clock forward", () => travel(HOUR, "+1 hour"))}
          {row("+1 day", "Closes out today", () => travel(DAY, "+1 day"))}
          {row("+1 week", "Rolls the quest and the board", () => travel(7 * DAY, "+1 week"))}
          <label className="link">
            <span><b>Set time</b><small>Pick any date and time</small></span>
            <span className="inline" style={{ flex: "none" }}>
              <input
                type="datetime-local"
                value={local}
                aria-label="App time"
                style={{ height: 40, padding: "0 10px", fontSize: 14 }}
                onChange={(e) => {
                  const t = new Date(e.target.value).getTime();
                  if (Number.isNaN(t)) return;
                  clock.setOffset(clock.offset() + (t - clock.now()));
                  dispatch((s, n) => A.sync(s, n));
                }}
              />
            </span>
          </label>
          {clock.offset() !== 0 && row("Back to real time", "Undo time travel", () => { clock.setOffset(0); toast("Real time"); })}
        </div>

        <h2 className="label">History</h2>
        <div className="card rows">
          {row("Seed a 12-day history", "About 40 graded guesses and one freeze", () => seed())}
          {row("Gut Score: underconfident", "Right on most Not sure calls", () => seed("underconfident"))}
          {row("Gut Score: overconfident", "Certain calls that miss", () => seed("overconfident"))}
          {row("Gut Score: calibrated", "Certain and right, unlocks x2", () => seed("sharp"))}
        </div>

        <h2 className="label">Simulate</h2>
        <div className="card rows">
          {row("An AI-free day", "Skips a day without the Assistant, then closes it", () => {
            const next = startOfDate(addDays(localDate(clock.now()), 2)) + 9 * HOUR;
            travel(next - clock.now(), "A day without the Assistant went by");
          })}
          {row("Break the streak", "Yesterday missed, no freeze. Warm-up repairs it", () => dispatch((s, n) => breakStreak(s, n)))}
          {row("Reminder", "The daily reminder toast", () => dispatch((s, n) => reminderNow(s, n)))}
          {row("Friend nudge", "A friend nudges you", () => dispatch((s, n) => nudgeNow(s, n)))}
          {row("Complete the Friend Quest", "+50 XP and a freeze", () => dispatch((s, n) => finishQuest(s, n)))}
          {row("Weekly recap", "Last week's recap", () => { onClose(); onRecap(addDays(weekStart(localDate(clock.now())), -7)); })}
        </div>

        <h2 className="label">AI</h2>
        <div className="card rows">
          <button className="link" role="switch" aria-checked={tf.settings.forceDemo} onClick={() => dispatch((s, n) => A.updateSettings(s, n, { forceDemo: !s.settings.forceDemo }))}>
            <span><b>Demo answers</b><small>Built-in answers and grading, even with an API key</small></span>
            <span className="muted-n">{tf.settings.forceDemo ? "On" : "Off"}</span>
          </button>
          {row("Reset", "Empty state, real time, no chats", () => {
            clock.setOffset(0);
            replaceState(A.emptyState(clock.now()));
            try {
              window.localStorage.removeItem(CHAT_KEY);
            } catch {
              // Nothing saved.
            }
            toast("Reset");
            onClose();
          })}
        </div>
        <button className="btn primary" style={{ marginTop: 16 }} onClick={onClose}>Done</button>
      </div>
    </>
  );
}
