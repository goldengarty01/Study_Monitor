/* Friends: find players by ID, answer requests, compare your friends, challenge them. */
import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Check, Search, UserPlus, Users, X } from "lucide-react";
import { call, useCall } from "../lib/social.js";
import { hoursMinutes } from "../lib/util.js";
import { Msg } from "../components/ui.jsx";
import { Challenge, PageHead, Who } from "../components/PlayerCard.jsx";

export default function Friends() {
  const { refreshAlerts } = useOutletContext();
  const list = useCall("my_friends");
  const [msg, setMsg] = useState(null);

  const act = async (fn, args, done) => {
    try {
      const r = await call(fn, args);
      if (done) setMsg({ text: typeof done === "function" ? done(r) : done, kind: "ok" });
    } catch (e) { setMsg({ text: e.message }); }
    list.reload();
    refreshAlerts();
  };

  const rows = list.data || [];
  const incoming = rows.filter(r => r.relation === "incoming");
  const outgoing = rows.filter(r => r.relation === "outgoing");
  const friends = rows.filter(r => r.relation === "friend").sort((a, b) => b.week_minutes - a.week_minutes);

  return (
    <>
      <PageHead icon={Users} tone="palm" title="Friends" sub="Friends see each other's streaks, study time and achievements, and can start friendly battles." />
      <Msg msg={msg} />
      {list.error && <p className="msg error">{list.error}</p>}

      <div className="grid main-side">
        <section className="panel">
          <div className="panel-head"><div><h2>Your friends</h2><p>{friends.length} {friends.length === 1 ? "friend" : "friends"} · sorted by this week</p></div></div>
          {!list.data && !list.error ? <p className="empty">Loading…</p> : friends.length === 0 ? <p className="empty">No friends yet. Search for a classmate's player ID.</p> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Player</th><th>Level</th><th>Boat</th><th className="r">Streak</th><th className="r">This week</th><th /></tr></thead>
                <tbody>
                  {friends.map(r => (
                    <tr key={r.request_id}>
                      <td><Who row={r} /></td>
                      <td className="num">{r.level || 1}</td>
                      <td>{r.boat || "Broken boat"}</td>
                      <td className="r">{r.streak} d</td>
                      <td className="r">{hoursMinutes(r.week_minutes)}</td>
                      <td><div className="actions">
                        <Challenge username={r.username} />
                        <button className="link danger" onClick={() => { if (confirm(`Remove @${r.username} from your friends?`)) act("remove_friend", { target: r.username }); }}>Remove</button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div>
          <section className="panel" style={{ marginBottom: 16 }}>
            <div className="panel-head"><div><h2>Find players</h2><p>Search by player ID (at least 2 characters)</p></div></div>
            <SearchPlayers onAdd={username => act("send_friend_request", { target: username },
              r => (r === "accepted" ? `You and @${username} are friends now.` : r === "sent" ? `Request sent to @${username}.` : `@${username}: ${r}.`))} />
          </section>

          <section className="panel" style={{ marginBottom: 16 }}>
            <div className="panel-head"><div><h2>Requests</h2><p>{incoming.length} waiting for your answer</p></div></div>
            {incoming.length === 0 ? <p className="empty">No requests right now.</p> : (
              <table className="data"><tbody>
                {incoming.map(r => (
                  <tr key={r.request_id}>
                    <td><Who row={r} sub={r.level ? `level ${r.level}` : null} /></td>
                    <td><div className="actions">
                      <button className="btn small" onClick={() => act("respond_friend_request", { request_id: r.request_id, accept: true }, `You and @${r.username} are friends now.`)}><Check />Accept</button>
                      <button className="icon-btn" title="Decline" aria-label="Decline" onClick={() => act("respond_friend_request", { request_id: r.request_id, accept: false })}><X /></button>
                    </div></td>
                  </tr>
                ))}
              </tbody></table>
            )}
            {outgoing.length > 0 && (
              <>
                <h3 style={{ fontSize: 13, color: "var(--ink-soft)", margin: "14px 0 4px" }}>Sent by you</h3>
                <table className="data"><tbody>
                  {outgoing.map(r => (
                    <tr key={r.request_id}>
                      <td><Who row={r} sub="pending" /></td>
                      <td><div className="actions"><button className="link" onClick={() => act("remove_friend", { target: r.username })}>Withdraw</button></div></td>
                    </tr>
                  ))}
                </tbody></table>
              </>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function SearchPlayers({ onAdd }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound(null); return; }
    const t = setTimeout(() => {
      call("search_players", { q: term }).then(r => { setFound(r || []); setError(null); }, e => setError(e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const add = async username => {
    await onAdd(username);
    setFound(f => f && f.map(p => (p.username === username ? { ...p, relation: p.relation === "incoming" ? "friend" : "outgoing" } : p)));
  };

  return (
    <>
      <div className="search-box">
        <Search />
        <input className="input" value={q} placeholder="Player ID" autoComplete="off" aria-label="Search players"
          onChange={e => setQ(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} />
      </div>
      {error && <p className="msg error" style={{ marginTop: 10 }}>{error}</p>}
      {found && (found.length === 0 ? <p className="empty">No player ID starts with “{q}”.</p> : (
        <table className="data" style={{ marginTop: 8 }}><tbody>
          {found.map(p => (
            <tr key={p.username}>
              <td><Who row={p} sub={p.level ? `level ${p.level}` : null} /></td>
              <td><div className="actions">
                {p.relation === "friend" ? <span className="badge friend">Friend</span>
                  : p.relation === "outgoing" ? <span className="badge">Requested</span>
                    : <button className="btn small" onClick={() => add(p.username)}><UserPlus />{p.relation === "incoming" ? "Accept" : "Add"}</button>}
              </div></td>
            </tr>
          ))}
        </tbody></table>
      ))}
    </>
  );
}
