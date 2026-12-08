/* Friendly battles: 1, 3 or 7 days; whoever studies more focused minutes wins. For fun only (and a badge). */
import { useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Check, Medal, Swords, X } from "lucide-react";
import { call, indiaToday, shortDate, useCall } from "../lib/social.js";
import { Msg } from "../components/ui.jsx";
import { Challenge, Duel, Kpi, PageHead, Who } from "../components/PlayerCard.jsx";

const daysLeft = end => Math.round((new Date(`${end}T00:00:00Z`) - new Date(`${indiaToday()}T00:00:00Z`)) / 864e5) + 1;
const RESULT = { won: ["Won", "good"], lost: ["Lost", "bad"], draw: ["Draw", ""] };

export default function Battles() {
  const { refreshAlerts } = useOutletContext();
  const battles = useCall("my_battles");
  const friends = useCall("my_friends");
  const [msg, setMsg] = useState(null);
  const [pick, setPick] = useState("");

  const act = async (fn, args, done) => {
    try { await call(fn, args); if (done) setMsg({ text: done, kind: "ok" }); } catch (e) { setMsg({ text: e.message }); }
    battles.reload();
    refreshAlerts();
  };

  const rows = battles.data || [];
  const forMe = rows.filter(b => b.status === "pending" && !b.i_challenged);
  const sent = rows.filter(b => b.status === "pending" && b.i_challenged);
  const active = rows.filter(b => b.status === "active");
  const done = rows.filter(b => b.status === "finished");
  const count = r => done.filter(b => b.result === r).length;
  const mates = (friends.data || []).filter(f => f.relation === "friend");

  return (
    <>
      <PageHead icon={Swords} tone="coral" title="Battles" sub="Challenge a friend for 1, 3 or 7 days. Whoever studies more focused minutes wins. No prizes, just a badge.">
        {mates.length > 0 && (
          <>
            <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Friend to challenge">
              <option value="">Choose a friend…</option>
              {mates.map(f => <option key={f.username} value={f.username}>{f.name} (@{f.username})</option>)}
            </select>
            {pick && <Challenge key={pick} username={pick} onDone={battles.reload} />}
          </>
        )}
      </PageHead>
      <Msg msg={msg} />
      {battles.error && <p className="msg error">{battles.error}</p>}

      <div className="grid kpis">
        <Kpi icon={Swords} tone="coral" label="In progress" value={active.length} note={`${sent.length} waiting for an answer`} />
        <Kpi icon={Medal} tone="sun" label="Won" value={count("won")} note="Last 60 days" />
        <Kpi icon={X} tone="sea" label="Lost" value={count("lost")} note="Last 60 days" />
        <Kpi icon={Check} tone="palm" label="Win rate" value={done.length ? Math.round((count("won") / done.length) * 100) : "–"} unit={done.length ? "%" : ""}
          note={`${done.length} finished · ${count("draw")} draws`} />
      </div>

      {forMe.length > 0 && (
        <section className="panel" style={{ marginBottom: 16, borderColor: "var(--accent)" }}>
          <div className="panel-head"><div><h2>Challenges for you</h2><p>A battle starts today when you accept</p></div></div>
          <table className="data"><tbody>
            {forMe.map(b => (
              <tr key={b.id}>
                <td><Who row={b} /></td>
                <td>{b.days}-day battle</td>
                <td><div className="actions">
                  <button className="btn small" onClick={() => act("respond_battle", { battle_id: b.id, accept: true }, "Battle started. Good luck!")}><Check />Accept</button>
                  <button className="btn small ghost" onClick={() => act("respond_battle", { battle_id: b.id, accept: false })}>Decline</button>
                </div></td>
              </tr>
            ))}
          </tbody></table>
        </section>
      )}

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <div><h2>In progress</h2><p>Focused minutes since the battle started</p></div>
          <div className="legend series"><span><i style={{ background: "var(--series-1)" }} />You</span><span><i style={{ background: "var(--series-2)" }} />Opponent</span></div>
        </div>
        {!battles.data && !battles.error ? <p className="empty">Loading…</p> : active.length + sent.length === 0 ? (
          <p className="empty">No battles running. {mates.length ? "Pick a friend above to challenge them." : <Link to="/friends">Add a friend first.</Link>}</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Opponent</th><th>Length</th><th>Dates</th><th>Score</th><th className="r">Status</th></tr></thead>
              <tbody>
                {active.map(b => {
                  const left = daysLeft(b.end_day);
                  return (
                    <tr key={b.id}>
                      <td><Who row={b} /></td>
                      <td>{b.days} {b.days === 1 ? "day" : "days"}</td>
                      <td className="num">{shortDate(b.start_day)} – {shortDate(b.end_day)}</td>
                      <td><Duel mine={b.my_minutes} theirs={b.their_minutes} name={b.name} /></td>
                      <td className="r">
                        <span className={`badge ${b.my_minutes > b.their_minutes ? "good" : b.my_minutes < b.their_minutes ? "bad" : ""}`}>
                          {b.my_minutes > b.their_minutes ? "Leading" : b.my_minutes < b.their_minutes ? "Behind" : "Tied"}
                        </span><br /><small style={{ color: "var(--muted)" }}>{left} {left === 1 ? "day" : "days"} left</small>
                      </td>
                    </tr>
                  );
                })}
                {sent.map(b => (
                  <tr key={b.id}>
                    <td><Who row={b} /></td>
                    <td>{b.days} {b.days === 1 ? "day" : "days"}</td>
                    <td style={{ color: "var(--muted)" }}>Starts when accepted</td>
                    <td />
                    <td className="r"><span className="badge">Invited</span><br /><button className="link" onClick={() => act("cancel_battle", { battle_id: b.id })}>Cancel</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><div><h2>History</h2><p>Finished battles from the last 60 days</p></div></div>
        {done.length === 0 ? <p className="empty">No finished battles yet.</p> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Opponent</th><th>Dates</th><th>Score</th><th className="r">Result</th></tr></thead>
              <tbody>
                {done.map(b => (
                  <tr key={b.id}>
                    <td><Who row={b} sub={`${b.days}-day`} /></td>
                    <td className="num">{shortDate(b.start_day)} – {shortDate(b.end_day)}</td>
                    <td><Duel mine={b.my_minutes} theirs={b.their_minutes} name={b.name} /></td>
                    <td className="r"><span className={`badge ${RESULT[b.result][1]}`}>{RESULT[b.result][0]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
