/* Pieces the portal pages share: avatars, people links, KPI tiles, achievements, battle bars, the challenge picker. */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Swords } from "lucide-react";
import { avatarColor, badges, call, initials } from "../lib/social.js";
import { hoursMinutes } from "../lib/util.js";

export function Avatar({ name, avatar, username, size = "" }) {
  return <span className={`avatar ${size}`} style={{ "--av": avatarColor(avatar, username) }} aria-hidden="true">{initials(name)}</span>;
}

/** Avatar + name + @id, linking to the player card. */
export function Who({ row, sub, size = "small" }) {
  const inner = (
    <>
      <Avatar name={row.name} avatar={row.avatar} username={row.username} size={size} />
      <span className="who-text"><b>{row.name}</b>{(row.username || sub) && <small>{row.username ? `@${row.username}` : ""}{row.username && sub ? " · " : ""}{sub}</small>}</span>
    </>
  );
  return row.username ? <Link className="who-link" to={`/player/${row.username}`}>{inner}</Link> : <span className="who-link">{inner}</span>;
}

export function Kpi({ icon: Icon, label, value, unit, note, children, tone = "sea", className = "" }) {
  return (
    <div className={`panel kpi tone-${tone} ${className}`}>
      <span className="kpi-label">{Icon && <span className="chip"><Icon /></span>}{label}</span>
      <span className="kpi-value">{value}{unit && <small>{unit}</small>}</span>
      {children}
      {note && <span className="kpi-note">{note}</span>}
    </div>
  );
}

export function Meter({ value, max, done }) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return <div className={`meter${done ? " done" : ""}`} role="progressbar" aria-valuenow={value} aria-valuemax={max}><span style={{ width: `${pct}%` }} /></div>;
}

export function Achievements({ card }) {
  const list = badges(card);
  return (
    <div className="ach-list">
      {list.map(b => (
        <div key={b.name} className={`ach${b.got ? " got" : ""}`} title={b.how}>
          <span className="ach-icon"><b.icon /></span>
          <span>
            <b>{b.name}<em>{b.got ? "Earned" : `${b.have} / ${b.need} ${b.unit}`}</em></b>
            <small>{b.how}</small>
            {!b.got && <Meter value={b.have} max={b.need} />}
          </span>
        </div>
      ))}
    </div>
  );
}

export const earnedCount = card => badges(card).filter(b => b.got).length;

/** You vs them: two bars on one scale. */
export function Duel({ mine, theirs, name }) {
  const top = Math.max(mine, theirs, 1);
  return (
    <div className="duel" role="img" aria-label={`You ${mine} minutes, ${name} ${theirs} minutes`}>
      <div className="line me" title="You"><span className="track"><span style={{ width: `${(mine / top) * 100}%` }} /></span><em>{hoursMinutes(mine)}</em></div>
      <div className="line them" title={name}><span className="track"><span style={{ width: `${(theirs / top) * 100}%` }} /></span><em>{hoursMinutes(theirs)}</em></div>
    </div>
  );
}

/** "Challenge to a 1 / 3 / 7-day battle" */
export function Challenge({ username, onDone }) {
  const [days, setDays] = useState(3);
  const [state, setState] = useState(null);
  const send = async () => {
    setState({ busy: true });
    try {
      await call("challenge", { target: username, days });
      setState({ text: "Challenge sent", kind: "ok" });
      onDone && onDone();
    } catch (e) { setState({ text: e.message, kind: "error" }); }
  };
  return (
    <span className="challenge">
      <select value={days} onChange={e => setDays(Number(e.target.value))} aria-label="Battle length">
        <option value={1}>1 day</option><option value={3}>3 days</option><option value={7}>7 days</option>
      </select>
      <button className="btn small ghost" disabled={state && state.busy} onClick={send}><Swords />Challenge</button>
      {state && state.text && <span className={`mini-msg ${state.kind}`}>{state.text}</span>}
    </span>
  );
}

export function PageHead({ title, sub, icon: Icon, tone = "", children }) {
  return (
    <div className="page-head">
      <div><h1>{Icon && <span className={`head-icon ${tone}`}><Icon /></span>}{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}
