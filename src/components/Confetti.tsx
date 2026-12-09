"use client";

const COLORS = ["#18181b", "#24da4d", "#bdbdb8", "#ffffff", "#5f5f5c"];

/** Same scatter every time: a small seeded generator keeps rendering pure. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seeded(7);
const BITS = Array.from({ length: 40 }, (_, i) => ({
  id: i,
  left: rand() * 100,
  delay: rand() * 0.4,
  duration: 1.6 + rand() * 0.8,
  rotate: rand() * 360,
  color: COLORS[i % COLORS.length],
  w: 6 + rand() * 5,
  h: 8 + rand() * 6,
}));

/** Forty paper bits that fall once. Mount it when something worth celebrating happens. */
export default function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {BITS.map((b) => (
        <i
          key={b.id}
          style={{
            left: `${b.left}%`,
            width: b.w,
            height: b.h,
            background: b.color,
            boxShadow: b.color === "#ffffff" ? "inset 0 0 0 1px #d6d6d2" : undefined,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.duration}s`,
            transform: `rotate(${b.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}
