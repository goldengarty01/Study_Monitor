/* The webcam monitor, running inside the game page (the website version: island/?webcam=1).

   Same ideas as the Python monitor, all in the browser, all on this computer (no video is uploaded):
     - eyes closed     about 1.5 s (5 s with your head clearly down over a book)
     - phone in hand   about 1.5 s
     - away            10 s with no face and nobody in view
     - screen          entertainment on your screen while you're outside the game page
   Sharing the entire screen is required: the game stays locked behind a "share your screen" card until you do,
   and if sharing stops, the study session pauses and the card comes back.
   First use: a short camera setup learns your open and closed eyes (glasses or not) and how you hold your
   head; it's saved in this browser. The monitor only watches while you're in a study session: "Start
   studying" switches it on, "Take a break" off. Study time only counts while it sees you focused, and every
   alarm costs the game's +2 minutes. */
import { FilesetResolver, FaceLandmarker, HandLandmarker, ObjectDetector } from "../vendor/mediapipe/vision_bundle.mjs";
import { createScreenWatch } from "./screen.js";
import { createDesktop } from "./desktop.js";

const CW = window.CW;
const ON = new URLSearchParams(location.search).has("webcam");

// ---------------------------------------------------------------- settings
// Each check: time window (s), share of that window that must show the problem, release (s)
const VOTES = {
  phone: [1.0, 0.5, 1.5],
  eyes: [1.5, 0.7, 0.6],          // head up: about 1.5 s of closed eyes (a blink is < 0.4 s)
  eyesReading: [5.0, 0.8, 0.6],   // head clearly down over a book: lowered lids are normal, so wait longer
  away: [10.0, 0.9, 1.0],
  screen: [8.0, 0.75, 0.5],       // screen checks come every ~4 s, so two in a row must agree
};
const SCREEN_EVERY = 4;           // seconds between screen checks
const CLOSE_AFTER = 10;           // ignore the screen alarm this many times and the extension closes the tab
const SCREEN_FUN = -0.25;         // screen score below this = entertainment (-1 fun ... +1 study)
const PHONE_MIN = 0.40;           // detector score a phone needs
const PHONE_SURE = 0.55;          // this sure = counts as is; below it, it must also be in your hand
const PERSON_MIN = 0.40;
const READING_TILT = 0.10;        // head tilt (nose position between eyes and chin) that means "reading"
const EYE_SAMPLES = 40;
const STEADY_SECONDS = 1.0;
const STEADY_MOVE = 0.06;          // face centre may drift this much (fraction of the picture) and still count as still
const PROFILE_KEY = "focus-cam-v1";
const ALARMS = {
  phone: "PUT THE PHONE AWAY!", eyes_closed: "WAKE UP AND STUDY!", away: "WHERE DID YOU GO?",
  screen: "CLOSE IT, THAT'S NOT STUDY!",
};
const REASONS = {
  phone: "Phone in your hand", eyes_closed: "Eyes closed", away: "You left the desk",
  screen: "Something distracting on screen",
};
const LEFT_EYE = [33, 160, 158, 133, 153, 144], RIGHT_EYE = [362, 385, 387, 263, 373, 380];

