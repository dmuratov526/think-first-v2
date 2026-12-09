"use client";

import { useId, useRef } from "react";
import { CONFIDENCES, CONFIDENCE_LABEL, type Confidence } from "@/lib/thinkfirst/types";

/**
 * The confidence slider, now with three stops. It keeps the existing slider look: pointer users drag the range
 * input, keyboard and screen-reader users move through the three tick bars, which form a radiogroup.
 */
export default function ConfidenceControl({ value, onChange, hint }: { value: Confidence; onChange: (c: Confidence) => void; hint?: string }) {
  const id = useId();
  const idx = CONFIDENCES.indexOf(value);
  const refs = useRef<Array<HTMLElement | null>>([]);
  const move = (to: number) => {
    const next = CONFIDENCES[Math.max(0, Math.min(CONFIDENCES.length - 1, to))];
    onChange(next);
    refs.current[CONFIDENCES.indexOf(next)]?.focus();
  };
  return (
    <div className="sure">
      <div className="slider-head">
        <span id={id}>How sure are you?</span>
        <span className="slider-val">{CONFIDENCE_LABEL[value]}</span>
      </div>
      <div className="slider-wrap">
        <span className="slider-ticks" role="radiogroup" aria-labelledby={id} style={{ gridTemplateColumns: `repeat(${CONFIDENCES.length}, 1fr)` }}>
          {CONFIDENCES.map((c, i) => (
            <i
              key={c}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="radio"
              aria-checked={c === value}
              aria-label={CONFIDENCE_LABEL[c]}
              tabIndex={c === value ? 0 : -1}
              className={i <= idx ? "on" : ""}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i + 1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i - 1);
                } else if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  onChange(c);
                }
              }}
            />
          ))}
        </span>
        <input
          className="slider"
          type="range"
          min={0}
          max={CONFIDENCES.length - 1}
          step={1}
          value={idx}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => onChange(CONFIDENCES[Number(e.target.value)])}
        />
      </div>
      <div className="slider-ends">
        {CONFIDENCES.map((c) => (
          <span key={c}>{CONFIDENCE_LABEL[c]}</span>
        ))}
      </div>
      {hint && <p className="fine">{hint}</p>}
    </div>
  );
}

/** One line under the control saying what the choice is worth (Section 8.1). */
export function confidenceHint(c: Confidence, h: { n: number; hits: number }): string {
  if (c === "not_sure") return "No boost, no risk.";
  if (c === "pretty_sure") {
    if (h.n >= 5 && h.hits / h.n < 0.6) return "x1.5 once your Pretty sure calls land 60%. Half accuracy if you miss.";
    return "x1.5 on accuracy points if you're right. Half accuracy if you miss.";
  }
  if (h.n < 5) return "x1.5 while you call your first 5 Certain guesses. A miss costs 10.";
  if (h.hits / h.n >= 0.8) return "x2 on accuracy points if you're right. A miss costs 10.";
  return "x2 once your Certain calls land 80%, x1.25 until then. A miss costs 10.";
}
