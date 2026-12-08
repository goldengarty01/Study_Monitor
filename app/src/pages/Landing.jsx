/* The landing page is a dive: it starts in the sky above your island, and every scroll takes you deeper, from the
   sunlit surface to the deepest trench at the footer. A depth gauge counts the metres; each depth tells one part
   of the FOCUS story. All motion stops for people who prefer reduced motion. */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Anchor, ArrowDown, Camera, Crown, EyeOff, Flame, Footprints, Gamepad2, Heart, Lock, MonitorSmartphone, ShieldCheck,
  Smartphone, Sparkles, Swords, Trophy, Users, Waves,
} from "lucide-react";
import { db, ready } from "../lib/supabase.js";
import "../styles/landing.css";

// Where the page is (0..1 of the scroll) -> how deep you are
const DEPTH = [[0, 0], [0.14, 0], [0.3, 30], [0.48, 200], [0.64, 1000], [0.8, 4000], [1, 10935]];
const ZONES = [[0, "Above the sea"], [1, "Sunlit zone"], [200, "Twilight zone"], [1000, "Midnight zone"], [4000, "The abyss"], [6000, "The trenches"]];
function depthAt(p) {
  for (let i = 1; i < DEPTH.length; i++) {
    const [p0, d0] = DEPTH[i - 1], [p1, d1] = DEPTH[i];
    if (p <= p1) return d0 + (d1 - d0) * ((p - p0) / (p1 - p0 || 1));
  }
  return DEPTH[DEPTH.length - 1][1];
}

const BOATS = ["Broken boat", "Leaf-sail boat", "Raft", "Outrigger canoe", "Sailboat", "Fishing boat", "Schooner", "Steam launch",
  "Yacht", "Ferry", "Ocean liner", "Cruise ship", "Expedition ship", "Flagship"];
const PORTS = ["Nameless Island", "Tahiti", "Fiji", "Sydney", "Bali", "Singapore", "Mumbai", "Suez", "Barcelona", "Caribbean", "Panama", "Galápagos", "Home"];

