/* Premium: The Deep. What it is, Free vs Premium, the price, buying (adults) or asking a parent (under 18),
   and managing a running subscription. Payments go through Razorpay (src/lib/billing.js + supabase/functions). */
import { useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { Anchor, BookOpen, Check, Crown, Gem, Lock, Minus, ShieldCheck, Sparkles, Waves } from "lucide-react";
import { PRICE, buyPremium, cancelPremium, longDate, usePlan } from "../lib/billing.js";
import { Msg } from "../components/ui.jsx";

const ZONES = [
  ["Sunlit Reefs", "0–30 m", "Great Barrier Reef, Raja Ampat, Tubbataha"],
  ["Indian Ocean", "0–30 m", "Andamans, Maldives mantas, Netrani, sunken Dwarka"],
  ["Red Sea Secrets", "0–60 m", "The Thistlegorm wreck, Dahab's Blue Hole, Cleopatra's palace"],
  ["Atlantic Giants", "0–120 m", "Sperm whales, the Sargasso Sea, Belize's Great Blue Hole"],
  ["Pacific Wild", "0–30 m", "Galápagos hammerheads, giant mantas, kelp forests"],
  ["The Twilight Zone", "200–1,000 m", "Giant squid, barreleye fish, glowing lanternfish"],
  ["The Midnight Zone", "1,000–4,000 m", "Black smokers, anglerfish, the Titanic"],
  ["The Abyss", "800–8,400 m", "Lost City vents, sea pigs, glass sponges"],
  ["The Hadal Trenches", "6,000–10,935 m", "Kermadec and the Challenger Deep"],
];
const ROWS = [
  ["The island: 65 levels around the world", true, true],
  ["Webcam focus coach, streaks, friends, battles, leaderboards", true, true],
  ["The Deep: 40 dives to real places under the sea", false, true],
  ["9 submarines, from a rusty old submarine to your own nuclear submarine", false, true],
  ["Ocean log: 70+ creatures and finds, each with a true fact", false, true],
  ["Deep diver badge on your profile", false, true],
  ["New seas as they're added", false, true],
];

export default function Premium() {
  const { profile, reloadPlan } = useOutletContext();
  const [plan, reloadOwn] = usePlan();
  const reload = () => { reloadOwn(); if (reloadPlan) reloadPlan(); };   // this page and the menu
  const [params] = useSearchParams();
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const buy = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const done = await buyPremium({ name: profile.display_name });
      if (done) { setMsg({ text: "Welcome to The Deep! Your premium is active.", kind: "ok" }); reload(); }
    } catch (e) { setMsg({ text: e.message }); }
    setBusy(false);
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await cancelPremium();
      setMsg({ text: `Cancelled. You keep The Deep until ${longDate(plan.premium_until)}, and you won't be charged again.`, kind: "ok" });
      setConfirmCancel(false);
      reload();
    } catch (e) { setMsg({ text: e.message }); }
    setBusy(false);
  };

  const premium = plan && plan.is_premium;
  const minor = plan ? plan.is_minor : profile.is_minor;
  const running = plan && ["active", "authenticated", "pending"].includes(plan.sub_status) && !plan.cancel_at_end;

  const cta = !plan ? null : premium ? (
    <a className="btn gold big" href="/island/?webcam=1&world=deep"><Waves />Dive into The Deep</a>
  ) : minor ? (
    <a className="btn gold big" href="#parent"><Crown />Ask a parent</a>
  ) : (
    <button className="btn gold big" disabled={busy || plan.missing} onClick={buy}><Crown />{busy ? "Opening payment…" : `Start The Deep · ₹${PRICE}/month`}</button>
  );

  return (
    <div className="premium">
      {params.get("from") === "deep" && !premium && <p className="notice"><Lock /> The Deep is for Premium members. Here's what's waiting for you.</p>}

      <section className="deep-hero">
        <div className="deep-hero-text">
          <span className="crown-chip"><Crown /> FOCUS Premium</span>
          <h1>The Deep</h1>
          <p className="lead">Your island has a secret. Under the lagoon lies a whole ocean: <b>40 dives</b> to real places, from
            sunlit coral reefs to the wreck of the Titanic and the bottom of the Mariana Trench. Every focused minute takes you deeper.</p>
          {cta}
          <Msg msg={msg} />
          {premium && <p className="fine">Premium until {longDate(plan.premium_until)}{plan.cancel_at_end ? " · won't renew" : running ? " · renews monthly" : ""}</p>}
          {!premium && !minor && <p className="fine">UPI Autopay or card, through Razorpay · cancel any time</p>}
          {plan && plan.missing && <p className="fine warn">Premium isn't switched on yet: run supabase/schema_4_premium.sql.</p>}
        </div>
        <DeepArt />
      </section>

      <section className="zones">
        <h2>Nine zones, deeper and deeper</h2>
        <ol>
          {ZONES.map(([name, band, where], i) => (
            <li key={name} style={{ "--d": i / (ZONES.length - 1) }}>
              <span className="z-depth">{band}</span>
              <b>{name}</b>
              <small>{where}</small>
            </li>
          ))}
        </ol>
      </section>

      <section className="perks">
        <Perk icon={Anchor} title="40 real dive sites">Coral reefs, wrecks, sunken cities, kelp forests, glowing vents and ocean trenches, on a real world map.</Perk>
        <Perk icon={Gem} title="9 submarines">Start with an old, broken submarine found below your island. Build a mini sub, a glass-dome sub, a diesel-electric sub with a periscope, and finally your own nuclear submarine.</Perk>
        <Perk icon={BookOpen} title="Learn while you study">Every creature and find comes with a true fact. Did you know an octopus has three hearts?</Perk>
        <Perk icon={Sparkles} title="Made to feel special">Its own dark-sea look, light rays, bioluminescence, and a Deep diver badge friends can see.</Perk>
      </section>

      <section className="compare panel">
        <div className="panel-head"><div><h2>Free and Premium</h2><p>Everything free stays free. Premium adds a whole new world.</p></div></div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th /><th className="c">Free</th><th className="c gold-th">Premium</th></tr></thead>
            <tbody>
              {ROWS.map(([what, free, pro]) => (
                <tr key={what}>
                  <td>{what}</td>
                  <td className="c">{free ? <Check className="yes" /> : <Minus className="no" />}</td>
                  <td className="c">{pro ? <Check className="yes gold" /> : <Minus className="no" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid two">
        <section className="price panel">
          <span className="crown-chip"><Crown /> Premium</span>
          <p className="amount">₹{PRICE}<small>/month</small></p>
          <p className="per-day">Less than ₹7 a day</p>
          <ul>
            <li><Check /> The Deep and everything that comes to it</li>
            <li><Check /> Renews monthly with UPI Autopay or card</li>
            <li><Check /> Cancel any time on this page; you keep it to the end of the paid month</li>
            <li><ShieldCheck /> Payments by Razorpay. We never see your card or UPI PIN</li>
          </ul>
          {!premium && !minor && plan && <button className="btn gold wide" disabled={busy || plan.missing} onClick={buy}><Crown />{busy ? "Opening payment…" : "Get Premium"}</button>}
          {premium && <a className="btn gold wide" href="/island/?webcam=1&world=deep"><Waves />Dive now</a>}
        </section>

        {minor && !premium ? (
          <section className="panel" id="parent">
            <div className="panel-head"><div><h2>Under 18? A parent buys it</h2><p>Only an adult can agree to a monthly payment.</p></div></div>
            <ol className="steps">
              <li>Show this page to your parent or guardian.</li>
              <li>They open the <b>parent page</b> (<Link to="/parent">{window.location.host}/parent</Link>) and sign in with their email: the one you gave when you signed up.</li>
              <li>Next to your name they press <b>Get Premium</b>. The Deep opens for you straight away.</li>
            </ol>
            <button className="btn ghost" onClick={() => navigator.clipboard && navigator.clipboard.writeText(`${window.location.origin}/parent`).then(() => setMsg({ text: "Link copied. Send it to your parent.", kind: "ok" }))}>Copy the parent page link</button>
          </section>
        ) : (
          <section className="panel">
            <div className="panel-head"><div><h2>{premium ? "Your subscription" : "Questions"}</h2></div></div>
            {premium ? (
              <>
                <p>Premium until <b>{longDate(plan.premium_until)}</b>. {plan.cancel_at_end ? "It won't renew." : running ? "It renews every month." : ""}</p>
                {running && !confirmCancel && <button className="btn ghost" onClick={() => setConfirmCancel(true)}>Cancel premium</button>}
                {confirmCancel && (
                  <div className="confirm">
                    <p>Cancel? You keep The Deep until {longDate(plan.premium_until)} and won't be charged again. Your dives stay saved if you come back.</p>
                    <button className="btn red" disabled={busy} onClick={cancel}>{busy ? "Cancelling…" : "Yes, cancel"}</button>
                    <button className="btn ghost" onClick={() => setConfirmCancel(false)}>Keep it</button>
                  </div>
                )}
              </>
            ) : <Faq />}
          </section>
        )}
      </div>
      {(premium || minor) && <section className="panel" style={{ marginTop: 16 }}><div className="panel-head"><div><h2>Questions</h2></div></div><Faq /></section>}
    </div>
  );
}

function Perk({ icon: Icon, title, children }) {
  return <div className="perk"><span className="perk-icon"><Icon /></span><b>{title}</b><p>{children}</p></div>;
}

function Faq() {
  const items = [
    ["What happens to my island?", "Nothing changes. The island stays free, and your study time counts for your streak and the leaderboard in both worlds. You choose which world to play each session."],
    ["Does it renew by itself?", "Yes, once a month, until you cancel. Razorpay tells the payer before each charge. Cancel on this page any time."],
    ["If I cancel, do I lose my dives?", "No. Your dives stay saved. The Deep locks at the end of the month you paid for, and opens again right where you left off if you come back."],
    ["Can I win money or prizes?", "No. Premium buys a new world to play and learn in. FOCUS has no paid contests and no cash prizes."],
  ];
  return <dl className="faq">{items.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>;
}

/** The hero picture: a submarine with its headlight on, a glowing jellyfish, bubbles and a depth gauge. */
function DeepArt() {
  return (
    <div className="deep-art" aria-hidden="true">
      <div className="ray r1" /><div className="ray r2" />
      {Array.from({ length: 14 }, (_, i) => <span key={i} className="bub" style={{ left: `${8 + (i * 37) % 84}%`, animationDelay: `${(i * 0.7) % 6}s`, animationDuration: `${5 + (i % 4)}s` }} />)}
      {Array.from({ length: 22 }, (_, i) => <span key={`g${i}`} className="glint" style={{ left: `${(i * 53) % 100}%`, top: `${30 + (i * 29) % 65}%`, animationDelay: `${(i * 0.37) % 3}s` }} />)}
      <svg className="jelly" viewBox="0 0 60 90"><path d="M5 30 Q30 -5 55 30 Q50 34 45 30 Q40 35 35 30 Q30 35 25 30 Q20 35 15 30 Q10 34 5 30Z" fill="#c77dff" opacity=".85" />
        {[12, 20, 28, 36, 44].map(x => <path key={x} d={`M${x} 32 q4 14 -2 26 q-5 12 2 26`} stroke="#c77dff" strokeWidth="2" fill="none" opacity=".7" />)}</svg>
      <svg className="sub" viewBox="0 0 220 110">
        <defs><linearGradient id="beam" x1="0" x2="1"><stop offset="0" stopColor="#fff3c4" stopOpacity=".55" /><stop offset="1" stopColor="#fff3c4" stopOpacity="0" /></linearGradient></defs>
        <path d="M168 58 L220 30 L220 100 Z" fill="url(#beam)" />
        <rect x="40" y="38" width="120" height="44" rx="22" fill="#ffd23f" />
        <rect x="88" y="22" width="34" height="22" rx="8" fill="#ffd23f" />
        <circle cx="150" cy="58" r="12" fill="#9fe3ff" stroke="#e0a800" strokeWidth="4" />
        <circle cx="100" cy="60" r="7" fill="#9fe3ff" /><circle cx="78" cy="60" r="7" fill="#9fe3ff" />
        <rect x="22" y="52" width="20" height="14" rx="4" fill="#3d4f63" />
        <g className="prop"><rect x="14" y="44" width="5" height="30" rx="2" fill="#3d4f63" /></g>
        <circle cx="166" cy="66" r="3.5" fill="#fff3c4" />
      </svg>
      <div className="gauge">{["0 m", "200 m", "1,000 m", "4,000 m", "10,935 m"].map(d => <span key={d}>{d}</span>)}</div>
    </div>
  );
}
