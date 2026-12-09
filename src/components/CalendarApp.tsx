"use client";

import { Back } from "@/components/icons";
import { clockTime, localDate } from "@/lib/thinkfirst/time";
import type { TFState } from "@/lib/thinkfirst/types";

/** The phone's Calendar app: a plain list of events (AUDIT.md, Needs design 8). */
export default function CalendarApp({ tf, now, onBack }: { tf: TFState; now: number; onBack: () => void }) {
  const events = [...tf.calendar].sort((a, b) => a.at - b.at);
  const upcoming = events.filter((e) => e.at >= now);
  const past = events.filter((e) => e.at < now);
  const day = (at: number) => {
    const d = new Date(at);
    if (localDate(at) === localDate(now)) return "Today";
    return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  };
  const rows = (list: typeof events) => (
    <div className="card rows">
      {list.map((e) => (
        <div key={e.id} className="rule">
          <span><b>{e.title}</b><small>{day(e.at)}</small></span>
          <em className="plain">{clockTime(e.at)}</em>
        </div>
      ))}
    </div>
  );
  return (
    <section className="screen tf">
      <header className="tf-top">
        <button className="back" onClick={onBack}><span className="round"><Back size={16} /></span>Home</button>
      </header>
      <div className="scroll">
        <h1 className="page">Calendar</h1>
        {upcoming.length === 0 && past.length === 0 && <p className="lead">No events.</p>}
        {upcoming.length > 0 && <><h2 className="label">Upcoming</h2>{rows(upcoming)}</>}
        {past.length > 0 && <><h2 className="label">Earlier</h2>{rows(past)}</>}
      </div>
    </section>
  );
}