export default function Landing() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [progress, setProgress] = useState(0);
  const root = useRef(null);

  useEffect(() => {
    if (ready) db.auth.getSession().then(({ data }) => setLoggedIn(!!data.session));
  }, []);

  // how far down the page you are
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, []);

  // things fade and rise into view as you reach them
  useEffect(() => {
    const items = root.current.querySelectorAll("[data-reveal]");
    const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    items.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);

  const depth = Math.round(depthAt(progress));
  const zone = ZONES.reduce((z, [d, name]) => (depth >= d ? name : z), ZONES[0][1]);
  const dark = progress > 0.4;
  const start = loggedIn ? "/home" : "/auth?mode=signup";

  return (
    <div className="lp" ref={root}>
      <header className={`lp-nav${progress > 0.01 ? " solid" : ""}${dark ? " dark" : ""}`}>
        <Link className="lp-logo" to="/">FOCUS<span>.</span></Link>
        <nav className="lp-links">
          <a href="#how">How it works</a>
          <a href="#coach">The coach</a>
          <a href="#journey">The journey</a>
          <a href="#deep">The Deep</a>
          <a href="#parents">Parents</a>
        </nav>
        <div className="lp-cta">
          {loggedIn
            ? <Link className="lp-btn primary" to="/home">Open my FOCUS</Link>
            : <><Link className="lp-btn ghost" to="/auth">Log in</Link><Link className="lp-btn primary" to="/auth?mode=signup">Start free</Link></>}
        </div>
      </header>

      {/* the depth gauge */}
      <aside className={`lp-gauge${progress > 0.1 ? " show" : ""}`} aria-hidden="true">
        <div className="g-track"><span style={{ height: `${progress * 100}%` }} /></div>
        <div className="g-read"><b>{depth.toLocaleString("en")} m</b><small>{zone}</small></div>
      </aside>

      {/* ============================================================ the sky: hero */}
      <section className="lp-hero">
        <div className="sky-art" aria-hidden="true">
          <span className="sun" />
          <span className="cloud c1" /><span className="cloud c2" /><span className="cloud c3" />
          <Island />
          <div className="sailboat"><Sailboat /></div>
        </div>
        <div className="hero-copy">
          <span className="eyebrow" data-reveal><Sparkles /> The focus coach for students</span>
          <h1 data-reveal>Study more.<br />Scroll less.<br /><em>Sail the world.</em></h1>
          <p className="lead" data-reveal>FOCUS turns your study time into an adventure. A webcam coach counts only the minutes you really
            focus, and every one of them rebuilds your boat and carries you further around the world.</p>
          <div className="hero-actions" data-reveal>
            <Link className="lp-btn primary big" to={start}>{loggedIn ? "Open my FOCUS" : "Start free"}</Link>
            <a className="lp-btn glass big" href="#how">See how it works</a>
          </div>
          <ul className="trust" data-reveal>
            <li><ShieldCheck /> Video never leaves your computer</li>
            <li><MonitorSmartphone /> The coach runs in your browser</li>
            <li><Heart /> Free to start</li>
          </ul>
        </div>
        <a className="dive-cue" href="#how"><span>Scroll to dive</span><ArrowDown /></a>
        <div className="waterline" aria-hidden="true">
          <svg viewBox="0 0 1440 120" preserveAspectRatio="none"><path className="w1" d="M0 60 C 240 20 480 100 720 60 S 1200 20 1440 60 V120 H0Z" />
            <path className="w2" d="M0 75 C 260 40 520 110 780 70 S 1240 40 1440 80 V120 H0Z" /></svg>
        </div>
      </section>

      {/* ============================================================ the surface: how it works */}
      <section className="lp-sec surface" id="how">
        <Bubbles n={10} />
        <div className="sec-head" data-reveal>
          <span className="kicker">How it works</span>
          <h2>Three steps. One habit.</h2>
          <p>No timers to cheat, no apps to juggle. Open FOCUS, study, and watch your world grow.</p>
        </div>
        <div className="steps">
          <Step n="1" icon={Camera} title="Turn on your camera">Allow your camera and share your screen. The picture is checked right in your browser, and a small Windows helper spots games and apps.</Step>
          <Step n="2" icon={Flame} title="Study for real">Only focused minutes count. Your daily goal is 30 minutes: hit it, and your streak grows.</Step>
          <Step n="3" icon={Waves} title="Your adventure grows">Every few focused minutes you find something new: driftwood, a map, a dolphin. Finish a level, sail to the next port.</Step>
        </div>
        <div className="mock-card" data-reveal aria-hidden="true">
          <div className="mc-row"><span className="mc-icon"><Waves /></span><div><small>At sea · Step 4 of 8</small><b>Driftwood</b><span>Firewood and spare planks</span></div></div>
          <div className="mc-bar"><span /></div>
          <div className="mc-foot"><span><b>14:00</b> of study left</span><span className="mc-chip">● Focused</span></div>
        </div>
      </section>

      {/* ============================================================ the reef: the coach */}
      <section className="lp-sec reef" id="coach">
        <div className="split">
          <div data-reveal>
            <span className="kicker">The focus coach</span>
            <h2>It notices. It never nags.</h2>
            <p>The coach watches for the four things that steal study time. A distraction adds two minutes to what you're
              working on. Nothing you've earned is ever taken away.</p>
            <div className="detect">
              <span><Smartphone /> Phone in your hand</span>
              <span><EyeOff /> Eyes closing</span>
              <span><Footprints /> Leaving your desk</span>
              <span><Gamepad2 /> Games, videos, social apps</span>
            </div>
          </div>
          <div className="cam-mock" data-reveal aria-hidden="true">
            <div className="cam-view">
              <FaceTracking />
              <span className="scan" />
              <span className="cam-chip"><i /> Focused</span>
              <span className="cam-rec">LIVE · on this device</span>
            </div>
            <div className="cam-lines">
              <span><b>Eyes</b><em className="ok">Open</em></span>
              <span><b>Phone</b><em className="ok">Not seen</em></span>
              <span><b>At the desk</b><em className="ok">Yes</em></span>
              <span><b>In front</b><em>Notes · study</em></span>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================ the twilight: the journey + friends */}
      <section className="lp-sec twilight" id="journey">
        <Glints n={18} />
        <div className="sec-head" data-reveal>
          <span className="kicker">The journey</span>
          <h2>65 levels. One trip around the world.</h2>
          <p>Wake up on a nameless island next to a wrecked boat. Fix her up, then sail port to port across 13 chapters,
            through Polynesia, Asia, Suez, the Mediterranean and the Caribbean, all the way home.</p>
        </div>
        <div className="route" data-reveal>
          {PORTS.map((p, i) => <span key={p} style={{ "--i": i }}><i />{p}</span>)}
        </div>
        <div className="ladder" data-reveal>
          <p>Every few levels, a shipyard builds you something better:</p>
          <div className="boats">{BOATS.map((b, i) => <span key={b} style={{ "--i": i }}>{b}</span>)}</div>
        </div>

        <div className="sec-head social" data-reveal>
          <span className="kicker">Better together</span>
          <h2>Bring your friends along.</h2>
        </div>
        <div className="cards4">
          <Card icon={Flame} title="Daily streaks" tone="coral">
            <div className="streak"><b>12</b><span>days in a row</span></div>
          </Card>
          <Card icon={Trophy} title="Weekly leaderboard" tone="sun">
            <ol className="mini-board"><li><i className="m1">1</i>Riya<span>9 h</span></li><li><i className="m2">2</i>You<span>8 h</span></li><li><i className="m3">3</i>Arjun<span>6 h</span></li></ol>
          </Card>
          <Card icon={Swords} title="Friendly battles" tone="sea">
            <div className="duel-mini"><span className="you" style={{ width: "78%" }}>You · 3 h 10</span><span className="them" style={{ width: "62%" }}>Riya · 2 h 30</span></div>
          </Card>
          <Card icon={Users} title="Player cards" tone="palm">
            <div className="pcard"><span className="av">AK</span><div><b>@aarav_k</b><small>Level 23 · Schooner · 7 badges</small></div></div>
          </Card>
        </div>
      </section>

      {/* ============================================================ the midnight zone: The Deep */}
      <section className="lp-sec midnight" id="deep">
        <Glints n={30} glow />
        <div className="deep-wrap">
          <div data-reveal>
            <span className="kicker gold"><Crown /> FOCUS Premium</span>
            <h2>And when you're ready… go deeper.</h2>
            <p>Your island has a secret. Under the lagoon lies a whole ocean: <b>40 dives</b> to real places, from coral
              reefs to the wreck of the Titanic and the bottom of the Mariana Trench. Build <b>9 submarines</b>, from a
              rusty old submarine to your own nuclear submarine, and meet 70+ real creatures, each with a true fact.</p>
            <div className="deep-facts">
              <span><b>40</b> dives</span><span><b>9</b> submarines</span><span><b>10,935 m</b> deepest dive</span>
            </div>
            <Link className="lp-btn gold big" to={loggedIn ? "/premium" : "/auth?mode=signup"}>Discover The Deep · ₹199/month</Link>
          </div>
          <div className="deep-visual" data-reveal aria-hidden="true">
            <div className="dz-head"><span>Zone</span><span>Depth</span></div>
            {[["Sunlit Reefs", 30], ["Red Sea Secrets", 60], ["Atlantic Giants", 120], ["The Twilight Zone", 1000],
              ["The Midnight Zone", 4000], ["The Abyss", 8400], ["The Hadal Trenches", 10935]].map(([z, d], i) => (
              <div className="dz-row" key={z} style={{ "--k": i / 6 }}>
                <span className="dz-name">{z}</span>
                <span className="dz-bar"><i style={{ width: `${Math.max(6, (Math.log10(d) / Math.log10(10935)) * 100)}%` }} /></span>
                <span className="dz-depth">{d.toLocaleString("en")} m</span>
              </div>
            ))}
            <div className="dz-foot"><Anchor /> 9 submarines, from a rusty old submarine to a nuclear submarine</div>
          </div>
        </div>
      </section>

      {/* ============================================================ the abyss: parents & privacy */}
      <section className="lp-sec abyss" id="parents">
        <Glints n={14} />
        <div className="sec-head" data-reveal>
          <span className="kicker">For students and parents</span>
          <h2>Safe by design.</h2>
          <p>FOCUS is made for students, many of them under 18. We built it so parents can say yes with confidence.</p>
        </div>
        <div className="safe">
          <Safe icon={Lock} title="Video stays on your computer">The camera picture is checked in your browser and never uploaded or recorded.</Safe>
          <Safe icon={ShieldCheck} title="Parents approve under-18s">A parent confirms by email before a student under 18 can play.</Safe>
          <Safe icon={Users} title="Friends see more, strangers less">Strangers only see a player ID and level. Names, streaks and badges are for friends.</Safe>
          <Safe icon={Heart} title="No ads. No money prizes.">Studying is the game. Premium adds a world to explore, never a way to win money.</Safe>
        </div>
      </section>

      {/* ============================================================ the trench: final call */}
      <section className="lp-sec trench">
        <Glints n={10} glow />
        <div className="final" data-reveal>
          <p className="depth-note">10,935 m · Challenger Deep</p>
          <h2>You made it to the bottom.<br />Now make it to the top of your class.</h2>
          <p>Your island, your boat and your first 30 focused minutes are waiting.</p>
          <div className="hero-actions center">
            <Link className="lp-btn primary big" to={start}>{loggedIn ? "Open my FOCUS" : "Start free"}</Link>
            {!loggedIn && <Link className="lp-btn glass big" to="/auth">I have an account</Link>}
          </div>
        </div>
        <footer className="lp-foot">
          <Link className="lp-logo" to="/">FOCUS<span>.</span></Link>
          <nav><Link to="/privacy">Privacy</Link><Link to="/parent">Parents</Link><Link to="/auth">Log in</Link><a href="#top" onClick={e => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Back to the surface ↑</a></nav>
        </footer>
      </section>
    </div>
  );
}

