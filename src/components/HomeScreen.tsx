"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Bulb, Chat } from "@/components/icons";

export type WidgetData = { streak: number; today: number; goal: number; passes: number; xp: number; level: number; line?: string };

type App = { name: string; tone: "light" | "dark" | "mid"; glyph: ReactNode; onOpen?: () => void };

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function Icon({ app }: { app: App }) {
  return (
    <button className="app" onClick={app.onOpen} disabled={!app.onOpen}>
      <span className={`tile ${app.tone}`}>{app.glyph}</span>
      <span className="name">{app.name}</span>
    </button>
  );
}

const svg = (children: ReactNode) => <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">{children}</svg>;

export default function HomeScreen({ openAssistant, openThinkFirst, openCalendar, widget }: { openAssistant: () => void; openThinkFirst: () => void; openCalendar?: () => void; widget: WidgetData }) {
  // The date is read on the client only, so the server render stays stable.
  const stamp = useSyncExternalStore(
    () => () => {},
    () => { const now = new Date(); return `${now.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase()} ${now.getDate()}`; },
    () => "MON 1",
  );
  const [weekday, dayOfMonth] = stamp.split(" ");

  // Decorative apps are drawn in the same black and white as the two working ones.
  const apps: App[] = [
    { name: "Messages", tone: "mid", glyph: svg(<path {...S} d="M27 15c0 5-5 9-11 9-1.4 0-2.7-.2-3.9-.6L6 25l1.6-4.2C6 19.2 5 17.2 5 15c0-5 5-9 11-9s11 4 11 9Z" />) },
    { name: "Calendar", tone: "light", glyph: svg(<><text x="16" y="12" fontSize="6.5" fill="#8a8a87" textAnchor="middle" fontWeight="700">{weekday}</text><text x="16" y="26" fontSize="14" fill="currentColor" textAnchor="middle" fontWeight="600">{dayOfMonth}</text></>), onOpen: openCalendar },
    { name: "Photos", tone: "mid", glyph: svg(<><rect x="5" y="7" width="22" height="18" rx="4" {...S} /><circle cx="12" cy="13" r="2.2" {...S} /><path {...S} d="m6 22 6-5 4 3 4-4 6 5" /></>) },
    { name: "Camera", tone: "mid", glyph: svg(<><rect x="5" y="10" width="22" height="15" rx="4" {...S} /><circle cx="16" cy="17.5" r="4.2" {...S} /><path {...S} d="M12 10l1.5-3h5l1.5 3" /></>) },
    { name: "Maps", tone: "mid", glyph: svg(<path {...S} d="M5 9l7-3 8 3 7-3v17l-7 3-8-3-7 3V9Zm7-3v17m8-14v17" />) },
    { name: "Notes", tone: "light", glyph: svg(<><path {...S} d="M9 10h14M9 15h14M9 20h9" /></>) },
    { name: "Assistant", tone: "dark", glyph: <Chat size={28} />, onOpen: openAssistant },
    { name: "Think First", tone: "light", glyph: <Bulb size={28} />, onOpen: openThinkFirst },
  ];
  const dock: App[] = [
    { name: "Phone", tone: "mid", glyph: svg(<path {...S} d="M11 6l3.5 4-2.3 2.6c1.3 3 3.6 5.3 6.6 6.6l2.6-2.3 4 3.5-2.6 3.2C16 24.5 7.5 16 7.8 8.6L11 6Z" />) },
    { name: "Safari", tone: "mid", glyph: svg(<><circle cx="16" cy="16" r="11" {...S} /><path {...S} d="m20.5 11.5-2.8 6.2-6.2 2.8 2.8-6.2 6.2-2.8Z" /></>) },
    { name: "Mail", tone: "mid", glyph: svg(<><rect x="5" y="8" width="22" height="16" rx="4" {...S} /><path {...S} d="m6 11 10 7 10-7" /></>) },
    { name: "Music", tone: "mid", glyph: svg(<path {...S} d="M12 24V9l12-2.5V21M12 24a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm12-3a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z" />) },
  ];

  const done = Math.min(widget.today, widget.goal);
  return (
    <div className="home">
      <button className="widget" onClick={openThinkFirst} aria-label="Open Think First">
        <div className="w-head">
          <span>Think First</span>
          <span className="w-level">Level {widget.level}, {widget.xp} XP</span>
        </div>
        <div className="w-big">{widget.line ?? (widget.streak > 0 ? `${widget.streak}-day streak` : "No streak yet")}</div>
        <div className="w-goal">
          <div className="w-bars">
            {Array.from({ length: widget.goal }, (_, i) => <i key={i} className={i < done ? "on" : ""} />)}
          </div>
          <span>{done}/{widget.goal} today</span>
        </div>
      </button>
      <div className="apps">{apps.map((a) => <Icon key={a.name} app={a} />)}</div>
      <div className="dots" aria-hidden="true"><i className="on" /><i /></div>
      <div className="dock">{dock.map((a) => <Icon key={a.name} app={a} />)}</div>
    </div>
  );
}
