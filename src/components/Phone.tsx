"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { clock } from "@/lib/thinkfirst/time";

/** The app clock to the minute (time travel included), so the status bar shows the time the app runs at. */
function useClock(): number | null {
  return useSyncExternalStore(
    (fn) => {
      const id = window.setInterval(fn, 15000);
      const off = clock.subscribe(fn);
      return () => {
        window.clearInterval(id);
        off();
      };
    },
    () => Math.floor(clock.now() / 60_000) * 60_000,
    () => null,
  );
}

export function StatusBar({ light = false, onTripleTap }: { light?: boolean; onTripleTap?: () => void }) {
  const now = useClock();
  const time = now ? new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "") : "9:41";
  return (
    <div className={`statusbar ${light ? "light" : ""}`}>
      {/* A triple tap on the clock opens the demo panel (prototype only). */}
      <span className="time" style={onTripleTap ? { pointerEvents: "auto" } : undefined} onClick={(e) => e.detail === 3 && onTripleTap?.()}>{time}</span>
      <span className="icons" aria-hidden="true">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="0.8" /><rect x="5" y="5.5" width="3" height="6.5" rx="0.8" />
          <rect x="10" y="3" width="3" height="9" rx="0.8" /><rect x="15" y="0" width="3" height="12" rx="0.8" />
        </svg>
        <svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor">
          <path d="M8.5 9.6a1.7 1.7 0 0 1 1.7 1.7 1.7 1.7 0 0 1-3.4 0 1.7 1.7 0 0 1 1.7-1.7Zm0-3.4c1.6 0 3 .6 4.1 1.6l-1.3 1.3a4 4 0 0 0-5.6 0L4.4 7.8A5.8 5.8 0 0 1 8.5 6.2Zm0-3.4a9.2 9.2 0 0 1 6.5 2.7l-1.3 1.3a7.4 7.4 0 0 0-10.4 0L2 5.5a9.2 9.2 0 0 1 6.5-2.7Zm0-3.2c3.4 0 6.5 1.3 8.8 3.5l-1.3 1.3A10.8 10.8 0 0 0 8.5 1.4c-3 0-5.6 1.2-7.5 3L-.3 3.1A12.4 12.4 0 0 1 8.5-.4Z" />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.5" stroke="currentColor" opacity="0.4" />
          <rect x="2" y="2" width="19" height="9" rx="2" fill="currentColor" />
          <path d="M25 4.5v4a2 2 0 0 0 0-4Z" fill="currentColor" opacity="0.4" />
        </svg>
      </span>
    </div>
  );
}

function useFitScale() {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => {
      const narrow = window.innerWidth <= 480;
      setScale(narrow ? 1 : Math.min(1, (window.innerHeight - 40) / 852, (window.innerWidth - 32) / 393));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
}

/** On a real phone the keyboard covers the bottom of the page. Track the visible area so sheets and the chat box stay above it. */
function useVisibleViewport() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => {
      const root = document.documentElement.style;
      root.setProperty("--vvh", `${vv.height}px`);
      root.setProperty("--vvo", `${vv.offsetTop}px`);
    };
    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, []);
}

export function Phone({ children, light, onHome, onClockTripleTap }: { children: ReactNode; light?: boolean; onHome?: () => void; onClockTripleTap?: () => void }) {
  const scale = useFitScale();
  useVisibleViewport();
  return (
    <div className="phone-wrap" style={{ ["--s" as string]: scale }}>
      <div className="phone">
        <div className="island" aria-hidden="true" />
        <StatusBar light={light} onTripleTap={onClockTripleTap} />
        <div className="display">{children}</div>
        <button className={`home-bar ${light ? "light" : ""}`} aria-label="Go to Home Screen" onClick={onHome} />
      </div>
    </div>
  );
}
