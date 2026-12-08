/* Little island drawings and motion for the portal: the Overview banner, the night sea under the sidebar,
   the voyage track with your boat, numbers that count up, and a sparkle when you reach a goal. */
import { useEffect, useRef, useState } from "react";
import { Flag } from "lucide-react";

const WAVE = "M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z";

export function Wave({ className }) {
  return <svg className={`wave ${className || ""}`} viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true"><path d={WAVE} /></svg>;
}

export function Boat({ className, style, hull = "#e4572e", sail = "#ffffff", sail2 = "#ffd23f" }) {
  return (
    <svg className={className} style={style} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 4 L20 27 L8 27 Z" fill={sail} />
      <path d="M22 9 L22 27 L31 27 Z" fill={sail2} />
      <rect x="19.2" y="4" width="1.6" height="24" fill="#6b4a2b" />
      <path d="M5 28 H35 L30 35 H10 Z" fill={hull} />
    </svg>
  );
}

function IslandArt() {
  return (
    <svg className="isle" viewBox="0 0 124 70" aria-hidden="true">
      <ellipse cx="62" cy="62" rx="58" ry="10" fill="#f6dca5" />
      <ellipse cx="62" cy="58" rx="40" ry="8" fill="#6abf4b" />
      <g className="palm">
        <path d="M60 58 C 58 44 61 32 66 22" stroke="#8b5a2b" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M66 22 C 54 16 44 20 38 28 C 48 22 58 22 66 24 Z" fill="#2bb673" />
        <path d="M66 22 C 78 14 90 18 96 26 C 86 21 76 21 66 24 Z" fill="#2bb673" />
        <path d="M66 22 C 62 10 54 6 46 8 C 56 10 62 15 66 24 Z" fill="#1e8f58" />
        <path d="M66 22 C 72 10 82 8 88 12 C 80 12 72 16 66 24 Z" fill="#1e8f58" />
        <circle cx="64" cy="25" r="2.4" fill="#8b5a2b" /><circle cx="68" cy="26" r="2.2" fill="#7a4e24" />
      </g>
    </svg>
  );
}

/** The Overview's sky-and-sea banner (a night sea in dark mode). */
export function IslandBanner({ children }) {
  return (
    <section className="island-banner">
      <div className="text">{children}</div>
      <div className="scene">
        <span className="sun" />
        <span className="cloud" style={{ top: 26, right: -40 }} />
        <span className="cloud" style={{ top: 52, right: -200, animationDelay: "-18s", transform: "scale(0.8)" }} />
        <IslandArt />
      </div>
      <div className="waves"><Wave /><Wave className="w2" /></div>
      <div className="boat"><Boat /></div>
    </section>
  );
}

/** Stars, waves and a little boat at the bottom of the sidebar. */
export function SideSea() {
  const stars = [[12, 8], [38, 20], [70, 4], [84, 30], [24, 40], [56, 46]];
  return (
    <div className="side-sea" aria-hidden="true">
      {stars.map(([x, y], i) => <span key={i} className="star" style={{ left: `${x}%`, top: y, animationDelay: `${i * 0.5}s` }} />)}
      <Boat className="boat" hull="#ff7b54" sail="#e8f1f8" />
      <Wave className="w2" />
      <Wave className="w1" />
    </div>
  );
}

/** Your progress across the levels as a sea track with your boat on it. */
export function VoyageTrack({ done, total }) {
  const pct = Math.min(100, (done / total) * 100);
  return (
    <div className="voyage-track" role="progressbar" aria-valuenow={done} aria-valuemax={total} aria-label="Levels finished">
      <div className="water"><span style={{ width: `${pct}%` }} /></div>
      <Boat className="ship" style={{ left: `${Math.max(4, pct)}%` }} />
      <Flag className="goal-flag" />
    </div>
  );
}

/** A number that counts up from 0 when it first appears (instantly for "reduce motion"). */
export function CountUp({ value, duration = 900 }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const target = Number(value) || 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(target); return; }
    const start = performance.now(), base = from.current;
    let raf;
    const step = now => {
      const t = Math.min(1, (now - start) / duration);
      const v = Math.round(base + (target - base) * (1 - Math.pow(1 - t, 3)));
      setShown(v);
      from.current = v;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{shown}</>;
}

/** A small burst of colored dots, once (e.g. when today's goal is met). */
export function Sparkle() {
  const dots = [["#ffd23f", -26, -14], ["#ff7b54", 18, -20], ["#2bb673", -10, -28], ["#4cc0e6", 26, -6], ["#ffd23f", 6, -30], ["#ff7b54", -30, 2]];
  return (
    <span className="sparkle" aria-hidden="true">
      {dots.map(([c, dx, dy], i) => <i key={i} style={{ background: c, "--dx": `${dx}px`, "--dy": `${dy}px`, animationDelay: `${0.7 + i * 0.04}s` }} />)}
    </span>
  );
}
