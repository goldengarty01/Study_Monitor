/* Your profile: how others see you, your achievements, and editing your name, color, bio and player ID. */
import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { User } from "lucide-react";
import { db } from "../lib/supabase.js";
import { friendly } from "../lib/util.js";
import { AVATAR_COLORS, call } from "../lib/social.js";
import { Msg, useAction } from "../components/ui.jsx";
import { PickId } from "../components/Portal.jsx";
import { Achievements, Avatar, PageHead, earnedCount } from "../components/PlayerCard.jsx";
import { CardStats, DeepBadge } from "./Player.jsx";

export default function Profile() {
  const { profile, reload } = useOutletContext();
  const [name, setName] = useState(profile.display_name || "");
  const [avatar, setAvatar] = useState(AVATAR_COLORS[profile.avatar] ? profile.avatar : "blue");
  const [bio, setBio] = useState(profile.bio || "");
  const [msg, setMsg] = useState(null);
  const [card, setCard] = useState(null);
  const [run, busy] = useAction();

  useEffect(() => {
    if (!profile.username) return;
    call("player_card", { target: profile.username }).then(d => setCard(d && d[0]), e => setMsg({ text: e.message }));
  }, [profile]);

  const save = e => run(async () => {
    e.preventDefault();
    const clean = name.trim();
    if (clean.length < 2) return setMsg({ text: "Please enter your name." });
    const { error } = await db.from("profiles").update({ display_name: clean, avatar, bio: bio.trim() || null }).eq("id", profile.id);
    if (error) return setMsg({ text: friendly(error) });
    setMsg({ text: "Profile saved.", kind: "ok" });
    reload();
  });

  return (
    <>
      <PageHead icon={User} title="Profile" sub="Friends see your full name, bio, streak and achievements. Other players only see your player ID, level and boat." />
      <div className="grid main-side">
        <div>
          <section className="panel" style={{ marginBottom: 16 }}>
            <div className="profile-head">
              <Avatar name={name || profile.display_name} avatar={avatar} username={profile.username} size="big" />
              <div>
                <h1>{name || profile.display_name}</h1>
                <span className="handle">{profile.username ? `@${profile.username}` : "No player ID yet"}</span> {card && <DeepBadge card={card} />}
                {bio && <p className="bio">{bio}</p>}
              </div>
            </div>
            {card && <CardStats card={card} />}
          </section>
          {card && (
            <section className="panel">
              <div className="panel-head"><div><h2>Achievements</h2><p>{earnedCount(card)} of 15 earned</p></div></div>
              <Achievements card={card} />
            </section>
          )}
        </div>

        <div>
          <form className="panel" onSubmit={save} style={{ marginBottom: 16 }}>
            <div className="panel-head"><div><h2>Edit profile</h2></div></div>
            <label className="field">Full name
              <input value={name} maxLength={60} onChange={e => setName(e.target.value)} />
            </label>
            <div className="field">Avatar color
              <div className="swatches">
                {Object.entries(AVATAR_COLORS).map(([k, c]) => (
                  <button type="button" key={k} className={k === avatar ? "on" : ""} style={{ background: c }} onClick={() => setAvatar(k)} aria-label={k} title={k} />
                ))}
              </div>
            </div>
            <label className="field">Bio <small>{bio.length} / 160 · visible to friends</small>
              <textarea value={bio} maxLength={160} rows={3} placeholder="e.g. Class 12, preparing for JEE." onChange={e => setBio(e.target.value)} />
            </label>
            <Msg msg={msg} />
            <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
          </form>

          <section className="panel">
            <div className="panel-head"><div><h2>Player ID</h2><p>Friends search for it. If you change it, your old ID becomes free for others.</p></div></div>
            <PickId compact current={profile.username || ""} onDone={reload} />
          </section>
        </div>
      </div>
    </>
  );
}
