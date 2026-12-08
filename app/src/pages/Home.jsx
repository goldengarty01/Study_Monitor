/* Overview: your numbers (streak, today, this week, total), daily focus chart, activity calendar, voyage,
   next achievements, battles and friends. Students waiting for a parent see the consent status instead. */
import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Bell, CalendarDays, Clock, Crown, Flame, Play, Target, TrendingDown, TrendingUp, Waves } from "lucide-react";
import { askParent, db } from "../lib/supabase.js";
import { friendly, hoursMinutes } from "../lib/util.js";
import { GOAL, TOTAL_LEVELS, addDays, badges, bestStreak, call, indiaToday, useHistory } from "../lib/social.js";
import { Msg, useAction } from "../components/ui.jsx";
import { DailyBars, ActivityCalendar } from "../components/Charts.jsx";
import { Duel, Kpi, Meter, PageHead, Who } from "../components/PlayerCard.jsx";
import { CountUp, IslandBanner, Sparkle, VoyageTrack } from "../components/Island.jsx";

export default function Home() {
  const { profile } = useOutletContext();
  const waiting = profile.is_minor && profile.consent_status !== "approved";
  return waiting ? <Consent profile={profile} /> : <Dashboard profile={profile} social={"username" in profile} />;
}

function Consent({ profile }) {
  const [msg, setMsg] = useState(null);
  const [run, busy] = useAction();

  // Confirmed by clicking the email link (not the code)? Then nobody has asked the parent yet: do it now, once.
  useEffect(() => {
    if (profile.consent_status !== "pending") return;
    const sent = sessionStorage.getItem("focus-parent-mail");
    sessionStorage.removeItem("focus-parent-mail");
    if (sent === "failed") setMsg({ text: "We couldn't email your parent just now. Press the button to try again." });
    const asked = `focus-asked-${profile.parent_email}`;
    if (localStorage.getItem(asked)) return;
    localStorage.setItem(asked, "1");   // mark first, so a second page load can't send it twice
    askParent(profile.parent_email).then(({ error }) => {
      if (error) {
        localStorage.removeItem(asked);
        setMsg({ text: "We couldn't email your parent just now. Press the button to try again." });
      }
    });
  }, [profile]);

  return (
    <>
      <PageHead title={`Welcome, ${profile.display_name || "there"}`} sub="One step left before you can start." />
      <div className="panel" style={{ maxWidth: 640 }}>
        <p className="msg warn">
          {profile.consent_status === "declined"
            ? <>Your parent (<b>{profile.parent_email}</b>) declined this account. Talk to them; they can still change their mind on the parent page.</>
            : <>Because you're under 18, a parent needs to approve your account. We emailed <b>{profile.parent_email}</b>. They click the link (or enter the code) and approve.</>}
        </p>
        <Msg msg={msg} />
        <button className="btn" disabled={busy} onClick={() => run(async () => {
          const { error: e } = await askParent(profile.parent_email);
          setMsg(e ? { text: friendly(e) } : { text: `Sent again to ${profile.parent_email}. Ask them to check their inbox (and spam).`, kind: "ok" });
        })}>{busy ? "Sending…" : "Email my parent again"}</button>
      </div>
    </>
  );
}

const hello = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const RANGES = [[7, "7 days"], [30, "30 days"], [90, "90 days"]];

/** The Deep: a teaser for free players, your dive for members. */
function DeepCard({ plan }) {
  const [dive, setDive] = useState(null);
  useEffect(() => {
    if (plan && plan.is_premium) db.from("deep_saves").select("level, level_title, sub, levels_done").maybeSingle().then(({ data }) => setDive(data || {}));
  }, [plan]);
  if (!plan || plan.missing) return null;
  if (!plan.is_premium) {
    return (
      <Link to="/premium" className="deep-teaser">
        <span className="dt-icon"><Crown /></span>
        <span><b>The Deep</b> · 40 dives under the sea, from coral reefs to the Titanic and the Mariana Trench.</span>
        <span className="dt-go">Discover Premium →</span>
      </Link>
    );
  }
  return (
    <a href="/island/?webcam=1&world=deep" className="deep-teaser member">
      <span className="dt-icon"><Waves /></span>
      <span><b>The Deep</b> · {dive && dive.level ? `Dive ${dive.level} of 40${dive.level_title ? `: ${dive.level_title}` : ""}${dive.sub ? ` · ${dive.sub}` : ""}` : "An old submarine is waiting below your island."}</span>
      <span className="dt-go">Dive →</span>
    </a>
  );
}

function Dashboard({ profile, social }) {
  const { plan } = useOutletContext();
  const history = useHistory(53 * 7 + 6);
  const [range, setRange] = useState(30);
  const [stats, setStats] = useState(null);
  const [card, setCard] = useState(null);
  const [save, setSave] = useState(null);
  const [battles, setBattles] = useState(null);
  const [friends, setFriends] = useState(null);
  const [todo, setTodo] = useState({ requests: 0, challenges: 0 });

  useEffect(() => {
    db.rpc("my_stats").then(({ data }) => setStats(data && data[0]));
    if (!social) return;
    db.from("game_saves").select("level, level_title, boat, levels_done").maybeSingle().then(({ data }) => setSave(data));
    if (profile.username) call("player_card", { target: profile.username }).then(d => setCard(d && d[0]), () => {});
    db.rpc("my_battles").then(({ data }) => {
      setBattles((data || []).filter(b => b.status === "active"));
      setTodo(t => ({ ...t, challenges: (data || []).filter(b => b.status === "pending" && !b.i_challenged).length }));
    });
    db.rpc("friends_board", { weeks_ago: 0 }).then(({ data }) => setFriends(data || []));
    db.rpc("my_friends").then(({ data }) => setTodo(t => ({ ...t, requests: (data || []).filter(r => r.relation === "incoming").length })));
  }, [social, profile.username]);

  const numbers = useMemo(() => {
    if (!history) return null;
    const today = indiaToday();
    const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const monday = addDays(today, -dow), lastMonday = addDays(monday, -7);
    const sum = (from, to) => history.filter(r => r.day >= from && r.day <= to).reduce((a, r) => a + r.minutes, 0);
    const last30 = history.slice(-30);
    const studyDays = last30.filter(r => r.minutes > 0);
    return {
      lastWeek: sum(lastMonday, addDays(lastMonday, 6)),
      lastWeekSoFar: sum(lastMonday, addDays(lastMonday, dow)),
      best: bestStreak(history),
      goalDays: last30.filter(r => r.minutes >= GOAL).length,
      avg: studyDays.length ? Math.round(studyDays.reduce((a, r) => a + r.minutes, 0) / studyDays.length) : 0,
      total: history.reduce((a, r) => a + r.minutes, 0),
    };
  }, [history]);

  const today = stats ? stats.today_minutes : 0;
  const week = stats ? stats.week_minutes : 0;
  const total = card ? card.total_minutes : numbers ? numbers.total : 0;
  const change = numbers && numbers.lastWeekSoFar ? Math.round(((week - numbers.lastWeekSoFar) / numbers.lastWeekSoFar) * 100) : null;
  const next = card ? badges(card).filter(b => !b.got).sort((a, b) => b.have / b.need - a.have / a.need).slice(0, 3) : [];
  const rows = history ? history.slice(-range) : null;
  const v = { ...(save || {}), ...(card || {}) };   // your level and boat (from the save until you have a player card)
  const rangeRows = rows || [];

  return (
    <>
      <IslandBanner>
        <h1>{hello()}, {(profile.display_name || "sailor").split(" ")[0]}!</h1>
        <p>
          {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })} ·{" "}
          {!stats ? "Loading your day…" : today >= GOAL ? "Today's goal is done. Great sailing!"
            : stats.streak > 0 ? `${GOAL - today} more minutes today keeps your ${stats.streak}-day streak alive.`
              : `Study ${GOAL} minutes today to start a streak.`}
        </p>
        <a className="btn go" href="/island/?webcam=1"><Play />{today > 0 ? "Keep studying" : "Start studying"}</a>
      </IslandBanner>

      {(todo.requests > 0 || todo.challenges > 0) && (
        <div className="notice">
          <Bell />
          {[todo.requests && `${todo.requests} friend request${todo.requests > 1 ? "s" : ""}`, todo.challenges && `${todo.challenges} battle challenge${todo.challenges > 1 ? "s" : ""}`].filter(Boolean).join(" and ")} waiting for you
          <Link to={todo.requests ? "/friends" : "/battles"}>Review</Link>
        </div>
      )}

      <DeepCard plan={plan} />

      <div className="grid kpis">
        <Kpi icon={Flame} tone="coral" className={stats && stats.streak > 0 ? "flame-on" : ""} label="Current streak" value={stats ? <CountUp value={stats.streak} /> : "–"} unit={stats && stats.streak === 1 ? "day" : "days"}
          note={numbers ? `Best in the past year: ${Math.max(numbers.best, stats ? stats.streak : 0)} days` : " "} />
        <Kpi icon={Target} tone="palm" label="Today" value={<CountUp value={today} />} unit={`/ ${GOAL} min`}
          note={today >= GOAL ? "Daily goal met" : `${GOAL - today} min to keep your streak`}>
          <Meter value={today} max={GOAL} done={today >= GOAL} />
          {today >= GOAL && <Sparkle />}
        </Kpi>
        <Kpi icon={CalendarDays} tone="sea" label="This week" value={hoursMinutes(week)}
          note={<>
            {change != null && <span className={`delta ${change >= 0 ? "up" : "down"}`}>{change >= 0 ? <TrendingUp /> : <TrendingDown />}{Math.abs(change)}%</span>}
            {change != null ? " vs. last week so far" : numbers ? `Last week: ${hoursMinutes(numbers.lastWeek)}` : ""}
            {stats && stats.week_rank ? ` · rank #${stats.week_rank}` : ""}
          </>} />
        <Kpi icon={Clock} tone="sun" label="Total study time" value={<CountUp value={Math.floor(total / 60)} />} unit={`h ${total % 60} m`}
          note={numbers ? `Average ${hoursMinutes(numbers.avg)} on days you studied (30 days)` : " "} />
      </div>

      <div className="grid main-side">
        <section className="panel">
          <div className="panel-head">
            <div><h2>Daily focus time</h2><p>Focused minutes counted by the webcam coach, per day (India time)</p></div>
            <div className="seg">{RANGES.map(([n, l]) => <button key={n} className={range === n ? "on" : ""} onClick={() => setRange(n)}>{l}</button>)}</div>
          </div>
          <DailyBars rows={rows} />
          <div className="panel-foot">
            Goal met on <b>{rangeRows.filter(r => r.minutes >= GOAL).length}</b> of {range} days ·
            Total <b>{hoursMinutes(rangeRows.reduce((a, r) => a + r.minutes, 0))}</b> ·
            Best day <b>{hoursMinutes(Math.max(0, ...rangeRows.map(r => r.minutes)))}</b>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><div><h2>Your voyage</h2><p>Progress in the island game</p></div><a className="btn small ghost" href="/island/?webcam=1">Continue</a></div>
          <p className="voyage-title">Level {v.level || 1}{v.level_title ? ` · ${v.level_title}` : ""}</p>
          <p className="voyage-meta">{v.levels_done || 0} of {TOTAL_LEVELS} levels finished</p>
          <VoyageTrack done={v.levels_done || 0} total={TOTAL_LEVELS} />
          <div className="facts">
            <div className="fact"><span>Boat</span><b>{v.boat || "Broken boat"}</b></div>
            <div className="fact"><span>Levels left</span><b>{TOTAL_LEVELS - (v.levels_done || 0)}</b></div>
            <div className="fact"><span>Badges</span><b>{card ? badges(card).filter(b => b.got).length : 0} / {badges({}).length}</b></div>
          </div>
          {next.length > 0 && (
            <>
              <h3 style={{ fontSize: 13, margin: "18px 0 8px", color: "var(--ink-soft)" }}>Closest achievements</h3>
              {next.map(b => (
                <div key={b.name} style={{ marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><b>{b.name}</b><span className="num" style={{ color: "var(--muted)" }}>{b.have} / {b.need} {b.unit}</span></div>
                  <Meter value={b.have} max={b.need} />
                </div>
              ))}
            </>
          )}
        </section>
      </div>

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head"><div><h2>Activity</h2><p>Every day of the past months. Darker means more focused time. Hover a day for details.</p></div></div>
        <ActivityCalendar rows={history} />
      </section>

      {social && (
        <div className="grid two">
          <section className="panel">
            <div className="panel-head"><div><h2>Battles in progress</h2><p>You <Swatch c="--series-1" /> vs. your friend <Swatch c="--series-2" /></p></div><Link to="/battles">All battles</Link></div>
            {!battles ? <p className="empty">Loading…</p> : battles.length === 0 ? <p className="empty">No battles running. <Link to="/battles">Challenge a friend</Link></p> : (
              <div className="table-wrap"><table className="data"><tbody>
                {battles.map(b => (
                  <tr key={b.id}>
                    <td><Who row={b} sub={`${b.days}-day battle`} /></td>
                    <td><Duel mine={b.my_minutes} theirs={b.their_minutes} name={b.name} /></td>
                  </tr>
                ))}
              </tbody></table></div>
            )}
          </section>
          <section className="panel">
            <div className="panel-head"><div><h2>Friends this week</h2><p>Focused time since Monday</p></div><Link to="/leaderboard">Leaderboard</Link></div>
            {!friends ? <p className="empty">Loading…</p> : friends.length <= 1 ? <p className="empty">Add friends to compare your weeks. <Link to="/friends">Find friends</Link></p> : (
              <div className="table-wrap"><table className="data"><tbody>
                {friends.slice(0, 6).map(r => (
                  <tr key={r.username || r.name} className={r.is_me ? "me" : ""}>
                    <td className={`rank${r.place <= 2 ? " top" : ""}`}>{r.place <= 3 && r.minutes > 0 ? <span className={`medal m${r.place}`}>{r.place}</span> : `#${r.place}`}</td>
                    <td><Who row={{ ...r, name: r.is_me ? `${r.name} (you)` : r.name }} /></td>
                    <td className="r">{hoursMinutes(r.minutes)}</td>
                  </tr>
                ))}
              </tbody></table></div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

const Swatch = ({ c }) => <i style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: `var(${c})`, margin: "0 2px" }} />;