// ---------------------------------------------------------------- small helpers
class Vote {
  constructor([window, share, release]) { Object.assign(this, { window, share, release }); this.reset(); }
  reset() { this.samples = []; this.active = false; this.clearSince = null; }
  update(seen, now) {
    this.samples.push([now, seen]);
    while (this.samples.length && now - this.samples[0][0] > this.window) this.samples.shift();
    if (!this.active) {
      const covered = now - this.samples[0][0] >= this.window * 0.9;
      const ratio = this.samples.filter(s => s[1]).length / this.samples.length;
      if (covered && ratio >= this.share) { this.active = true; this.clearSince = null; }
    } else if (seen) this.clearSince = null;
    else {
      this.clearSince = this.clearSince ?? now;
      if (now - this.clearSince >= this.release) this.reset();
    }
    return this.active;
  }
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const stdev = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
const dist = (a, b, w, h) => Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const grow = ([x1, y1, x2, y2], m) => { const w = x2 - x1, h = y2 - y1; return [x1 - w * m, y1 - h * m, x2 + w * m, y2 + h * m]; };

function eyeRatio(lm, ids, w, h) {
  const p = ids.map(i => lm[i]);
  return (dist(p[1], p[5], w, h) + dist(p[2], p[4], w, h)) / (2 * dist(p[0], p[3], w, h) + 1e-6);
}
/** Eye signals (glasses can confuse one more than the other) and head tilt, from one face result. */
function faceSignals(res, w, h) {
  const lm = res.faceLandmarks[0];
  const score = name => (res.faceBlendshapes[0]?.categories.find(c => c.categoryName === name)?.score ?? 0);
  const eyesY = (lm[33].y + lm[263].y) / 2;
  return {
    metrics: {
      blink: (score("eyeBlinkLeft") + score("eyeBlinkRight")) / 2,
      ear: (eyeRatio(lm, LEFT_EYE, w, h) + eyeRatio(lm, RIGHT_EYE, w, h)) / 2,
    },
    tilt: (lm[1].y - eyesY) / Math.max(1e-6, lm[152].y - eyesY),   // where the nose sits between eyes and chin
    box: [Math.min(...lm.map(p => p.x)), Math.min(...lm.map(p => p.y)), Math.max(...lm.map(p => p.x)), Math.max(...lm.map(p => p.y))],
  };
}

// ---------------------------------------------------------------- your eyes (saved in this browser)
const profile = {
  data: null,
  smoothed: 0,
  load() { try { this.data = JSON.parse(localStorage.getItem(PROFILE_KEY)); } catch (e) { this.data = null; } return this.data; },
  save(d) { this.data = d; try { localStorage.setItem(PROFILE_KEY, JSON.stringify(d)); } catch (e) { /* private mode */ } },
  raw(m) {
    const s = this.data.signals, total = Object.values(s).reduce((a, x) => a + x.weight, 0);
    return Object.entries(s).reduce((a, [n, x]) => a + x.weight * (m[n] - x.open) / x.gap, 0) / total;
  },
  closedness(m) { this.smoothed = 0.5 * this.smoothed + 0.5 * this.raw(m); return this.smoothed; },
  reading(tilt) { return Math.abs(tilt - this.data.tilt) > READING_TILT; },
};

function learnEyes(open, closed, tilts) {
  const signals = {};
  for (const name of Object.keys(open[0])) {
    const o = open.map(s => s[name]), c = closed.map(s => s[name]);
    const gap = median(c) - median(o);
    signals[name] = { open: median(o), gap: Math.abs(gap) > 1e-6 ? gap : 1e-6, separation: Math.abs(gap) / (stdev(o) + stdev(c) + 1e-6) };
  }
  const best = Math.max(...Object.values(signals).map(s => s.separation));
  for (const s of Object.values(signals)) s.weight = s.separation >= 0.8 || s.separation === best ? s.separation ** 2 : 0;
  const d = { signals, tilt: median(tilts), threshold: 0.5, best };
  profile.data = d;
  const ro = open.map(m => profile.raw(m)).sort((a, b) => a - b), rc = closed.map(m => profile.raw(m)).sort((a, b) => a - b);
  // The "closed" line goes where your open and closed eyes overlap least
  d.threshold = Math.min(0.7, Math.max(0.3, (ro[Math.floor(ro.length * 0.9)] + rc[Math.floor(rc.length * 0.1)]) / 2));
  return d;
}

// ---------------------------------------------------------------- the page parts
function buildUi() {
  const panel = document.createElement("aside");
  panel.className = "panel cam";
  panel.innerHTML = `
    <video playsinline muted></video>
    <div class="cam-status" id="cam-status">📷 Starting the camera…</div>
    <button class="chip" id="cam-setup-btn" hidden>Set up camera</button>
    <div class="cam-screen" id="cam-screen" hidden></div>
    <div class="cam-screen" id="cam-desk"></div>`;
  document.body.append(panel);

  const alarm = document.createElement("div");
  alarm.className = "cam-alarm";
  alarm.hidden = true;
  document.body.append(alarm);

  // Required: FOCUS Desktop running (it sees every app and browser, and can close distractions)
  const desk = document.createElement("div");
  desk.className = "cam-setup";
  desk.hidden = true;
  desk.innerHTML = `
    <div class="card">
      <h2>💻 Start FOCUS Desktop</h2>
      <p class="lead">FOCUS needs its small desktop app to see which app, game or browser tab is in front while you
        study, and to close distractions you ignore. It never reads your files and sends nothing anywhere.</p>
      <p class="note"><b>Not installed yet?</b> Download it, open it once, and it starts with Windows from then on.<br>
        <b>Installed?</b> Start <b>FOCUS Desktop</b> from the Start menu (or click the green F in the taskbar corner).</p>
      <a class="big" id="desk-download" href="/download/FOCUS-Desktop.exe" download>Download FOCUS Desktop</a>
      <p class="note" style="margin-top:10px"><b>Your browser warns about the download?</b> That's normal for a new app.
        In Edge: <b>⋯ → Keep</b>. If Windows says "protected your PC": <b>More info → Run anyway</b>.</p>
      <p class="note" style="margin-top:10px">This page continues by itself as soon as FOCUS Desktop is running.</p>
    </div>`;
  document.body.append(desk);

  // Required: share the entire screen (the browser needs a click to show its share window)
  const gate = document.createElement("div");
  gate.className = "cam-setup";
  gate.hidden = true;
  gate.innerHTML = `
    <div class="card">
      <h2>🖥️ Share your entire screen</h2>
      <p class="lead">FOCUS checks your screen for distractions while you study, so it needs your <b>entire screen</b>
        (not one tab or window).</p>
      <p class="note">In the next window, choose <b>Entire screen</b>, then <b>Share</b>. Pictures of your screen are judged
        on this computer and never uploaded.</p>
      <p class="note gate-error" id="gate-msg" hidden></p>
      <button class="big" id="gate-go">Share my entire screen</button>
    </div>`;
  document.body.append(gate);

  const setup = document.createElement("div");
  setup.className = "cam-setup";
  setup.hidden = true;
  setup.innerHTML = `
    <div class="card">
      <h2>Camera setup</h2>
      <p class="lead" id="cam-step">Sit like you do when you study and look at the screen.</p>
      <video playsinline muted></video>
      <div class="bar"><div id="cam-progress" style="width:0%"></div></div>
      <p class="note" id="cam-hint">Glasses are fine. Takes about 20 seconds; it's saved for next time.</p>
      <button class="big" id="cam-go">Start</button>
    </div>`;
  document.body.append(setup);
  return { panel, video: panel.querySelector("video"), setupVideo: setup.querySelector("video"), alarm, setup, gate, desk };
}

// ---------------------------------------------------------------- the monitor
async function start() {
  const ui = buildUi();
  const status = text => { ui.panel.querySelector("#cam-status").textContent = text; };
  CW.monitor.alive = false;
  CW.monitor.reason = "The camera is starting";

  // Sounds: an alarm loops until the problem is fixed; the setup has a voice
  const sound = name => { const a = new Audio(`sounds/${name}.wav`); a.preload = "auto"; return a; };
  const alarmSounds = { phone: sound("phone"), eyes_closed: sound("eyes_closed"), away: sound("away"), screen: sound("screen") };
  Object.values(alarmSounds).forEach(a => { a.loop = true; });
  alarmSounds.screen.loop = false;   // the screen alarm counts its repeats (see "reminders" below)
  const voice = { open: sound("calib_open"), close: sound("calib_close"), done: sound("calib_done") };
  const say = name => { Object.values(voice).forEach(a => a.pause()); voice[name].currentTime = 0; voice[name].play().catch(() => {}); };

  // Models (from this site, nothing downloaded from elsewhere)
  let face, hands, objects;
  try {
    const files = await FilesetResolver.forVisionTasks("vendor/mediapipe/wasm");
    const make = async (Task, model, extra) => {
      for (const delegate of ["GPU", "CPU"]) {
        try { return await Task.createFromOptions(files, { baseOptions: { modelAssetPath: `vendor/mediapipe/models/${model}`, delegate }, runningMode: "VIDEO", ...extra }); }
        catch (e) { if (delegate === "CPU") throw e; }
      }
    };
    face = await make(FaceLandmarker, "face_landmarker.task", { numFaces: 1, outputFaceBlendshapes: true });
    hands = await make(HandLandmarker, "hand_landmarker.task", { numHands: 2 });
    objects = await make(ObjectDetector, "efficientdet_lite0.tflite", { scoreThreshold: 0.3, maxResults: 6, categoryAllowlist: ["cell phone", "person"] });
  } catch (e) {
    console.error(e);
    status("📷 The camera checks couldn't load in this browser.");
    CW.monitor.reason = "The camera checks couldn't load";
    return;
  }

  // Camera
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
  } catch (e) {
    status("📷 Allow the camera (icon in the address bar), then reload.");
    CW.monitor.reason = "The camera is blocked: allow it in the browser";
    return;
  }
  for (const v of [ui.video, ui.setupVideo]) { v.srcObject = stream; v.play().catch(() => {}); }
  const video = ui.video;
  await new Promise(r => (video.readyState >= 2 ? r() : video.addEventListener("loadeddata", r, { once: true })));

