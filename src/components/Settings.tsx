"use client";

import { useState, type ReactNode } from "react";
import * as A from "@/lib/thinkfirst/actions";
import { CATEGORY_LABEL, TF } from "@/lib/thinkfirst/config";
import { deleteEverything, dispatch, exportData } from "@/lib/thinkfirst/store";
import { clockTime } from "@/lib/thinkfirst/time";
import type { Settings as S, TFState } from "@/lib/thinkfirst/types";

/**
 * Settings (Section 14.6) as `.link` rows in the existing rows card. There is no switch component in the app, so
 * on/off rows show On/Off and carry role="switch" (AUDIT.md, Needs design 1).
 */
export default function Settings({ tf, now, toast, openDemo }: { tf: TFState; now: number; toast: (t: string) => void; openDemo?: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const s = tf.settings;
  const set = (change: Partial<S>) => dispatch((st, n) => A.updateSettings(st, n, change));
  const paused = A.isPaused(tf, now) && tf.pause;

  const toggle = (label: string, sub: string, key: keyof S, invert = false): ReactNode => {
    const on = invert ? !s[key] : !!s[key];
    return (
      <button key={key} className="link" role="switch" aria-checked={on} onClick={() => set({ [key]: invert ? on : !on } as Partial<S>)}>
        <span><b>{label}</b><small>{sub}</small></span>
        <span className="muted-n">{on ? "On" : "Off"}</span>
      </button>
    );
  };

  function download() {
    const blob = new Blob([exportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "think-first-data.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Your data is downloading");
  }

  const nextGoal = TF.goal.OPTIONS[(TF.goal.OPTIONS.indexOf(s.dailyGoal as 1 | 3 | 5) + 1) % TF.goal.OPTIONS.length];

  return (
    <>
      <h2 className="label">Settings</h2>
      <div className="card rows">
        {toggle("Guess cards", "Ask for my guess on fresh questions", "cardsEnabled")}
        <button className="link" onClick={() => set({ dailyGoal: nextGoal })} aria-label={`Daily goal, ${s.dailyGoal} tries. Change to ${nextGoal}`}>
          <span><b>Daily goal</b><small>Tap to switch between 1, 3 and 5</small></span>
          <span className="muted-n">{s.dailyGoal} {s.dailyGoal === 1 ? "try" : "tries"}</span>
        </button>
        {toggle("Reminder", "Once a day, only if I used the Assistant without a try", "remindersOn")}
        {s.remindersOn && (
          <label className="link">
            <span><b>Reminder time</b></span>
            <span className="inline" style={{ flex: "none" }}>
              <input type="time" value={s.reminderTime} onChange={(e) => e.target.value && set({ reminderTime: e.target.value })} aria-label="Reminder time" style={{ height: 40, padding: "0 12px" }} />
            </span>
          </label>
        )}
        <button className="link" role="switch" aria-checked={s.quietHours.on} onClick={() => set({ quietHours: { ...s.quietHours, on: !s.quietHours.on } })}>
          <span><b>Quiet hours</b><small>No guess cards in this window</small></span>
          <span className="muted-n">{s.quietHours.on ? "On" : "Off"}</span>
        </button>
        {s.quietHours.on && (
          <div className="link">
            <span><b>From and to</b></span>
            <span className="inline" style={{ flex: "none" }}>
              <input type="time" value={s.quietHours.from} onChange={(e) => e.target.value && set({ quietHours: { ...s.quietHours, from: e.target.value } })} aria-label="Quiet from" style={{ height: 40, padding: "0 12px" }} />
              <input type="time" value={s.quietHours.to} onChange={(e) => e.target.value && set({ quietHours: { ...s.quietHours, to: e.target.value } })} aria-label="Quiet until" style={{ height: 40, padding: "0 12px" }} />
            </span>
          </div>
        )}
        <button
          className="link"
          onClick={() => {
            if (paused) {
              dispatch((st) => A.resume(st));
              toast("Think First is back on");
            } else {
              const notes = dispatch((st, n) => A.startRush(st, n, "1h"));
              if (!notes.length) toast("Rush mode on for 1 hour");
            }
          }}
        >
          <span><b>Rush mode</b><small>{paused ? "Tap to resume" : `Quiet for an hour, ${A.rushCostNow(tf, now) ? `−${A.rushCostNow(tf, now)} XP` : "free once a day"}`}</small></span>
          <span className="muted-n">{paused ? `Until ${clockTime(paused.until)}` : "Off"}</span>
        </button>
        {toggle("Confidence control", "How sure are you, on each guess", "confidenceControl")}
        {toggle("No timers", "Never show a countdown", "noTimers")}
        {s.mutedCategories.length === 0 ? (
          <div className="link"><span><b>Muted topics</b><small>None. Mute one from a reveal.</small></span></div>
        ) : (
          s.mutedCategories.map((c) => (
            <button key={c} className="link" onClick={() => set({ mutedCategories: s.mutedCategories.filter((x) => x !== c) })}>
              <span><b>Muted: {CATEGORY_LABEL[c] ?? c}</b><small>Tap to ask about it again</small></span>
              <span className="muted-n">Unmute</span>
            </button>
          ))
        )}
        {toggle("Show me on boards", "Friends still see your streaks", "showOnBoards")}
        {toggle("Friend nudges", "Up to 3 a day, after 6 pm", "nudgesMuted", true)}
        {toggle("Guess card on every message", "The first version's behaviour", "legacyGuessOnEveryMessage")}
      </div>

      <h2 className="label">Your data</h2>
      <div className="card rows">
        <button className="link" onClick={download}><span><b>Export my data</b><small>Everything Think First keeps, as JSON</small></span></button>
        <button className="link" onClick={() => setConfirmDelete(true)}><span><b>Delete everything</b><small>Guesses, streaks, chats and settings on this device</small></span></button>
        {openDemo && <button className="link" onClick={openDemo}><span><b>Demo panel</b><small>Prototype only: time travel and seeds</small></span></button>}
      </div>

      {confirmDelete && (
        <div className="modal-wrap">
          <div className="dim" onClick={() => setConfirmDelete(false)} />
          <div className="modal" role="alertdialog" aria-label="Delete everything?">
            <h2>Delete everything?</h2>
            <p>Your guesses, streak, XP, chats and settings are removed from this device. This can&apos;t be undone.</p>
            <button
              className="btn primary"
              onClick={() => {
                deleteEverything();
                setConfirmDelete(false);
                toast("Everything deleted");
              }}
            >
              Delete everything
            </button>
            <button className="btn text" onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
