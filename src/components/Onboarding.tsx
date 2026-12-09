"use client";

import { useState } from "react";
import * as A from "@/lib/thinkfirst/actions";
import { TF } from "@/lib/thinkfirst/config";
import { dispatch } from "@/lib/thinkfirst/store";

/** Section 19 disclosure, word for word apart from the app's punctuation rules. */
export const DISCLOSURE =
  "When you ask the Assistant a new question, Think First checks whether it's one you can probably answer. If so, it asks for your guess first. Your question and guess are sent to an AI model to check them and are stored only on this device. Friends see your streak, XP and level, never your questions.";

/**
 * Onboarding (Section 14.5) in the existing modal: what it does, the daily goal, how it works and privacy with
 * an explicit "I'm in" and a 13+ check, then the first sample question in the Assistant.
 */
export default function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<number>(TF.goal.DEFAULT);
  const [age13, setAge13] = useState(false);
  const [needAge, setNeedAge] = useState(false);

  function commit() {
    if (!age13) return setNeedAge(true);
    dispatch((s, n) => A.finishOnboarding(s, n, goal, age13));
    onDone();
  }

  return (
    <div className="modal-wrap">
      <div className="dim" />
      <div className="modal" role="dialog" aria-label="Welcome to Think First">
        <div className="modal-head">
          <b className="m-title">Think First</b>
          <span className="pos">{step + 1} of 3</span>
        </div>

        {step === 0 && (
          <>
            <h2>Guess first, then see the answer</h2>
            <p>When a question is one you can probably answer, Think First asks for your guess before the AI answer shows. Trying first makes the answer stick, even when the guess is off.</p>
            <button className="btn primary" onClick={() => setStep(1)}>Next</button>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Pick a daily goal</h2>
            <p>Tries a day. One try is enough to keep your streak, the goal is for extra XP.</p>
            <div className="pair" role="radiogroup" aria-label="Daily goal">
              {TF.goal.OPTIONS.map((g) => (
                <button key={g} role="radio" aria-checked={goal === g} className={`btn ${goal === g ? "primary" : "outline"}`} onClick={() => setGoal(g)}>
                  {g}
                </button>
              ))}
            </div>
            <div style={{ height: 14 }} />
            <button className="btn primary" onClick={() => setStep(2)}>Commit to my goal</button>
          </>
        )}

        {step === 2 && (
          <>
            <h2>How Think First works</h2>
            <p>{DISCLOSURE}</p>
            <button className="link" role="checkbox" aria-checked={age13} onClick={() => { setAge13(!age13); setNeedAge(false); }}>
              <span><b>I&apos;m 13 or older</b><small>Think First is for 13 and up</small></span>
              <span className="muted-n">{age13 ? "Yes" : "No"}</span>
            </button>
            {needAge && <p className="hint">Think First is for people 13 and older.</p>}
            <button className="btn primary" onClick={commit}>I&apos;m in</button>
          </>
        )}
      </div>
    </div>
  );
}
