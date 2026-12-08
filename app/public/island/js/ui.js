/* Screens and the main loop: onboarding, the work card, mission slots, world map, boat ladder, test panel. */
(function () {
  const $ = sel => document.querySelector(sel);
  const esc = t => String(t).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const clock = sec => {
    sec = Math.max(0, Math.ceil(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  };
  const minutes = sec => {
    const m = Math.round(sec / 60);
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  };

  // Words for the world being played: the island by default, The Deep sets CW.WORDS in deep-levels.js
  const W = Object.assign({
    title: "FOCUS: Castaway", hero: "🏝️", lead: "Study your way off the island, and around the world.", start: "Wake up on the island",
    vehicleIcon: "⛵", ladderBtn: "⛵ Boats",
    ladderTitle: last => `From wreck to ${last}`,
    ladderText: "Every boat is earned with study time, mostly in a shipyard at the end of a chapter. Each one is bigger and faster than the last.",
    newVehicle: "New boat",
    newVehicleText: null,
    mapTitle: "Around the world", chapter: "Chapter",
    atWork: kind => (kind === "voyage" ? "At sea · " : kind === "shipyard" ? "Shipyard · " : ""),
    whereNow: null,
    kindIcon: L => (L.kind === "repair" ? "🛠️" : L.kind === "shipyard" ? "🏗️" : "🧭"),
    doneHero: L => (L.kind === "repair" ? "⛵" : L.kind === "shipyard" ? "🚢" : "🏝️"),
    listIntro: L => (L.kind === "shipyard" ? "Here's what goes into her:" : L.kind === "voyage" ? "What the sea brings, one by one:" : "Here's what you'll find, piece by piece:"),
    finaleHero: "🛳️", finale: null,
    restart: "Your island, your boat and all your progress will be erased, and you'll wake up on the beach again.",
    rules: null,
  }, CW.WORDS || {});
  const travels = L => L.kind === "voyage" || L.kind === "dive";
  document.querySelector("#ladder-btn").textContent = W.ladderBtn;

  // Connected to the Study Monitor (run_study.bat)? Then the webcam decides when study time counts.
  // ...or the website version, where the webcam monitor runs right in this page (js/webcam.js, ?webcam=1)
  const params = new URLSearchParams(location.search);
  const webcam = params.has("webcam");
  const connected = params.has("monitor") || webcam;
  CW.monitor = { connected, alive: false, focused: false, reason: "Waiting for the webcam monitor", last: -1, command: -1 };

  let state = CW.load();
  if (state && state.session) CW.handle(state, { type: "session_end" });   // the app was closed mid-session
  if (state) state.speed = 1;
  CW.state = () => state;

  // ---------------------------------------------------------------- toasts and modal
  function toast(text, kind = "info") {
    const t = document.createElement("div");
    t.className = `toast ${kind}`;
    t.textContent = text;
    $("#toasts").prepend(t);
    setTimeout(() => t.classList.add("leaving"), 3800);
    setTimeout(() => t.remove(), 4400);
  }

  function modal(html, onReady) {
    const box = $("#modal");
    box.innerHTML = `<div class="card" role="dialog" aria-modal="true">${html}</div>`;
    box.hidden = false;
    if (onReady) onReady(box);
  }
  const closeModal = () => { $("#modal").hidden = true; };
  $("#modal").addEventListener("click", e => { if (e.target.id === "modal" && state) closeModal(); });

  // ---------------------------------------------------------------- onboarding
  function onboarding() {
    modal(`
      <div class="hero">${W.hero}</div>
      <h1>${W.title}</h1>
      <p class="lead">${W.lead}</p>
      <label class="field">What should we call you?<input id="ob-name" maxlength="24" placeholder="Your name" value="${CW.DEEP ? "" : "Gazam"}" autocomplete="off"></label>
      <button class="big" id="ob-next">Continue</button>`, box => {
      const input = box.querySelector("#ob-name");
      input.focus();
      input.select();
      const next = () => rules(input.value);
      box.querySelector("#ob-next").addEventListener("click", next);
      input.addEventListener("keydown", e => { if (e.key === "Enter") next(); });
    });
  }

  function rules(name) {
    modal(`
      <h2>How it works</h2>
      <ul class="rules">${W.rules ? W.rules(CW.LEVELS.length, CW.CHAPTERS.length) : `
        <li><span>📚</span><div><b>Study to collect.</b> Every 5 to 10 focused minutes you find something useful on the beach: cardboard, bottles, bamboo, leaves…</div></li>
        <li><span>🛠️</span><div><b>Fix your boat.</b> About 1 hour of study repairs the wreck so you can sail. Your progress is saved, so it can take several sessions.</div></li>
        <li><span>📱</span><div><b>Distractions cost time.</b> Phone, entertainment, eyes closed or leaving the desk add <b>+2 minutes</b> to the item you're working on (at most +6). You never lose what you've found.</div></li>
        <li><span>🌍</span><div><b>Then sail around the world.</b> ${CW.LEVELS.length} levels in ${CW.CHAPTERS.length} chapters, port by port all the way round the world and back to your island. The last level of most chapters is a shipyard where you build a better boat, from a raft to a cruise ship and beyond.</div></li>`}
      </ul>
      <p class="note">📷 The webcam Study Monitor will watch for distractions once it's connected. Until then, use the 🧪 test controls in the corner.</p>
      <button class="big" id="ob-start">${W.start}</button>`, box => {
      box.querySelector("#ob-start").addEventListener("click", () => {
        state = CW.newGame(name);
        CW.save(state);
        closeModal();
        if (CW.scene) CW.scene.intro();
        setTimeout(() => missionIntro(0), 4600);
        render();
      });
    });
  }

  const N = CW.LEVELS.length;
  const placeName = id => CW.PLACES[id].name;
  const short = id => placeName(id).split(",")[0];
  const kindIcon = W.kindIcon;

  function missionIntro(index) {
    const m = CW.LEVELS[index], total = m.items.reduce((a, it) => a + it.minutes, 0), ch = CW.CHAPTERS[m.chapter];
    const route = travels(m) ? `<p class="route-line">${esc(short(m.from))} <span>⟶ ${m.km ? m.km.toLocaleString("en") + " km ⟶" : ""}</span> ${esc(short(m.to))}</p>` : "";
    modal(`
      <p class="kicker">${W.chapter} ${m.chapter + 1} · ${esc(ch.name)}${ch.band ? ` · ${esc(ch.band)}` : ""}</p>
      <h2>${kindIcon(m)} Level ${index + 1} · ${esc(m.title)}</h2>
      ${route}
      <p>${esc(m.intro)}</p>
      <p>About <b>${minutes(total * 60)}</b> of study. ${W.listIntro(m)}</p>
      <div class="item-grid">${m.items.map(it => `<div><span>${it.icon}</span><b>${esc(it.name)}</b><small>${it.minutes} min</small></div>`).join("")}</div>
      <button class="big" id="mi-go">Let's go</button>`, box => {
      box.querySelector("#mi-go").addEventListener("click", closeModal);
    });
  }

  // ---------------------------------------------------------------- world map, journey and boat ladder
  const mini = CW.createWorldMap($("#mini-canvas"), { zoom: 3 });
  function journeyHtml() {
    const done = CW.levelsDone(state);
    return `<div class="chapters">${CW.CHAPTERS.map((ch, ci) => {
      const levels = CW.LEVELS.map((l, i) => ({ l, i })).filter(x => x.l.chapter === ci);
      const got = levels.filter(x => x.i < done).length, open = levels.some(x => x.i === state.mission);
      return `<details class="chapter ${got === levels.length ? "complete" : open ? "current" : ""}" ${open ? "open" : ""}>
        <summary><b>${ci + 1}. ${esc(ch.name)}</b><span>${got}/${levels.length}${ch.builds ? ` · ${W.vehicleIcon} ${esc(CW.LADDER[ch.builds])}` : ""}</span></summary>
        <ol start="${levels[0].i + 1}">${levels.map(({ l, i }) => `<li class="${i < done ? "done" : i === state.mission ? "now" : ""}">${kindIcon(l)} ${esc(l.title)}<small>${l.items.reduce((a, it) => a + it.minutes, 0)} min</small></li>`).join("")}</ol>
      </details>`;
    }).join("")}
    <details class="chapter locked"><summary><b>${CW.CHAPTERS.length + 1}+. Coming next</b><span>🔒</span></summary><p>${CW.COMING.map(esc).join(" → ")}</p></details></div>`;
  }
  function openMap() {
    const L = CW.missionOf(state), done = CW.levelsDone(state);
    const where = W.whereNow ? W.whereNow(L, state, Math.round(CW.missionProgress(state) * 100), id => esc(placeName(id))) : L.kind === "voyage" && state.stage === "working"
      ? `You're at sea, ${Math.round(CW.missionProgress(state) * 100)}% of the way from ${esc(short(L.from))} to <b>${esc(placeName(L.to))}</b>.`
      : `You're in <b>${esc(placeName(L.kind === "voyage" ? L.to : L.from))}</b>.`;
    modal(`
      <h2>${W.mapTitle}</h2>
      <canvas id="big-map" class="big-map"></canvas>
      <p class="note">${where} <b>${done}</b> of ${N} levels done (${Math.round(done / N * 100)}%).</p>
      ${journeyHtml()}
      <button class="big" id="map-close">Back to the game</button>`, box => {
      const map = CW.createWorldMap(box.querySelector("#big-map"));
      const draw = () => { if (!box.hidden && box.querySelector("#big-map")) { map.draw(state, performance.now()); requestAnimationFrame(draw); } };
      draw();
      box.querySelector("#map-close").addEventListener("click", closeModal);
    });
  }
  $("#map-btn").addEventListener("click", openMap);
  $("#minimap").addEventListener("click", openMap);

  function ladderHtml() {
    const at = CW.boatLevel(state);
    const earnedAt = b => { const i = CW.LEVELS.findIndex(l => l.tierAfter >= b); return i < 0 ? "" : `Level ${i + 1}`; };
    return `<ol class="ladder">${CW.LADDER.map((b, i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}"><span>${i <= at ? W.vehicleIcon : "🔒"}</span>${esc(b)}<small>${i ? earnedAt(i) : "Start"}${W.ladderNote && W.ladderNote(i) ? ` · ${W.ladderNote(i)}` : ""}</small></li>`).join("")}</ol>`;
  }
  $("#ladder-btn").addEventListener("click", () => modal(`
    <h2>${esc(W.ladderTitle(CW.LADDER[CW.LADDER.length - 1].toLowerCase()))}</h2>
    <p>${W.ladderText}</p>
    ${ladderHtml()}
    <button class="big" id="ladder-close">Back to the game</button>`, box => box.querySelector("#ladder-close").addEventListener("click", closeModal)));

  // ---------------------------------------------------------------- sound
  const soundBtn = $("#sound-btn");
  const showSound = () => { soundBtn.textContent = CW.audio.muted ? "🔇 Sound off" : "🔊 Sound on"; };
  soundBtn.addEventListener("click", () => { CW.audio.toggleMute(); showSound(); });
  showSound();

  // ---------------------------------------------------------------- work card actions
  $("#work").addEventListener("click", e => {
    const b = e.target.closest("button[data-act]");
    if (!b || !state) return;
    if (b.dataset.act === "start") CW.handle(state, { type: "session_start" });
    if (b.dataset.act === "stop") CW.handle(state, { type: "session_end" });
    if (b.dataset.act === "advance") CW.advance(state);
    CW.save(state);
    render();
  });

  // ---------------------------------------------------------------- test panel
  document.querySelectorAll("[data-speed]").forEach(b => b.addEventListener("click", () => {
    if (state) state.speed = Number(b.dataset.speed);
    render();
  }));
  document.querySelectorAll("[data-hour]").forEach(b => b.addEventListener("click", () => {
    CW.forceHour = b.dataset.hour === "" ? null : Number(b.dataset.hour);
    document.querySelectorAll("[data-hour]").forEach(x => x.classList.toggle("on", x === b));
  }));
  document.querySelectorAll("[data-ev]").forEach(b => b.addEventListener("click", () => {
    if (state) { CW.handle(state, { type: b.dataset.ev }); render(); }
  }));
  // Our own confirmation card: browsers can silently block confirm() pop-ups
  $("#reset-btn").addEventListener("click", () => modal(`
    <div class="hero">🔄</div>
    <h2>Start over?</h2>
    <p>${W.restart}</p>
    <button class="big stop" id="reset-yes">Yes, start over</button>
    <button class="chip cancel" id="reset-no">Cancel</button>`, box => {
    box.querySelector("#reset-no").addEventListener("click", closeModal);
    box.querySelector("#reset-yes").addEventListener("click", () => {
      state = null;   // otherwise the save-on-close handler writes the old game straight back during the reload
      CW.wipe();
      location.reload();
    });
  }));

  // ---------------------------------------------------------------- reactions
  CW.on("collect", ({ item }) => toast(`${item.icon} Found ${item.name}! ${item.use}.`, "good"));
  CW.on("penalty", e => toast(e.added ? `Distraction: +${e.added} min on this item` : "Distraction: this item is already at the +6 min limit", "warn"));
  const doneHero = W.doneHero;
  CW.on("mission_done", ({ mission }) => setTimeout(() => {
    const m = CW.LEVELS[mission];
    modal(`
      <div class="hero">${doneHero(m)}</div>
      <p class="kicker">Level ${mission + 1} of ${N} complete</p>
      <h2>${esc(m.doneTitle)}!</h2>
      <p>${esc(m.doneText)} You've studied <b>${minutes(state.totals.studySec)}</b> in total.</p>
      <button class="big" id="done-ok">Wonderful</button>`, box => box.querySelector("#done-ok").addEventListener("click", closeModal));
  }, 2600));
  CW.on("advance", ({ from, stage }) => setTimeout(() => {
    const before = from ? CW.LEVELS[from - 1].tierAfter : 0, after = CW.LEVELS[from].tierAfter;
    const next = () => (stage === "working" ? missionIntro(state.mission) : finale());
    if (after <= before) return next();
    const boat = CW.LADDER[after];
    modal(`
      <div class="hero">🎉</div>
      <h2>${W.newVehicle}: ${esc(boat.toLowerCase())}!</h2>
      <p>${W.newVehicleText ? W.newVehicleText(after) : after === 1 ? "The patched wreck floats, the leaf sail catches the wind." : after === 2 ? `Logs lashed with the old net, the tarp rigged as a sail. The villagers of ${esc(placeName("atoll"))} help you drag her down to the water.` : `She slides down the slipway in ${esc(short(CW.LEVELS[from].from))} and floats. Bigger, faster, further.`}</p>
      ${ladderHtml()}
      <button class="big" id="boat-ok">Next level</button>`, box => box.querySelector("#boat-ok").addEventListener("click", next));
  }, 2500));
  function finale() {
    modal(`
      <div class="hero">${W.finaleHero}</div>
      <h2>You did it: all ${N} levels!</h2>
      <p>${W.finale ? W.finale(N, minutes(state.totals.studySec)) : `From a wreck on a nameless beach, all the way around the world and back, to a ${esc(CW.LADDER[CW.LADDER.length - 1].toLowerCase())} in ${esc(short(CW.LEVELS[N - 1].from))}, after <b>${minutes(state.totals.studySec)}</b> of study. The next chapters (${CW.COMING.map(esc).join(", ")}) are on their way.`}</p>
      ${ladderHtml()}
      <button class="big" id="end-ok">Admire her</button>`, box => box.querySelector("#end-ok").addEventListener("click", closeModal));
  }

  // ---------------------------------------------------------------- rendering
  function render() {
    if (connected) showMonitor();
    document.body.classList.toggle("no-game", !state);   // hide the game panels during sign-up
    if (!state) return;
    const s = state, m = CW.missionOf(s), item = CW.itemOf(s);
    $("#p-name").textContent = s.profile.name;
    $("#p-sub").textContent = `${minutes(s.totals.studySec)} studied · ${s.totals.sessions} session${s.totals.sessions === 1 ? "" : "s"}`;
    $("#mission-title").textContent = s.stage === "end" ? `All ${N} levels done · more coming` : `Level ${s.mission + 1}/${N} · ${m.title}`;
    $("#slots").innerHTML = m.items.map((it, i) => {
      const cls = s.stage !== "working" || i < s.step ? "got" : i === s.step ? "now" : "";
      return `<span class="slot ${cls}" title="${esc(it.name)}: ${esc(it.use)} (${it.minutes} min)">${it.icon}</span>`;
    }).join("");
    $("#mission-fill").style.width = `${CW.missionProgress(s) * 100}%`;

    let html;
    if (s.stage === "working") {
      const need = CW.need(s), left = need - s.progress, pct = Math.min(100, s.progress / need * 100);
      const why = { phone: "📱", screen: "🎬", eyes_closed: "😴", face_covered: "🙈", away: "🚶" };
      html = `
        <div class="item-head">
          <span class="item-icon ${s.session ? "busy" : ""}">${item.icon}</span>
          <div><small>${W.atWork(m.kind)}Step ${s.step + 1} of ${m.items.length}</small><b>${esc(item.name)}</b><span>${esc(item.use)}</span></div>
        </div>
        <div class="bar big-bar"><div style="width:${pct}%"></div></div>
        <div class="times">
          <span><b>${clock(left)}</b> of study left for this item</span>
          <span>${item.minutes} min${s.penalty ? ` <em class="pen">+${s.penalty} min ${s.penalties.map(p => why[p]).join("")}</em>` : ""}</span>
        </div>
        ${s.session
          ? `<div class="session-line">⏱️ This session: <b>${clock(s.session.sec)}</b>${s.speed > 1 ? " · fast test speed" : ""}</div>
             ${connected && !counting() ? `<div class="session-line not-counting">⏸️ Not counting: ${esc(CW.monitor.alive || webcam ? CW.monitor.reason : "the webcam monitor isn't running")}</div>` : ""}
             <button class="big stop" data-act="stop">Take a break</button>`
          : `<button class="big" data-act="start">▶ Start studying</button>`}`;
    } else if (s.stage === "done") {
      html = `<div class="item-head"><span class="item-icon">${doneHero(m)}</span><div><small>Level ${s.mission + 1} complete</small><b>${esc(m.doneTitle)}</b><span>All ${m.items.length} found.</span></div></div>
        <button class="big" data-act="advance">${esc(m.action)}</button>`;
    } else {
      html = `<div class="item-head"><span class="item-icon">${W.finaleHero}</span><div><small>${esc(placeName(m.from))}</small><b>All ${N} levels done!</b><span>Next: ${esc(CW.COMING[0])} and beyond. Coming soon.</span></div></div>`;
    }
    $("#work").innerHTML = html;
    document.querySelectorAll("[data-speed]").forEach(b => b.classList.toggle("on", Number(b.dataset.speed) === s.speed));
  }

  // ---------------------------------------------------------------- main loop
  let last = performance.now(), lastSave = 0, lastRender = 0;
  function loop() {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    // Study time: with the monitor, only while it sees you focused; without it, the test panel stands in
    // (In the website version, js/webcam.js runs the study clock itself, so it keeps going in a background tab.)
    if (state && state.session && counting() && !webcam) CW.handle(state, { type: "focus_seconds", seconds: dt * (connected ? 1 : state.speed) });
    if (now - lastRender > 250) {
      render();
      if (state) mini.draw(state, now);
      lastRender = now;
    }
    if (state && now - lastSave > 3000) { CW.save(state); lastSave = now; }
    requestAnimationFrame(loop);
  }
  window.addEventListener("beforeunload", () => { if (state) CW.save(state); });

  // A new game starts with its story: how Gazam reached the island (js/cutscene.js), or the letter that leads to
  // The Deep (js/deep-cutscene.js). They load as modules, so wait for them.
  function firstVisit() {
    let tries = 0;
    const wait = () => (CW.playIntro ? CW.playIntro(onboarding, { firstTime: true }) : ++tries > 50 ? onboarding() : setTimeout(wait, 100));
    wait();
  }
  const storyBtn = $("#story-btn");
  storyBtn.hidden = false;
  storyBtn.addEventListener("click", () => { if (CW.playIntro) CW.playIntro(() => {}); });
  if (!state) firstVisit();
  render();
  loop();
  CW.send = ev => { if (state) { CW.handle(state, ev); render(); } };
  CW.forget = () => { state = null; };   // js/cloud.js: a newer island from the cloud is about to replace this one

  // ---------------------------------------------------------------- the webcam monitor
  function counting() {
    return !connected || (CW.monitor.alive && CW.monitor.focused);
  }
  function showMonitor() {
    const chip = $("#monitor-chip"), m = CW.monitor;
    chip.hidden = !connected;
    if (!connected) return;
    const state_ = !m.alive ? "off" : m.focused ? "ok" : "bad";
    chip.className = `chip monitor-chip ${state_}`;
    chip.textContent = !m.alive ? `📷 ${webcam ? m.reason : "Monitor offline"}` : m.focused ? "📷 Focused" : `📷 ${m.reason}`;
  }
  async function poll() {
    try {
      const studying = state && state.session ? 1 : 0;   // the monitor watches only while you study
      const r = await fetch(`monitor?since=${Math.max(0, CW.monitor.last)}&studying=${studying}`, { cache: "no-store" });
      const d = await r.json();
      // P in the monitor window: take a break / start studying here too
      if (CW.monitor.command < 0) CW.monitor.command = d.command.id;   // first contact: nothing old to replay
      else if (d.command.id > CW.monitor.command) {
        CW.monitor.command = d.command.id;
        if (state) {
          CW.handle(state, { type: d.command.action === "start" ? "session_start" : "session_end" });
          CW.save(state);
          render();
        }
      }
      // First contact (or the monitor restarted): start from now, don't replay old alarms
      if (CW.monitor.last < 0 || d.latest < CW.monitor.last) CW.monitor.last = d.latest;
      else for (const ev of d.distractions) {
        CW.monitor.last = ev.id;
        if (state) CW.handle(state, { type: ev.type });   // +2 min on the current item (only during a session)
      }
      Object.assign(CW.monitor, { alive: d.age < 3, focused: d.focused, reason: d.reason });
    } catch (e) {
      CW.monitor.alive = false;
      CW.monitor.reason = "the webcam monitor isn't running";
    }
    showMonitor();
    setTimeout(poll, 500);
  }
  if (connected) {
    $("#test").hidden = true;   // no test controls when the real monitor is watching
    if (!webcam) poll();   // the Python monitor answers over the network; the in-page one sets CW.monitor itself
  }
})();