function Step({ n, icon: Icon, title, children }) {
  return (
    <div className="step" data-reveal style={{ "--d": `${n * 0.1}s` }}>
      <span className="step-n">{n}</span>
      <span className="step-icon"><Icon /></span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
function Card({ icon: Icon, title, tone, children }) {
  return <div className={`fcard ${tone}`} data-reveal><span className="fc-icon"><Icon /></span><h3>{title}</h3>{children}</div>;
}
function Safe({ icon: Icon, title, children }) {
  return <div className="safe-item" data-reveal><Icon /><h3>{title}</h3><p>{children}</p></div>;
}
function Bubbles({ n }) {
  return <div className="bubbles" aria-hidden="true">{Array.from({ length: n }, (_, i) => <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 1.3) % 9}s`, animationDuration: `${8 + (i % 5) * 2}s`, width: 6 + (i % 4) * 3, height: 6 + (i % 4) * 3 }} />)}</div>;
}
function Glints({ n, glow }) {
  return <div className={`glints${glow ? " glow" : ""}`} aria-hidden="true">{Array.from({ length: n }, (_, i) => <span key={i} style={{ left: `${(i * 53) % 100}%`, top: `${(i * 31) % 100}%`, animationDelay: `${(i * 0.41) % 4}s` }} />)}</div>;
}


/** A face as the coach sees it: tracking points, not a picture. */
function FaceTracking() {
  const pts = [];
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; pts.push([100 + Math.cos(a) * 34, 66 + Math.sin(a) * 42]); }
  const inner = [[86, 58], [114, 58], [80, 56], [92, 56], [108, 56], [120, 56], [100, 70], [96, 78], [104, 78], [88, 90], [100, 93], [112, 90], [100, 86]];
  return (
    <svg className="face" viewBox="0 0 200 150">
      <rect x="58" y="16" width="84" height="102" rx="6" className="box" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.3" />)}
      {inner.map(([x, y], i) => <circle key={`i${i}`} cx={x} cy={y} r="1.6" className="in" />)}
      <path d="M80 56 Q86 52 92 56 M108 56 Q114 52 120 56" className="brow" />
    </svg>
  );
}

/** Your island: sand, grass, two coconut palms and a little hut. */
function Island() {
  return (
    <svg className="island" viewBox="0 0 420 220">
      <ellipse cx="210" cy="190" rx="200" ry="26" fill="#1b86d6" opacity=".25" />
      <path d="M30 185 Q210 120 390 185 Z" fill="#f6dca5" />
      <path d="M90 178 Q210 128 330 178 Z" fill="#6abf4b" />
      <g className="palm p1"><path d="M200 165 C 196 130 204 100 216 78" stroke="#8b5a2b" strokeWidth="9" fill="none" strokeLinecap="round" />
        <path d="M216 78 C 190 62 162 70 150 88 C 176 76 198 76 216 82Z M216 78 C 244 58 272 66 284 84 C 260 74 236 74 216 82Z M216 78 C 206 50 186 40 168 44 C 190 50 204 62 216 82Z M216 78 C 230 50 252 44 266 52 C 246 54 230 64 216 82Z" fill="#2bb673" />
        <circle cx="212" cy="84" r="5" fill="#7a4e24" /><circle cx="221" cy="86" r="4.5" fill="#8b5a2b" /></g>
      <g className="palm p2"><path d="M262 172 C 260 150 266 132 274 118" stroke="#8b5a2b" strokeWidth="6" fill="none" strokeLinecap="round" />
        <path d="M274 118 C 258 108 240 112 232 124 C 248 116 262 116 274 122Z M274 118 C 292 106 310 110 318 122 C 302 116 288 116 274 122Z M274 118 C 270 100 258 94 248 96 C 262 100 270 108 274 122Z" fill="#1e8f58" />
        <circle cx="272" cy="123" r="3.5" fill="#7a4e24" /></g>
      <path d="M128 172 l18 -24 l18 24Z" fill="#c9a46a" /><rect x="134" y="160" width="24" height="14" fill="#a57b45" />
    </svg>
  );
}

/** The little ship sailing past. */
function Sailboat() {
  return (
    <svg viewBox="0 0 80 70"><path d="M40 6 L40 48 L14 48Z" fill="#fff" /><path d="M44 14 L44 48 L64 48Z" fill="#ffd23f" />
      <rect x="39" y="6" width="3" height="44" fill="#6b4a2b" /><path d="M6 50 H74 L64 62 H16Z" fill="#e4572e" /></svg>
  );
}
