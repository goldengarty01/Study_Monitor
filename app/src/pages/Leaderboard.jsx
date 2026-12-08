/* Leaderboards: everyone's top 10 or you + your friends, this week or last week. */
import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Trophy } from "lucide-react";
import { useCall } from "../lib/social.js";
import { hoursMinutes } from "../lib/util.js";
import { PageHead, Who } from "../components/PlayerCard.jsx";

export default function Leaderboard() {
  const { profile } = useOutletContext();
  const social = "username" in profile;   // before schema_3_social.sql only the old board exists
  const [who, setWho] = useState("all");
  const [week, setWeek] = useState(0);
  const fn = !social ? "weekly_board" : who === "all" ? "world_board" : "friends_board";
  const board = useCall(fn, { weeks_ago: week });
  const rows = board.data || [];
  const top = Math.max(1, ...rows.map(r => r.minutes));
  const total = rows.reduce((a, r) => a + r.minutes, 0);

  return (
    <>
      <PageHead icon={Trophy} tone="sun" title="Leaderboard" sub="Focused study minutes, Monday to Sunday (India time). The top 2 of each week are its champions.">
        {social && <div className="seg"><button className={who === "all" ? "on" : ""} onClick={() => setWho("all")}>Everyone</button><button className={who === "friends" ? "on" : ""} onClick={() => setWho("friends")}>Friends</button></div>}
        <div className="seg"><button className={week === 0 ? "on" : ""} onClick={() => setWeek(0)}>This week</button><button className={week === 1 ? "on" : ""} onClick={() => setWeek(1)}>Last week</button></div>
      </PageHead>
      <section className="panel">
        <div className="panel-head">
          <div><h2>{who === "all" || !social ? "Top 10 players" : "You and your friends"}</h2>
            <p>{rows.length} {rows.length === 1 ? "player" : "players"} · {hoursMinutes(total)} studied together</p></div>
        </div>
        {board.error && <p className="msg error">{board.error}</p>}
        {!board.data && !board.error ? <p className="empty">Loading…</p> : rows.length === 0 ? (
          <p className="empty">{week ? "Nobody studied that week." : "Nobody has studied yet this week."}</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Rank</th><th>Player</th><th className="r">Focused time</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.username || r.name}-${i}`} className={r.is_me ? "me" : ""}>
                    <td className={`rank${r.place <= 2 && r.minutes > 0 ? " top" : ""}`}>{r.place <= 3 && r.minutes > 0 ? <span className={`medal m${r.place}`}>{r.place}</span> : `#${r.place}`}</td>
                    <td><Who row={{ ...r, name: r.is_me ? `${r.name} (you)` : r.name }} sub={r.place <= 2 && r.minutes > 0 ? (week ? "Champion" : "Champion pace") : null} /></td>
                    <td className="r"><div className="inline-bar"><span className="num">{hoursMinutes(r.minutes)}</span><span className="track"><span style={{ width: `${(r.minutes / top) * 100}%` }} /></span></div></td>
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