  // ---- setup
  const setupBtn = ui.panel.querySelector("#cam-setup-btn");
  let setupRun = null;   // {phase, open:[], closed:[], tilts:[], track:[], quietAt}
  function openSetup() {
    ui.setup.hidden = false;
    ui.setup.querySelector("#cam-step").textContent = "Sit like you do when you study and look at the screen.";
    ui.setup.querySelector("#cam-progress").style.width = "0%";
    ui.setup.querySelector("#cam-go").hidden = false;
  }
  ui.setup.querySelector("#cam-go").addEventListener("click", () => {
    if (setupRun) return;   // already calibrating: don't start over
    ui.setup.querySelector("#cam-go").hidden = true;
    setupRun = { phase: "open", open: [], closed: [], tilts: [], track: [], quietAt: performance.now() / 1000 + 3.5 };
    say("open");
  });
  setupBtn.addEventListener("click", openSetup);
  if (!profile.load()) openSetup();

  function feedSetup(now, sig) {
    const step = ui.setup.querySelector("#cam-step"), bar = ui.setup.querySelector("#cam-progress");
    if (now < setupRun.quietAt) return;   // let the voice finish
    if (setupRun.phase === "open") {
      if (!sig) { setupRun.track = []; step.textContent = "I can't see your face yet: sit where you normally study."; return; }
      const cx = (sig.box[0] + sig.box[2]) / 2, cy = (sig.box[1] + sig.box[3]) / 2;
      setupRun.track.push([now, cx, cy]);
      while (now - setupRun.track[0][0] > STEADY_SECONDS) setupRun.track.shift();
      const moved = Math.max(...setupRun.track.map(([, x, y]) => Math.abs(x - cx) + Math.abs(y - cy)));
      if (now - setupRun.track[0][0] < STEADY_SECONDS * 0.9 || moved > STEADY_MOVE) { step.textContent = "Hold still for a moment…"; return; }
      step.textContent = "Keep your eyes OPEN and look at the screen.";
      setupRun.open.push(sig.metrics);
      setupRun.tilts.push(sig.tilt);
      bar.style.width = `${setupRun.open.length / EYE_SAMPLES * 50}%`;
      if (setupRun.open.length >= EYE_SAMPLES) { setupRun.phase = "close"; setupRun.quietAt = now + 2.5; say("close"); step.textContent = "Now CLOSE your eyes."; }
    } else if (setupRun.phase === "close") {
      step.textContent = "Keep your eyes CLOSED…";
      if (sig) setupRun.closed.push(sig.metrics);
      bar.style.width = `${50 + setupRun.closed.length / EYE_SAMPLES * 50}%`;
      if (setupRun.closed.length >= EYE_SAMPLES) {
        const d = learnEyes(setupRun.open, setupRun.closed, setupRun.tilts);
        setupRun = null;
        if (d.best < 1.0) {
          step.textContent = "Your eyes were hard to read (glare on glasses?). Tilt the screen or move a lamp, then try again.";
          ui.setup.querySelector("#cam-go").hidden = false;
          return;
        }
        profile.save(d);
        say("done");
        step.textContent = "All set! Your eyes are learned.";
        setTimeout(() => { ui.setup.hidden = true; }, 1600);
      }
    }
  }

