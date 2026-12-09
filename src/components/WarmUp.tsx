"use client";

import { useMemo, useRef, useState } from "react";
import { Chevron } from "@/components/icons";
import ConfidenceControl from "@/components/ConfidenceControl";
import * as A from "@/lib/thinkfirst/actions";
import * as api from "@/lib/thinkfirst/client";
import { CATEGORY_LABEL, TF } from "@/lib/thinkfirst/config";
import { isNonAttempt, looksPasted } from "@/lib/thinkfirst/guess";
import { dispatch, getState } from "@/lib/thinkfirst/store";
import { clock, uid } from "@/lib/thinkfirst/time";
import type { Confidence, GradeResult, TFState } from "@/lib/thinkfirst/types";
import { MIXED, pickSet, warmupPool, warmupTopics, type WarmupItem } from "@/lib/thinkfirst/warmup";

/**
 * Warm-up (Section 14.3) in the modal the Second chances flow used: pick a topic, five questions with the same
 * guess-then-reveal steps, no skip costs, a hint after the first miss, then +20 and a streak repair when open.
 */

type Phase =
  | { kind: "topics" }
  | { kind: "question"; i: number; guess: string; confidence: Confidence; hint: string | null; missed: boolean; invalid: boolean; pasted: boolean; firstKeyAt: number | null }
  | { kind: "checking"; i: number; guess: string }
  | { kind: "result"; i: number; guess: string; answer: string; grade: GradeResult | null; xp: number; shown: boolean }
  | { kind: "done"; right: number; answered: number; xp: number; repaired: boolean };

const VERDICT_LINE: Record<string, string> = {
  right: "Right! You knew it.",
  close: "So close!",
  not_quite: "Not quite. Now it'll stick.",
};

const SOURCE_LINE: Record<WarmupItem["source"], string> = {
  catchup: "A question you asked before",
  recent: "From your recent guesses",
  fixture: "Sample question",
};

const topicLabel = (c: string) => (c === MIXED ? "Mixed" : CATEGORY_LABEL[c] ?? c);

