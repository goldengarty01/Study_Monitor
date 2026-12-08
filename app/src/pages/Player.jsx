/* /player/:username — a player's card, with Add friend / Challenge / Remove friend. */
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useOutletContext, useParams } from "react-router-dom";
import { Lock, UserPlus } from "lucide-react";
import { TOTAL_LEVELS, call, useDeep } from "../lib/social.js";
import { hoursMinutes } from "../lib/util.js";
import { Msg } from "../components/ui.jsx";
import { Achievements, Avatar, Challenge, Meter, earnedCount } from "../components/PlayerCard.jsx";

/** Level, boat and (for friends) streak, week and total: the facts under a profile header. */
export function CardStats({ card }) {
  const full = card.is_me || card.is_friend;
  const deep = useDeep(full ? card.username : null);
  return (
    <>
      <div style={{ marginTop: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <b>Level {card.level || 1}{card.level_title ? ` · ${card.level_title}` : ""}</b>
          <span className="num" style={{ color: "var(--muted)" }}>{card.levels_done || 0} / {TOTAL_LEVELS} levels</span>
        </div>
        <Meter value={card.levels_done || 0} max={TOTAL_LEVELS} />
      </div>
      <div className="facts">
        <div className="fact"><span>Boat</span><b>{card.boat || "Broken boat"}</b></div>
        {deep && <div className="fact deep-fact"><span>The Deep</span><b>Dive {deep.level || 1} of 40{deep.sub ? ` · ${deep.sub}` : ""}</b></div>}
        {full ? (
          <>
            <div className="fact"><span>Streak</span><b>{card.streak} days</b></div>
            <div className="fact"><span>This week</span><b>{hoursMinutes(card.week_minutes)}</b></div>
            <div className="fact"><span>Total</span><b>{Math.floor(card.total_minutes / 60)} h {card.total_minutes % 60} m</b></div>
            <div className="fact"><span>Champion weeks</span><b>{card.champion_weeks}</b></div>
            <div className="fact"><span>Battles won</span><b>{card.battles_won}</b></div>
          </>
        ) : (
          <div className="fact" style={{ gridColumn: "span 2" }}><span>Streak, study time, badges</span><b><Lock size={13} /> Friends only</b></div>
        )}
      </div>
    </>
  );
}

export default function Player() {
  const { username } = useParams();
  const { refreshAlerts } = useOutletContext();
  const [card, setCard] = useState(null);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    call("player_card", { target: username }).then(d => {
      if (!d || !d[0]) return setError(`There's no player @${username}.`);
      setCard(d[0]);
      setError(null);
    }, e => setError(e.message));
  }, [username]);
  useEffect(() => { setCard(null); load(); }, [load]);

  const act = async (fn, args, text) => {
    try {
      const r = await call(fn, args);
      setMsg({ text: typeof text === "function" ? text(r) : text, kind: "ok" });
    } catch (e) { setMsg({ text: e.message }); }
    load();
    refreshAlerts();
  };

  if (error) return <div className="panel"><p className="msg error">{error}</p><Link to="/friends">Find players</Link></div>;
  if (!card) return <p className="empty">Loading…</p>;
  if (card.is_me) return <Navigate to="/profile" replace />;

  return (
    <div className="grid main-side">
      <section className="panel">
        <div className="profile-head">
          <Avatar name={card.name} avatar={card.avatar} username={card.username} size="big" />
          <div>
            <h1>{card.name}</h1>
            <span className="handle">@{card.username}</span> {card.is_friend && <span className="badge friend">Friend</span>} <DeepBadge card={card} />
            {card.bio && <p className="bio">{card.bio}</p>}
          </div>
          <div className="actions">
            {card.is_friend ? <Challenge username={card.username} /> : (
              <button className="btn" onClick={() => act("send_friend_request", { target: card.username },
                r => ({ sent: "Friend request sent.", accepted: "You're friends now.", "already sent": "Request already sent. Waiting for an answer." }[r] || r))}>
                <UserPlus />Add friend
              </button>
            )}
          </div>
        </div>
        <div style={{ marginTop: 12 }}><Msg msg={msg} /></div>
        <CardStats card={card} />
        {card.is_friend && (
          <div className="panel-foot">
            <button className="link danger" onClick={() => { if (confirm(`Remove @${card.username} from your friends?`)) act("remove_friend", { target: card.username }, "Removed from your friends."); }}>Remove friend</button>
          </div>
        )}
      </section>
      <section className="panel">
        <div className="panel-head"><div><h2>Achievements</h2><p>{card.is_friend ? `${earnedCount(card)} of 15 earned` : "Visible to friends"}</p></div></div>
        {card.is_friend ? <Achievements card={card} /> : <p className="empty"><Lock size={14} /> Become friends with {card.name} to see their achievements.</p>}
      </section>
    </div>
  );
}

/** "Deep diver": shown on the cards of premium players (to themselves and their friends). */
export function DeepBadge({ card }) {
  const deep = useDeep(card && (card.is_me || card.is_friend) ? card.username : null);
  return deep ? <span className="badge deep" title="A FOCUS Premium member exploring The Deep">Deep diver</span> : null;
}