  // ---- your screen (optional: the browser asks you to share it)
  const screenLine = ui.panel.querySelector("#cam-screen");
  const screen = createScreenWatch(() => {
    screenLine.hidden = !screen.on;
    const l = screen.latest;
    screenLine.textContent = screen.error ? "Screen check couldn't load" : !screen.ready ? `Loading the screen check (first time only): ${screen.loading}%`
      : !l ? "Screen: checked while you're studying outside this page"
        : `Screen: ${l.score < SCREEN_FUN ? "entertainment" : l.score > 0.15 ? "study" : "unsure"} (${l.score >= 0 ? "+" : ""}${l.score.toFixed(2)}): looks like ${l.top.replace(/^an? /, "")}`;
  });
  // ---- FOCUS Desktop: what's in front on the whole computer, and closing distractions
  const deskLine = ui.panel.querySelector("#cam-desk");
  const deskApp = createDesktop();
  let wasStudying = null;

  const gateMsg = ui.gate.querySelector("#gate-msg");
  ui.gate.querySelector("#gate-go").addEventListener("click", async () => {
    gateMsg.hidden = true;
    const result = await screen.start();
    if (result === "ok") return;
    gateMsg.hidden = false;
    gateMsg.textContent = result === "not-entire-screen"
      ? "That was only one tab or window. Please choose Entire screen."
      : "FOCUS can't run without sharing your screen. Click the button and choose Entire screen.";
  });

