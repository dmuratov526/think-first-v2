"use client";

import { useState } from "react";
import * as A from "@/lib/thinkfirst/actions";
import { friendWeekXp } from "@/lib/thinkfirst/friends/sim";
import { gutScore, type GutTier } from "@/lib/thinkfirst/gut";
import { brainFirstRate, hitRate, knewIt, percent, triesIn } from "@/lib/thinkfirst/stats";
import { dispatch } from "@/lib/thinkfirst/store";
import { addDays } from "@/lib/thinkfirst/time";
import type { TFState } from "@/lib/thinkfirst/types";

const TIERS: GutTier[] = ["Learning", "Steady", "Sharp"];

/** The weekly recap (Section 16) as five steps in the existing modal. `ws` is the Monday of the week it covers. */
export default function Recap({ tf, ws, onClose }: { tf: TFState; ws: string; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [checked, setChecked] = useState<number | null>(null);
  const r = { from: ws, to: addDays(ws, 6) };
  const before = { from: addDays(ws, -7), to: addDays(ws, -1) };
  const tries = triesIn(tf.attempts, tf.sketches, r);
  const hits = hitRate(tf.attempts, r);
  const brainNow = brainFirstRate(tf.eligible, r).rate;
  const brainBefore = brainFirstRate(tf.eligible, before).rate;
  const knew = knewIt(tf.attempts, r).slice(0, 3);
  const gutThen = gutScore(tf.attempts.filter((a) => a.localDate < ws));
  const gutNow = gutScore(tf.attempts.filter((a) => a.localDate <= r.to));
  const questDone = tf.questsCompleted.includes(ws);
  const questFriend = tf.quest?.weekStart === ws ? tf.friends.find((f) => f.id === tf.quest?.friendId)?.name : null;
  const myXp = Object.values(tf.days).filter((d) => d.localDate >= r.from && d.localDate <= r.to).reduce((sum, d) => sum + d.earned - d.penalties, 0);
  const place = tf.friends.filter((f) => !f.blocked && f.visibility === "board" && friendWeekXp(f, r.to) > myXp).length + 1;

  function finish() {
    dispatch((s, n) => A.recapViewed(s, n, ws));
    onClose();
  }

  const steps = [
    <>
      <h2>Your week</h2>
      <p>
        You tried first {tries} {tries === 1 ? "time" : "times"} and were right {hits.right} {hits.right === 1 ? "time" : "times"}.
        {brainNow !== null && ` Brain first went from ${percent(brainBefore ?? 0)} to ${percent(brainNow)}.`}
      </p>
    </>,
    <>
      <h2>Things you already knew</h2>
      {knew.length === 0 ? (
        <p>None this week. Next week, guess before the answer shows and they land here.</p>
      ) : (
        knew.map((a) => <div key={a.id} className="reveal"><small>{a.question}</small>{a.guess}</div>)
      )}
    </>,
    <>
      <h2>Gut Score: {gutNow.tier}</h2>
      <p>{gutThen.tier === gutNow.tier ? "Same tier as the week before." : `${TIERS.indexOf(gutNow.tier) > TIERS.indexOf(gutThen.tier) ? "Up" : "Down"} from ${gutThen.tier}.`} {gutNow.insight}</p>
    </>,
    <>
      <h2>{questDone ? "Quest complete" : "Friend Quest"}</h2>
      <p>
        {questDone ? `You and ${questFriend ?? "your friend"} finished the quest. +50 XP and a freeze.` : questFriend ? `You and ${questFriend} didn't finish the quest this time.` : "No Friend Quest finished that week."}{" "}
        {tf.settings.showOnBoards ? `You placed ${place} of ${tf.friends.filter((f) => !f.blocked && f.visibility === "board").length + 1} on the board.` : "You are hidden from the board."}
      </p>
    </>,
    <>
      <h2>How sure do you feel answering without AI?</h2>
      <div className="pair" role="radiogroup" aria-label="1 is not sure, 5 is very sure">
        {[1, 2, 3, 4, 5].map((v) => (
          <button
            key={v}
            role="radio"
            aria-checked={checked === v}
            className={`btn ${checked === v ? "primary" : "outline"}`}
            onClick={() => {
              setChecked(v);
              dispatch((s, n) => A.checkin(s, n, v));
            }}
          >
            {v}
          </button>
        ))}
      </div>
      <p className="when" style={{ marginTop: 10 }}>1 is not sure, 5 is very sure. Only you see this.</p>
    </>,
  ];

  return (
    <div className="modal-wrap">
      <div className="dim" onClick={finish} />
      <div className="modal" role="dialog" aria-label="Weekly recap">
        <div className="modal-head">
          <b className="m-title">Weekly recap</b>
          <span className="pos">{step + 1} of {steps.length}</span>
        </div>
        {steps[step]}
        {step + 1 < steps.length ? (
          <button className="btn primary" onClick={() => setStep(step + 1)}>Next</button>
        ) : (
          <button className="btn primary" onClick={finish}>Done</button>
        )}
        <button className="btn text" onClick={finish}>Close</button>
      </div>
    </div>
  );
}
