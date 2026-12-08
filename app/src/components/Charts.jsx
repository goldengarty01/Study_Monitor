/* Small SVG charts for the portal: daily focus bars (with the 30-minute goal line) and an activity calendar.
   Both have hover tooltips. Colors come from CSS tokens (site.css), so dark mode works. */
import { useEffect, useRef, useState } from "react";
import { GOAL, addDays, indiaToday, shortDate, weekday } from "../lib/social.js";
import { hoursMinutes } from "../lib/util.js";

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export const fmtMin = m => (m < 60 ? `${m}m` : `${+(m / 60).toFixed(m % 60 ? 1 : 0)}h`);

function niceMax(v) {
  const steps = [30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 900, 1200, 1440];
  return steps.find(s => s >= v) || Math.ceil(v / 60) * 60;
}

/** A bar with a 4px rounded top, anchored on the baseline. */
function barPath(x, y, w, h) {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Daily focused minutes. rows: [{ day, minutes }] oldest first. */
export function DailyBars({ rows, height = 210 }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (!rows) return <div ref={ref} className="chart" style={{ height }}><p className="empty">Loading…</p></div>;

  const left = 36, right = 8, top = 12, bottom = 24;
  const pw = width - left - right, ph = height - top - bottom;
  const max = niceMax(Math.max(GOAL * 1.5, ...rows.map(r => r.minutes)));
  const y = v => top + ph - (v / max) * ph;
  const band = pw / rows.length;
  const bw = Math.max(2, Math.min(28, band - 2));
  const ticks = [0, max / 2, max];
  const every = rows.length <= 7 ? 1 : Math.ceil(rows.length / 6);
  const today = indiaToday();

  return (
    <div ref={ref} className="chart" onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label="Focused minutes per day">
        {ticks.map(t => (
          <g key={t}>
            <line className={t === 0 ? "baseline" : "gridline"} x1={left} x2={width - right} y1={y(t)} y2={y(t)} />
            <text x={left - 6} y={y(t) + 4} textAnchor="end">{fmtMin(t)}</text>
          </g>
        ))}
        {hover != null && <rect className="hover-band" x={left + hover * band} y={top} width={band} height={ph} />}
        {rows.map((r, i) => {
          const x = left + i * band + (band - bw) / 2;
          return <path key={r.day} className="bar" d={barPath(x, y(r.minutes), bw, top + ph - y(r.minutes))} />;
        })}
        <line className="goal" x1={left} x2={width - right} y1={y(GOAL)} y2={y(GOAL)} />
        <text className="goal-label" x={left - 6} y={y(GOAL) + 4} textAnchor="end">Goal</text>
        {rows.map((r, i) => ((rows.length - 1 - i) % every === 0) && (
          <text key={`l${r.day}`} x={left + i * band + band / 2} y={height - 6} textAnchor="middle">
            {r.day === today ? "Today" : rows.length <= 7 ? weekday(r.day) : shortDate(r.day)}
          </text>
        ))}
        {rows.map((r, i) => (
          <rect key={`h${r.day}`} className="hit" x={left + i * band} y={top} width={band} height={ph + bottom}
            onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {hover != null && (
        <div className="tip" style={{ left: left + hover * band + band / 2, top: y(rows[hover].minutes) }}>
          <b>{hoursMinutes(rows[hover].minutes)}</b>
          {weekday(rows[hover].day)}, {shortDate(rows[hover].day)} · {rows[hover].minutes >= GOAL ? "goal met" : "below goal"}
        </div>
      )}
      <div className="legend series">
        <span><i style={{ background: "var(--series-1)" }} />Focused minutes</span>
        <span><svg width="18" height="4" aria-hidden="true"><line className="goal" x1="0" x2="18" y1="2" y2="2" /></svg>Daily goal ({GOAL} min, keeps your streak)</span>
      </div>
    </div>
  );
}

const LEVELS = [[0, "No study"], [1, "1–14 min"], [15, "15–29 min"], [30, "30–59 min"], [60, "1–2 h"], [120, "2 h or more"]];
const heatLevel = m => LEVELS.reduce((lv, [from], i) => (m >= from ? i : lv), 0);

/** A calendar of the last `weeks` weeks (columns Monday to Sunday), colored by focused minutes. */
export function ActivityCalendar({ rows, maxWeeks = 53 }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const by = Object.fromEntries((rows || []).map(r => [r.day, r.minutes]));
  const today = indiaToday();
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;   // 0 = Monday
  const left = 28, top = 16;
  const weeks = Math.max(12, Math.min(maxWeeks, Math.floor((width - left) / 15)));
  const start = addDays(today, -dow - (weeks - 1) * 7);
  const step = Math.max(8, Math.min(20, Math.floor((width - left) / weeks)));
  const cell = step - 3;

  const cells = [], months = [];
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d);
      if (day > today) continue;
      if (d === 0 && (w === 0 || day.slice(8) <= "07")) months.push({ w, label: shortDate(day).split(" ")[1] });
      cells.push({ w, d, day, minutes: by[day] || 0 });
    }
  }
  return (
    <div ref={ref} className="chart" onMouseLeave={() => setHover(null)}>
      {!rows ? <p className="empty">Loading…</p> : (
        <svg className="heat" width={left + weeks * step} height={top + 7 * step} role="img" aria-label="Study activity calendar">
          {months.map(m => <text key={`${m.w}`} x={left + m.w * step} y={10}>{m.label}</text>)}
          {[["Mon", 0], ["Wed", 2], ["Fri", 4]].map(([l, d]) => <text key={l} x={0} y={top + d * step + cell - 2}>{l}</text>)}
          {cells.map(c => (
            <rect key={c.day} className="cell" x={left + c.w * step} y={top + c.d * step} width={cell} height={cell}
              fill={`var(--heat-${heatLevel(c.minutes)})`} onMouseEnter={() => setHover(c)} />
          ))}
        </svg>
      )}
      {hover && (
        <div className="tip" style={{ left: left + hover.w * step + cell / 2, top: top + hover.d * step }}>
          <b>{hover.minutes ? hoursMinutes(hover.minutes) : "No study"}</b>{weekday(hover.day)}, {shortDate(hover.day)}
        </div>
      )}
      <div className="legend">
        Less {LEVELS.map(([, label], i) => <i key={label} title={label} style={{ background: `var(--heat-${i})` }} />)} More
      </div>
    </div>
  );
}