  // ---- watching
  const votes = Object.fromEntries(Object.entries(VOTES).map(([k, v]) => [k, new Vote(v)]));
  let frame = 0, lastPeople = 0, phones = [], recentHands = [], event = null, lastTs = 0, lastTick = 0, lastScreenCheck = 0;

  // The screen alarm repeats; after CLOSE_AFTER ignored repeats, the extension closes the tab
  let reminders = 0, ignoreScreenUntil = 0, noticeTimer = null;
  const alarmText = () => (event === "screen" ? `${ALARMS.screen} (${reminders}/${CLOSE_AFTER})` : ALARMS[event]);
  function notice(text) {
    clearTimeout(noticeTimer);
    ui.alarm.hidden = false;
    ui.alarm.textContent = text;
    noticeTimer = setTimeout(() => { if (!event) ui.alarm.hidden = true; }, 4000);
  }
  alarmSounds.screen.addEventListener("ended", async () => {
    if (event !== "screen") return;
    reminders++;
    ui.alarm.textContent = alarmText();
    if (reminders < CLOSE_AFTER) return setTimeout(() => { if (event === "screen") alarmSounds.screen.play().catch(() => {}); }, 400);
    // Ignored too many times: close it
    const f = deskApp.latest;
    const result = deskApp.present && f ? await deskApp.close(f.hwnd, f.title) : null;
    reminders = 0;
    if (result && result.closed) {
      ignoreScreenUntil = performance.now() / 1000 + SCREEN_EVERY * 2.5;   // don't judge the old picture again
      votes.screen.reset();
      setEvent(null);
      notice("YOU DIDN'T LISTEN. CLOSED IT!");
    } else {
      notice(`Couldn't close it (${(result && result.why) || "FOCUS Desktop didn't answer"}). CLOSE IT YOURSELF!`);
      setTimeout(() => { if (event === "screen") { ui.alarm.textContent = alarmText(); alarmSounds.screen.play().catch(() => {}); } }, 3000);
    }
  });

  function setEvent(next) {
    if (next === event) return;
    if (event) alarmSounds[event].pause();
    event = next;
    reminders = 0;
    ui.alarm.hidden = !event;
    if (event) {
      clearTimeout(noticeTimer);
      ui.alarm.textContent = alarmText();
      alarmSounds[event].currentTime = 0;
      alarmSounds[event].play().catch(() => {});
      CW.send({ type: event });   // +2 minutes on the item you're working on
    }
  }

