/* The frame around every signed-in page: a sidebar menu, your login and profile, and the player ID prompt.
   Pages get { profile, reload, refreshAlerts } with useOutletContext(). Students still waiting for a parent only see Home. */
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Crown, LayoutDashboard, LogOut, Play, Swords, Trophy, User, Users, Waves } from "lucide-react";
import { db, ready } from "../lib/supabase.js";
import { friendly } from "../lib/util.js";
import { call } from "../lib/social.js";
import { usePlan } from "../lib/billing.js";
import { Msg, NotConnected, useAction } from "./ui.jsx";
import { Who } from "./PlayerCard.jsx";
import { SideSea } from "./Island.jsx";

export default function Portal() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);
  const [alerts, setAlerts] = useState({ friends: 0, battles: 0 });
  const [plan, reloadPlan] = usePlan();

  const load = useCallback(async () => {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return navigate("/auth", { replace: true });
    const { data, error: e } = await db.from("profiles").select("*").eq("id", session.user.id).single();
    if (e || !data) return setError(friendly(e || "Your profile is missing."));
    if (data.role === "parent") return navigate("/parent", { replace: true });   // parents manage requests there
    setProfile(data);
    // Counts in the menu: friend requests and challenges waiting for you
    if ("username" in data) {
      const [f, b] = await Promise.all([db.rpc("my_friends"), db.rpc("my_battles")]);
      setAlerts({
        friends: (f.data || []).filter(r => r.relation === "incoming").length,
        battles: (b.data || []).filter(r => r.status === "pending" && !r.i_challenged).length,
      });
    }
  }, [navigate]);

  useEffect(() => {
    if (!ready) return;
    load();
    const again = () => { if (!document.hidden) load(); };   // e.g. a parent approved meanwhile
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [load]);

  const logout = async () => { await db.auth.signOut(); navigate("/", { replace: true }); };
  const waiting = profile && profile.is_minor && profile.consent_status !== "approved";
  if (waiting && pathname !== "/home") return <Navigate to="/home" replace />;
  const social = profile && !waiting && "username" in profile;   // false until schema_3_social.sql has run
  const premium = !!(plan && plan.is_premium);
  const link = (to, Icon, label, count, extra = "") => (
    <NavLink to={to} className={({ isActive }) => `side-link ${extra}${isActive ? " on" : ""}`} title={label}>
      <Icon /><span className="label">{label}</span>{count > 0 && <span className="count">{count}</span>}
    </NavLink>
  );

  return (
    <div className="shell">
      <aside className="side">
        <Link className="logo" to="/home">FOCUS<span>.</span></Link>
        {profile && !waiting && (
          <nav className="side-nav">
            {link("/home", LayoutDashboard, "Overview")}
            {social && link("/profile", User, "Profile")}
            {social && link("/friends", Users, "Friends", alerts.friends)}
            {social && link("/battles", Swords, "Battles", alerts.battles)}
            {link("/leaderboard", Trophy, "Leaderboard")}
            {link("/premium", Crown, premium ? "Premium" : "Get Premium", 0, "gold-link")}
          </nav>
        )}
        {profile && !waiting && <a className="btn play" href="/island/?webcam=1"><Play /><span className="label">Start studying</span></a>}
        {profile && !waiting && premium && <a className="btn deep-btn" href="/island/?webcam=1&world=deep"><Waves /><span className="label">Dive into The Deep</span></a>}
        <SideSea />
        {profile && (
          <div className="side-user">
            <Who row={{ name: profile.display_name || "You", avatar: profile.avatar, username: profile.username }} />
            <button className="icon-btn" onClick={logout} title="Log out" aria-label="Log out"><LogOut /></button>
          </div>
        )}
      </aside>
      <main className="content">
        {!ready && <div className="panel"><NotConnected /></div>}
        {error && <div className="panel"><p className="msg error">{error}</p></div>}
        {ready && !profile && !error && <p className="empty">Loading your account…</p>}
        {social && profile.username === null && <PickId onDone={load} />}
        {profile && <Outlet context={{ profile, reload: load, refreshAlerts: load, plan, reloadPlan }} />}
      </main>
    </div>
  );
}

/** Asks once for a player ID: what friends search for, and the address of your player card. */
export function PickId({ onDone, current = "", compact }) {
  const [name, setName] = useState(current);
  const [msg, setMsg] = useState(null);
  const [run, busy] = useAction();
  const save = e => run(async () => {
    e.preventDefault();
    try {
      const id = await call("set_username", { name });
      setMsg({ text: `Your player ID is now @${id}`, kind: "ok" });
      onDone && onDone();
    } catch (err) { setMsg({ text: err.message }); }
  });
  return (
    <form className={compact ? "" : "panel pick-id"} onSubmit={save}>
      {!compact && <div className="panel-head"><div><h2>Choose your player ID</h2><p>Friends find you by it, and it's the address of your player card. 3–20 letters, numbers or _.</p></div></div>}
      <div className="inline-form">
        <span className="prefix">@</span>
        <input value={name} maxLength={20} placeholder="e.g. pranav_07" autoComplete="off" aria-label="Player ID"
          onChange={e => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} />
        <button className="btn" disabled={busy || name.length < 3 || name === current}>{busy ? "Saving…" : "Save"}</button>
      </div>
      <Msg msg={msg} />
    </form>
  );
}