export default function WarmUp({ tf, onClose }: { tf: TFState; onClose: () => void }) {
  const pool = useMemo(() => warmupPool(tf, clock.now()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const topics = useMemo(() => warmupTopics(pool), [pool]);
  const [set, setSet] = useState<WarmupItem[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "topics" });
  const setId = useRef(uid());
  const answers = useRef(new Map<string, Promise<string>>());
  const tally = useRef({ right: 0, answered: 0, xp: 0 });
  const demo = tf.settings.forceDemo;
  const n = TF.warmup.QUESTIONS;

  /** The reference answer: known for most items; a catch-up card without one asks the Assistant once. */
  function answerFor(item: WarmupItem): Promise<string> {
    if (item.answer) return Promise.resolve(item.answer);
    let p = answers.current.get(item.id);
    if (!p) {
      p = api.answer(item.question, [], demo).then((r) => r.answer, () => "");
      answers.current.set(item.id, p);
    }
    return p;
  }

  function start(category: string) {
    const picked = pickSet(pool, category, n);
    setSet(picked);
    picked.forEach((item) => void answerFor(item));
    ask(0);
  }

  function ask(i: number) {
    setPhase({ kind: "question", i, guess: "", confidence: "not_sure", hint: null, missed: false, invalid: false, pasted: false, firstKeyAt: null });
  }

  async function check() {
    if (phase.kind !== "question") return;
    const item = set[phase.i];
    const text = phase.guess.trim();
    if (!text || isNonAttempt(text, item.question)) return setPhase({ ...phase, invalid: true });
    const q = phase;
    setPhase({ kind: "checking", i: q.i, guess: text });
    const reference = await answerFor(item);
    const grade = reference ? await api.grade(item.question, text, reference, item.answerType, demo) : null;
    // First miss: a hint and one more go, nothing recorded yet.
    if (grade?.verdict === "not_quite" && !q.missed) {
      const h = item.hint ?? (reference ? await api.hint(item.question, reference, demo) : null);
      return setPhase({ ...q, guess: "", missed: true, hint: h ?? "Think about the key word in the question.", invalid: false });
    }
    const now = clock.now();
    const pasted = looksPasted({ pasteEvent: q.pasted, length: text.length, typingMs: q.firstKeyAt === null ? null : now - q.firstKeyAt });
    let earned = 0;
    dispatch((s, at) => {
      const r = A.recordGuess(s, at, {
        id: `${setId.current}:${q.i}`, threadId: `warmup:${setId.current}`, messageId: `${setId.current}:${q.i}`,
        question: item.question, guess: text, confidence: s.settings.confidenceControl ? q.confidence : "not_sure",
        usedHint: q.missed, pasted, grade, category: item.category, answerType: item.answerType, kind: "warmup", answer: reference || undefined,
      });
      earned = r.attempt?.awarded ?? 0;
      return r;
    });
    tally.current.answered += 1;
    tally.current.xp += earned;
    if (grade?.verdict === "right") tally.current.right += 1;
    setPhase({ kind: "result", i: q.i, guess: text, answer: reference || "Couldn't reach the AI, your XP is safe.", grade, xp: earned, shown: false });
  }

  async function showAnswer() {
    if (phase.kind !== "question") return;
    const item = set[phase.i];
    const i = phase.i;
    setPhase({ kind: "checking", i, guess: "" });
    const reference = await answerFor(item);
    setPhase({ kind: "result", i, guess: "", answer: reference || "Couldn't reach the AI.", grade: null, xp: 0, shown: true });
  }

  function next() {
    if (phase.kind !== "result") return;
    if (phase.i + 1 < set.length) return ask(phase.i + 1);
    const { right, answered } = tally.current;
    const before = getState().xp.total;
    let repaired = false;
    dispatch((s, at) => {
      const r = A.warmupCompleted(s, at, setId.current, answered);
      repaired = r.repaired;
      return r;
    });
    dispatch((s, at) => A.markCatchUpsUsed(s, set.filter((x) => x.source === "catchup").map((x) => x.id), at));
    const bonus = getState().xp.total - before;
    setPhase({ kind: "done", right, answered, xp: tally.current.xp + bonus, repaired });
  }

  const busy = phase.kind === "checking";
  const item = phase.kind === "question" || phase.kind === "checking" || phase.kind === "result" ? set[phase.i] : null;

  return (
    <div className="modal-wrap">
      <div className="dim" onClick={() => !busy && onClose()} />
      <div className="modal" role="dialog" aria-label="Warm-up">
        <div className="modal-head">
          <b className="m-title">Warm-up</b>
          <span className="pos">{item && phase.kind !== "done" ? `${(phase as { i: number }).i + 1} of ${set.length}` : `${n} questions`}</span>
        </div>

        {phase.kind === "topics" && (
          <>
            <h2>Pick a topic</h2>
            <p>Five questions from things you asked before. No skip costs. Finish for +{TF.xp.WARMUP_FINISH_BONUS} XP.</p>
            {A.repairOpen(tf, clock.now()) && <p className="when">Finishing all five repairs your {tf.streak.brokenStreak}-day streak.</p>}
            <div>
              {topics.slice(0, 6).map((t) => (
                <button key={t.category} className="link" onClick={() => start(t.category)}>
                  <span><b>{topicLabel(t.category)}</b><small>{t.count} {t.count === 1 ? "question" : "questions"}</small></span>
                  <Chevron />
                </button>
              ))}
            </div>
            <button className="btn text" onClick={onClose}>Close</button>
          </>
        )}

        {item && phase.kind === "question" && (
          <>
            <p className="when">{SOURCE_LINE[item.source]}</p>
            <h2 className="q">{item.question}</h2>
            {phase.hint && <div className="reveal"><small>Not quite. A hint, one more go</small>{phase.hint}</div>}
            <textarea
              className={`field ${phase.invalid ? "bad" : ""}`}
              value={phase.guess}
              ref={(el) => el?.focus({ preventScroll: true })}
              placeholder="Type your guess"
              aria-label="Your guess"
              onPaste={() => setPhase({ ...phase, pasted: true })}
              onChange={(e) => setPhase({ ...phase, guess: e.target.value, invalid: false, firstKeyAt: phase.firstKeyAt ?? clock.now() })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void check();
                }
              }}
            />
            {phase.invalid && <p className="hint">A rough guess is enough.</p>}
            {tf.settings.confidenceControl && item.answerType !== "subjective" && (
              <ConfidenceControl value={phase.confidence} onChange={(c) => setPhase({ ...phase, confidence: c })} />
            )}
            <button className="btn primary" onClick={() => void check()}>Check my guess</button>
            <button className="btn text" onClick={() => void showAnswer()}>Show me the answer</button>
          </>
        )}

        {item && phase.kind === "checking" && (
          <>
            <h2 className="q">{item.question}</h2>
            {phase.guess && <div className="reveal mine"><small>Your guess</small>{phase.guess}</div>}
            <div className="reveal"><small>AI answer</small><span className="typing"><i /><i /><i /></span></div>
          </>
        )}

        {item && phase.kind === "result" && (
          <>
            <h2 className="q">{item.question}</h2>
            {phase.guess && <div className="reveal mine"><small>Your guess</small>{phase.guess}</div>}
            <div className="reveal"><small>AI answer</small>{phase.answer}</div>
            <p className={`verdict ${phase.grade?.verdict === "right" ? "" : "off"}`} aria-live="polite">
              {phase.shown ? "No guess this time, no XP." : phase.grade ? `${VERDICT_LINE[phase.grade.verdict] ?? "Your call."} +${phase.xp} XP` : `Guess saved. +${phase.xp} XP`}
            </p>
            <button className="btn primary" onClick={next}>{phase.i + 1 < set.length ? "Next one" : "Finish"}</button>
          </>
        )}

        {phase.kind === "done" && (
          <>
            <h2>{phase.right} of {set.length} right</h2>
            <p>
              {phase.answered} {phase.answered === 1 ? "guess" : "guesses"}, +{phase.xp} XP with the +{TF.xp.WARMUP_FINISH_BONUS} finish bonus.
              {phase.repaired ? " Your streak is repaired." : ""}
            </p>
            <button className="btn primary" onClick={onClose}>Done</button>
          </>
        )}
      </div>
    </div>
  );
}