  function tick() {
    const now = performance.now() / 1000;
    const dt = lastTick ? Math.min(1, now - lastTick) : 0;   // real time since the last check (for the study clock)
    lastTick = now;
    const ts = Math.max(Math.floor(performance.now()), lastTs + 1);
    lastTs = ts;
    const state = CW.state && CW.state();
    const studying = !!(state && state.session);
    const w = video.videoWidth, h = video.videoHeight;
    frame++;

    // Tell FOCUS Desktop when you start studying or take a break
    if (deskApp.present && studying !== wasStudying) { wasStudying = studying; deskApp.session(studying); }
    if (!deskApp.present) wasStudying = null;

    // Required, after the camera setup: FOCUS Desktop running, then the entire screen shared. Until then nothing
    // counts, and a study session in progress pauses.
    const ready = !!profile.data && !setupRun && ui.setup.hidden;
    const needDesk = ready && !deskApp.present, needScreen = ready && !needDesk && !screen.on;
    ui.desk.hidden = !needDesk;
    ui.gate.hidden = !needScreen;
    if (needDesk || needScreen) {
      setEvent(null);
      Object.values(votes).forEach(v => v.reset());
      if (studying) CW.send({ type: "session_end" });
      CW.monitor.alive = false;
      CW.monitor.focused = false;
      CW.monitor.reason = needDesk ? "Start FOCUS Desktop first" : "Share your entire screen first";
      status(needDesk ? "💻 Start FOCUS Desktop to continue" : "🖥️ Share your entire screen to continue");
      return;
    }

    // Nothing to watch: not set up, or not studying (saves your battery too)
    if (!setupRun && (!profile.data || !studying)) {
      setEvent(null);
      Object.values(votes).forEach(v => v.reset());
      CW.monitor.alive = !!profile.data;
      CW.monitor.focused = false;
      CW.monitor.reason = profile.data ? "Press Start studying" : "Set up the camera first";
      status(profile.data ? "📷 Ready: watching starts when you study" : "📷 Set up the camera to start");
      setupBtn.hidden = false;
      setupBtn.textContent = profile.data ? "Redo camera setup" : "Set up camera";
      return;
    }
    setupBtn.hidden = true;

    const fr = face.detectForVideo(video, ts);
    const sig = fr.faceLandmarks.length ? faceSignals(fr, w, h) : null;
    if (setupRun) return feedSetup(now, sig);

    // Phones and people every 3rd frame (the heaviest check); hands with them
    if (frame % 3 === 0) {
      const det = objects.detectForVideo(video, ts).detections;
      const handRes = hands.detectForVideo(video, ts);
      for (const lm of handRes.landmarks) {
        recentHands.push([now, [Math.min(...lm.map(p => p.x)), Math.min(...lm.map(p => p.y)), Math.max(...lm.map(p => p.x)), Math.max(...lm.map(p => p.y))]]);
      }
      phones = [];
      for (const d of det) {
        const c = d.categories[0], b = d.boundingBox;
        const box = [b.originX / w, b.originY / h, (b.originX + b.width) / w, (b.originY + b.height) / h];
        if (c.categoryName === "person" && c.score >= PERSON_MIN) lastPeople = now;
        if (c.categoryName === "cell phone" && c.score >= PHONE_MIN) phones.push({ box, score: c.score });
      }
    }
    recentHands = recentHands.filter(([t]) => now - t <= 1.0);
    // A sure phone counts as is; an unsure one must be in your hand (look-alikes show up as unsure)
    const phoneSeen = phones.some(p => p.score >= PHONE_SURE || recentHands.some(([, hb]) => overlap(grow(p.box, 0.3), hb)));

    let closed = false, reading = false;
    if (sig) {
      closed = profile.closedness(sig.metrics) > profile.data.threshold;
      reading = profile.reading(sig.tilt);
    }
    const person = now - lastPeople < 1.5;
    const present = !!sig || person;

    // What's on your screen: FOCUS Desktop names the app or tab in front (any browser, game or program) and
    // judges it; only when it can't tell ("unknown") does the picture of your screen decide.
    const f = deskApp.latest && now - deskApp.latest.at < 3 ? deskApp.latest : null;
    const away = f ? f.verdict !== "focus" : !document.hasFocus();
    if (screen.on && away && (!f || f.verdict === "unknown") && now - lastScreenCheck >= SCREEN_EVERY) { lastScreenCheck = now; screen.check(); }
    const l = screen.latest;
    let screenFun;
    if (f && f.verdict === "distraction") screenFun = true;
    else if (f && f.verdict !== "unknown") screenFun = false;
    else screenFun = screen.on && away && !!l && now - l.at < SCREEN_EVERY * 2.5 && l.score < SCREEN_FUN;
    if (now < ignoreScreenUntil || !away) screenFun = false;
    deskLine.textContent = f ? `💻 In front: ${f.exe || "nothing"} → ${f.verdict} (${f.reason})` : "💻 FOCUS Desktop: not answering";

    votes.phone.update(phoneSeen, now);
    votes.screen.update(screenFun, now);
    votes.eyes.update(closed && !reading, now);
    votes.eyesReading.update(closed && reading, now);
    votes.away.update(!present, now);

    const next = votes.phone.active ? "phone"
      : votes.screen.active ? "screen"
        : (votes.eyes.active || votes.eyesReading.active) ? "eyes_closed"
        : votes.away.active ? "away" : null;
    setEvent(next);

    CW.monitor.alive = true;
    CW.monitor.focused = !next && present;
    // The study clock runs here (not in the game's drawing loop, which browsers stop in background tabs)
    if (CW.monitor.focused && dt > 0) CW.handle(state, { type: "focus_seconds", seconds: dt });
    CW.monitor.reason = next ? REASONS[next] : present ? "Focused" : "No one at the desk";
    status(next ? `📷 ${REASONS[next]}!` : present ? `📷 Watching${reading ? " (reading mode)" : ""}` : "📷 Can't see you");
  }

  CW.monitor.alive = !!profile.data;
  // About 15 checks a second, timed by a background thread: browsers slow down timers in background tabs
  // to once a second or less, but not messages from a worker, so this keeps watching while you study elsewhere.
  const ticker = new Worker(URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 66);"], { type: "text/javascript" })));
  ticker.onmessage = () => { try { tick(); } catch (e) { console.error(e); } };
}

if (ON) start();
