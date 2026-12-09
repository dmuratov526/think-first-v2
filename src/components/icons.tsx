/** Line icons drawn on a 24px grid. They take the current text colour. */
type P = { size?: number; className?: string };

const base = (size = 20) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export const Back = ({ size = 20 }: P) => <svg {...base(size)} strokeWidth={2.4}><path d="m15 6-6 6 6 6" /></svg>;
export const Chevron = ({ size = 16 }: P) => <svg {...base(size)} strokeWidth={2.4}><path d="m9 6 6 6-6 6" /></svg>;
export const Up = ({ size = 18 }: P) => <svg {...base(size)} strokeWidth={2.6}><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>;
export const Plus = ({ size = 22 }: P) => <svg {...base(size)} strokeWidth={2.2}><path d="M12 5v14M5 12h14" /></svg>;
export const Check = ({ size = 14 }: P) => <svg {...base(size)} strokeWidth={3}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
export const Help = ({ size = 20 }: P) => <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.1-2.5 3.8" /><path d="M12 17.2v.1" /></svg>;

/** Four-point star, the Assistant mark. Filled. */
export const Spark = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10Z" /></svg>
);
/** Light bulb, the Think First mark. */
export const Bulb = ({ size = 18 }: P) => <svg {...base(size)}><path d="M12 3a6 6 0 0 1 3.5 10.9V17h-7v-3.1A6 6 0 0 1 12 3Z" /><path d="M9.5 20.5h5" /></svg>;
export const Flame = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.5 2c.9 3.2-.8 5.1-2.5 7-1.6 1.7-3.5 3.6-3.5 6.5a5.5 5.5 0 0 0 11 0c0-2.6-1.3-4.5-2.5-5.8-.2 1.5-1 2.6-2.2 3.1.7-3.5-.1-7.6-.3-10.8Z" /></svg>
);
export const Pause = ({ size = 18 }: P) => <svg {...base(size)} strokeWidth={2.4}><path d="M9 6v12M15 6v12" /></svg>;
export const Skip = ({ size = 18 }: P) => <svg {...base(size)}><path d="m6 6 7 6-7 6" /><path d="M17 6v12" /></svg>;
export const Shield = ({ size = 18 }: P) => <svg {...base(size)}><path d="M12 3 5 6v5c0 4.4 3 8.3 7 10 4-1.7 7-5.6 7-10V6l-7-3Z" /></svg>;
export const Clock = ({ size = 18 }: P) => <svg {...base(size)}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;
export const Retry = ({ size = 18 }: P) => <svg {...base(size)}><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></svg>;
export const Chat = ({ size = 18 }: P) => <svg {...base(size)}><path d="M20 12c0 4-3.6 7-8 7-1.2 0-2.3-.2-3.3-.6L4 20l1.3-3.4C4.5 15.3 4 13.7 4 12c0-4 3.6-7 8-7s8 3 8 7Z" /></svg>;
export const Link = ({ size = 18 }: P) => <svg {...base(size)}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>;
export const Book = ({ size = 18 }: P) => <svg {...base(size)}><path d="M5 4.5h9.5A4.5 4.5 0 0 1 19 9v10.5H9.5A4.5 4.5 0 0 1 5 15V4.5Z" /><path d="M9 9h6M9 13h4" /></svg>;
export const Dots = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5.5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="18.5" cy="12" r="1.8" /></svg>
);

/** Loading spokes, used for days still to come. */
export const Spokes = ({ size = 16 }: P) => (
  <svg {...base(size)} strokeWidth={1.8}>
    {Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      return <path key={i} d={`M${12 + Math.cos(a) * 4.5} ${12 + Math.sin(a) * 4.5}L${12 + Math.cos(a) * 8.5} ${12 + Math.sin(a) * 8.5}`} />;
    })}
  </svg>
);

export const TabIcon = {
  today: ({ size = 20 }: P) => <svg {...base(size)}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3.5" /></svg>,
  friends: ({ size = 20 }: P) => <svg {...base(size)}><circle cx="9" cy="9" r="3.5" /><path d="M2.5 19.5c.6-3.3 3.2-5 6.5-5s5.9 1.7 6.5 5" /><circle cx="17.5" cy="8" r="2.5" /><path d="M17.5 13.5c2.2.2 3.7 1.5 4.2 3.8" /></svg>,
  you: ({ size = 20 }: P) => <svg {...base(size)}><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20c.8-3.7 3.8-5.5 7.5-5.5s6.7 1.8 7.5 5.5" /></svg>,
};
