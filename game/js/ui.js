/* Screens, panels, overlays and the main loop. */
(function () {
  const C = TG.CONFIG;
  const $ = sel => document.querySelector(sel);
  const fmt = n => Math.round(n).toLocaleString("en-GB");
  const esc = t => String(t).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

  let state = TG.load() || TG.newGame();
  state.clock.speed = 1;                       // time away from the game always passes at real speed
  if (state.session) TG.handle(state, { type: "session_end" });   // can't keep studying while the game is closed
  TG.tick(state);                               // catch up on hours spent away

  // ---------------------------------------------------------------- toasts
  TG.notify = function (text, kind = "info") {
    const box = $("#toasts");
    const t = document.createElement("div");
    t.className = `toast ${kind}`;
    t.textContent = text;
    box.prepend(t);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => t.classList.add("leaving"), 5000);
    setTimeout(() => t.remove(), 5600);
  };

  // ---------------------------------------------------------------- views
  const chart = TG.createMap($("#view-chart"));
  const ship = TG.createShip($("#view-ship"));

  // Mini-map: normal (corner), min (just its title bar) or max (fills the stage)
  const minimap = $("#minimap");
  function setMap(mode) {
    minimap.dataset.mode = mode;
    try { localStorage.setItem("titanic-map", mode); } catch (e) { /* ignore */ }
  }
  document.querySelectorAll("[data-map]").forEach(b => b.addEventListener("click", () =>
    setMap(minimap.dataset.mode === b.dataset.map ? "normal" : b.dataset.map)));
  try { setMap(localStorage.getItem("titanic-map") || "normal"); } catch (e) { /* ignore */ }

  // Damage control: the hull diagram in a panel (index.html#damage opens it straight away)
  const damage = $("#damage-panel");
  $("#damage-btn").addEventListener("click", () => { damage.hidden = false; });
  $("#damage-close").addEventListener("click", () => { damage.hidden = true; });
  if (location.hash === "#damage") damage.hidden = false;

  // If the 3D module never loads (most often: the page was opened as a file), say why instead of staying blank.
  setTimeout(() => {
    if (TG.scene3d || $("#scene3d").children.length) return;
    $("#scene3d").innerHTML = location.protocol === "file:"
      ? `<p class="scene-error">The 3D ocean can't load when this page is opened as a file.<br>
         Close this tab and double-click <b>run_game.bat</b> instead (keep its black window open while you play).</p>`
      : `<p class="scene-error">The 3D ocean couldn't load. Try refreshing the page; if it stays blank,
         make sure the run_game.bat window is still open.</p>`;
  }, 4000);

  document.querySelectorAll("[data-camera]").forEach(b => b.addEventListener("click", () => TG.scene3d && TG.scene3d.view(b.dataset.camera)));

  // ---------------------------------------------------------------- gauges
  const GAUGES = [
    { label: "Coal", get: s => s.voyage.coal },
    { label: "Food", get: s => s.voyage.food },
    { label: "Hull", get: s => TG.hullIntegrity(s) },
    { label: "Health", get: s => s.voyage.health },
    { label: "Morale", get: s => s.voyage.morale },
    { label: "Lookout", get: s => s.voyage.lookout },
    { label: "Wireless", get: s => s.voyage.wireless },
  ];

  const polar = (r, deg) => [60 + r * Math.sin(deg * Math.PI / 180), 60 - r * Math.cos(deg * Math.PI / 180)];

  function gaugeMarkup() {
    const [ax, ay] = polar(40, -120), [bx, by] = polar(40, -72);
    let ticks = "";
    for (let i = 0; i <= 10; i++) {
      const deg = -120 + i * 24;
      const [x1, y1] = polar(44, deg), [x2, y2] = polar(i % 5 === 0 ? 35 : 39, deg);
      ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="tick"/>`;
    }
    return `<svg viewBox="0 0 120 120" class="gauge-svg" aria-hidden="true">
      <circle cx="60" cy="60" r="57" class="bezel"/>
      <circle cx="60" cy="60" r="48" class="face"/>
      <path d="M${ax},${ay} A40,40 0 0 1 ${bx},${by}" class="danger-arc"/>
      ${ticks}
      <g class="needle"><line x1="60" y1="66" x2="60" y2="22"/><circle cx="60" cy="60" r="5"/></g>
      <text x="60" y="92" class="gauge-value">0%</text>
    </svg>`;
  }

  const gaugeNodes = GAUGES.map(g => {
    const wrap = document.createElement("div");
    wrap.className = "gauge";
    wrap.innerHTML = `${gaugeMarkup()}<div class="gauge-label">${g.label}</div>`;
    $("#gauges").appendChild(wrap);
    return { wrap, needle: wrap.querySelector(".needle"), value: wrap.querySelector(".gauge-value") };
  });

  // ---------------------------------------------------------------- actions
  let dirty = true;

  function act(ev) {
    TG.handle(state, ev);
    dirty = true;
    TG.save(state);
  }

  // Ringing FULL AHEAD asks what you're studying first (skippable; never on the emergency night)
  $("#telegraph-btn").addEventListener("click", () => {
    if (state.session) return act({ type: "session_end" });
    if (state.voyage.night) return act({ type: "session_start" });
    openPlanner();
  });

  function openPlanner() {
    const box = document.createElement("div");
    box.className = "overlay";
    const subjects = state.career.subjects.map(x => `<option value="${esc(x)}">`).join("");
    box.innerHTML = `<form class="modal planner" role="dialog" aria-modal="true" aria-labelledby="planner-title">
      <h2 id="planner-title">Today's Orders</h2>
      <label>What are you studying?<input name="subject" list="subject-list" maxlength="60" placeholder="e.g. Organic chemistry" value="${esc(state.career.subjects[0] || "")}"></label>
      <datalist id="subject-list">${subjects}</datalist>
      <label>Goal for this session <small>(optional)</small><input name="goal" maxlength="120" placeholder="e.g. Finish problems 1 to 10"></label>
      <div class="choices">
        <button class="brass-btn" type="submit">Ring FULL AHEAD</button>
        <button class="hud-btn" type="button" data-skip>Just sail</button>
      </div>
    </form>`;
    document.body.appendChild(box);
    const form = box.querySelector("form");
    form.goal.focus();
    const start = (subject, goal) => { box.remove(); act({ type: "session_start", subject, goal }); };
    form.addEventListener("submit", e => { e.preventDefault(); start(form.subject.value, form.goal.value); });
    box.querySelector("[data-skip]").addEventListener("click", () => start("", ""));
    box.addEventListener("keydown", e => { if (e.key === "Escape") box.remove(); });
  }

  document.querySelectorAll("[data-ev]").forEach(b => b.addEventListener("click", () => act({ type: b.dataset.ev })));
  document.querySelectorAll("[data-speed]").forEach(b => b.addEventListener("click", () => {
    TG.tick(state);
    state.clock.speed = Number(b.dataset.speed);
    dirty = true;
  }));
  document.querySelectorAll("[data-skip]").forEach(b => b.addEventListener("click", () => {
    if (state.session) TG.handle(state, { type: "session_end" });   // skipped time is time away from the desk
    TG.skip(state, Number(b.dataset.skip));
    dirty = true;
  }));
  $("#reset-btn").addEventListener("click", () => {
    if (!confirm("Start a brand-new game? Your current voyage and history will be lost.")) return;
    TG.wipe();
    state = TG.newGame();
    dirty = true;
  });
  if (!C.SIMULATOR) $("#simulator").hidden = true;

  document.querySelectorAll("[data-weather]").forEach(b => b.addEventListener("click", () => {
    TG.weatherOverride = b.dataset.weather || null;
    document.querySelectorAll("[data-weather]").forEach(x => x.classList.toggle("selected", x === b));
  }));

  const muteBtn = $("#mute-btn");
  const showMute = () => { muteBtn.textContent = TG.audio && TG.audio.muted ? "\u{1F507} Sound off" : "\u{1F50A} Sound on"; };
  muteBtn.addEventListener("click", () => { if (TG.audio) TG.audio.toggleMute(); showMute(); });
  showMute();

  // Shipyard and paint buttons (rendered fresh each time, so listen on the containers)
  for (const id of ["#shop", "#paint"]) {
    $(id).addEventListener("click", e => {
      const b = e.target.closest("button[data-buy]");
      if (!b) return;
      const [kind, item] = b.dataset.buy.split(":");
      if (TG.buy(state, kind, item)) { dirty = true; TG.save(state); }
    });
  }

  // ---------------------------------------------------------------- rendering
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pad = n => String(n).padStart(2, "0");
  const time = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  function isNight() {
    const h = new Date(state.clock.gameMs).getHours();
    return h < 6 || h >= 19;
  }

  function renderClock() {
    const d = TG.shipDate(state);
    $("#ship-date").textContent = `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    $("#ship-time").textContent = time(d);
    $("#voyage-day").textContent = `Day ${TG.voyageDay(state)} at sea`;
  }

  function renderTelegraph() {
    const v = state.voyage, se = state.session;
    $("#tele-lever").style.transform = `rotate(${se ? 40 : -40}deg)`;
    const btn = $("#telegraph-btn"), n = v.night && !v.night.done ? v.night : null;
    btn.textContent = se ? "Ring STOP (end session)" : n ? "Ring FULL AHEAD (emergency watch)" : "Ring FULL AHEAD (start studying)";
    btn.classList.toggle("ahead", !!se);
    btn.disabled = v.status !== "sailing" && v.status !== "night";
    $("#session-info").textContent = n
      ? `THE NIGHT: ${n.minutesLeft} min left · ${n.boats}/${n.totalBoats} boats away`
      : se ? `Studying${se.subject ? ` ${se.subject}` : ""}: ${se.minutes} min · ${Math.round(se.nm)} nm` + (C.SIMULATOR ? " (simulated)" : "")
        : v.status === "sailing" ? "The ship is waiting for you, Officer." : "";
    $("#session-info").classList.toggle("night", !!n);
    document.querySelectorAll("[data-ev]").forEach(b => { b.disabled = !se; });
    document.querySelectorAll("[data-speed]").forEach(b =>
      b.classList.toggle("selected", Number(b.dataset.speed) === state.clock.speed));
  }

  function renderGauges() {
    GAUGES.forEach((g, i) => {
      const value = Math.round(g.get(state));
      const node = gaugeNodes[i];
      node.needle.style.transform = `rotate(${-120 + 240 * value / 100}deg)`;
      node.value.textContent = `${value}%`;
      node.wrap.classList.toggle("low", value < 30);
    });
  }

  function renderSouls() {
    const v = state.voyage;
    const lost = Object.values(v.lost).reduce((a, b) => a + b, 0);
    $("#souls-count").textContent = fmt(TG.aboard(state));
    $("#souls-lost").textContent = lost ? `${fmt(lost)} lost` : "none lost";
    $("#souls-lost").classList.toggle("has-lost", lost > 0);
    $("#souls-bars").innerHTML = Object.keys(TG.PASSENGERS).map(cls => {
      const total = TG.PASSENGERS[cls];
      const pct = 100 * v.aboard[cls] / total;
      return `<div class="soul-row"><span>${TG.CLASS_NAMES[cls]}</span>
        <div class="soul-bar"><div class="${cls}" style="width:${pct}%"></div></div>
        <span class="typed">${fmt(v.aboard[cls])}</span></div>`;
    }).join("");
  }

  function renderStory() {
    const v = state.voyage, ch = TG.CHAPTERS[v.chapter], readiness = TG.readiness(state);
    let line = `<b>Chapter ${v.chapter} · ${ch.title}</b> <span>${esc(ch.goal)}</span>`;
    if (v.chapter === 3) {
      line += `<div class="readiness ${readiness >= TG.READINESS_NEEDED ? "ok" : ""}">
        <span>Bridge readiness <b>${readiness}%</b> (need ${TG.READINESS_NEEDED}%)</span>
        <div class="readiness-bar"><div style="width:${readiness}%"></div><i style="left:${TG.READINESS_NEEDED}%"></i></div>
        <small>Warnings heard ${v.warnings.clear}/${TG.WARNINGS.length} · ${v.slowed ? "slowed for ice" : "full speed"} · ${Math.round(TG.route.fateNm - v.distance)} nm to Sunday night's position</small>
      </div>`;
    }
    if (v.night && !v.night.done) {
      line += `<div class="readiness night"><span>Lifeboats away <b>${v.night.boats}/${v.night.totalBoats}</b> · ${v.night.minutesLeft} focused minutes left</span>
        <div class="readiness-bar"><div style="width:${100 * v.night.boats / v.night.totalBoats}%"></div></div></div>`;
    }
    $("#story-line").innerHTML = line;
  }

  function renderLeg() {
    const v = state.voyage;
    const ports = TG.route.ports;
    const from = ports[v.legPort], to = ports[Math.min(v.legPort + 1, ports.length - 1)];
    const span = to.nm - from.nm || 1;
    const pct = v.status === "arrived" ? 100 : 100 * (v.distance - from.nm) / span;
    $("#leg-from").textContent = from.port;
    $("#leg-to").textContent = v.status === "arrived" ? "Arrived" : to.port;
    $("#leg-fill").style.width = `${pct}%`;
    $("#leg-ship").style.left = `${pct}%`;
    const coalRange = v.coal * TG.stat(state, "coalRange") / 100;
    $("#leg-info").innerHTML = v.status !== "sailing" ? "" :
      `<span><b>${fmt(to.nm - v.distance)}</b> nm to ${to.port}</span>
       ${to.nm < TG.route.total ? `<span><b>${fmt(TG.route.total - v.distance)}</b> nm to New York</span>` : ""}
       <span class="${coalRange < to.nm - v.distance ? "warn" : ""}">Coal for <b>${fmt(coalRange)}</b> nm</span>
       <span>${v.icebergs.length} iceberg${v.icebergs.length === 1 ? "" : "s"} reported</span>`;
  }

  function renderMissions() {
    $("#missions").innerHTML = state.today.missions.map(m => {
      const def = TG.MISSIONS[m.id];
      const [value, target, unit] = TG.missionProgress(state, m.id);
      const pct = m.state === "done" ? 100 : Math.min(100, 100 * value / target);
      const desc = m.id === "galley" ? `${def.desc} (${C.DAILY_GOAL_MIN} min)` : def.desc;
      return `<div class="mission ${m.state}">
        <div class="mission-icon">${def.icon}</div>
        <div class="mission-body">
          <div class="mission-title">${def.title}</div>
          <div class="mission-desc">${desc}</div>
          <div class="progress"><div style="width:${pct}%"></div></div>
          <div class="mission-meta"><span>${m.state === "done" ? "Complete" : `${Math.min(value, target)} / ${target} ${unit}`}</span>
            <span class="reward">${def.reward}</span><span class="penalty">If failed: ${def.penalty}</span></div>
        </div>
        ${m.state !== "active" ? `<div class="stamp">${m.state === "done" ? "DONE" : "FAILED"}</div>` : ""}
      </div>`;
    }).join("") + `<p class="note">Unfinished orders fail at midnight.</p>`;
  }

  function renderLog() {
    $("#log").innerHTML = state.log.slice(0, 40).map(e => {
      const d = new Date(e.ms);
      return `<li class="${e.kind}"><span class="log-time">${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${time(d)}</span>${esc(e.text)}</li>`;
    }).join("");
  }

  function renderManifest() {
    const v = state.voyage;
    const rows = Object.keys(TG.PASSENGERS).map(cls =>
      `<tr><td>${TG.CLASS_NAMES[cls]}</td><td>${fmt(TG.PASSENGERS[cls])}</td><td>${fmt(v.aboard[cls])}</td><td class="lost">${fmt(v.lost[cls])}</td></tr>`
    ).join("");
    const people = TG.NAMED.map(p => {
      const status = v.named.find(n => n.id === p.id).status;
      return `<div class="passenger ${status}">
        <div class="passenger-name">${esc(p.name)}</div>
        <div class="passenger-class">${TG.CLASS_NAMES[p.cls]}</div>
        <p>${esc(p.story)}</p>
        <div class="passenger-stamp">${status === "lost" ? "LOST AT SEA" : "ABOARD"}</div>
      </div>`;
    }).join("");
    const c = state.career;
    $("#view-manifest").innerHTML = `
      <div class="manifest">
        <table class="manifest-table">
          <thead><tr><th>Class</th><th>Embarked</th><th>Aboard</th><th>Lost</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="career">Your service record: ${c.voyages} voyage${c.voyages === 1 ? "" : "s"} completed ·
          ${fmt(c.delivered)} souls delivered · ${fmt(c.lost)} lost · ${c.sunk} ship${c.sunk === 1 ? "" : "s"} sunk</div>
        <h3>Notable passengers</h3>
        <div class="passengers">${people}</div>
      </div>`;
  }

  function renderRewards() {
    const c = state.career, r = TG.rank(c.xp);
    $("#chip-rank").textContent = `⚓ ${r.name}`;
    $("#chip-coins").textContent = `\u{1FA99} ${fmt(c.coins)}`;
    $("#chip-streak").textContent = `\u{1F525} ${c.streak} day${c.streak === 1 ? "" : "s"}`;
    $("#chip-streak").classList.toggle("hot", c.streak >= 3);

    $("#cabin-rank").innerHTML = `
      <div class="rank-name">${r.name}</div>
      <div class="xp-bar"><div style="width:${Math.round(r.progress * 100)}%"></div></div>
      <div class="small">${r.next ? `${fmt(r.toNext)} XP to ${r.next}` : "The highest rank at sea"}</div>
      <dl class="stats">
        <dt>Coins</dt><dd>\u{1FA99} ${fmt(c.coins)}</dd>
        <dt>Study streak</dt><dd>\u{1F525} ${c.streak} day${c.streak === 1 ? "" : "s"}</dd>
        <dt>Miles sailed</dt><dd>${fmt(c.nm)} nm</dd>
        <dt>Crossings</dt><dd>${c.voyages}</dd>
        <dt>Souls delivered</dt><dd>${fmt(c.delivered)}</dd>
        <dt>Icebergs dodged</dt><dd>${c.dodged}</dd>
      </dl>
      <p class="small">Earn coins by studying: about 1 for every 2 focused minutes, bonuses for 3-star sessions,
        completed orders, achievements and arriving in New York.</p>
      <h3>Voyage archive</h3>
      ${c.archive.length ? `<ol class="archive">${c.archive.slice(0, 8).map(a => `<li>
        <b>Voyage ${a.voyage}: ${TG.ENDINGS[a.ending].title}</b>
        <small>${a.date} · ${Math.floor(a.studyMin / 60)} h ${a.studyMin % 60} min studied · ${fmt(a.saved)} saved · ${a.distractions} distractions</small>
      </li>`).join("")}</ol>` : `<p class="small">Finished voyages will be recorded here.</p>`}`;

    $("#shop").innerHTML = TG.UPGRADES.map(u => {
      const owned = c.upgrades[u.id], locked = u.requires && !c.upgrades[u.requires];
      const label = owned ? "Fitted" : locked ? "Needs previous" : `\u{1FA99} ${u.price}`;
      return `<div class="shop-item ${owned ? "owned" : ""}">
        <span class="shop-icon">${u.icon}</span>
        <span class="shop-text"><b>${esc(u.name)}</b><small>${esc(u.desc)}</small></span>
        <button data-buy="upgrade:${u.id}" ${owned || locked || c.coins < u.price ? "disabled" : ""}>${label}</button>
      </div>`;
    }).join("");

    $("#paint").innerHTML = ["hull", "funnel"].map(kind => `<div class="paint-row"><span class="small">${kind === "hull" ? "Hull" : "Funnels"}</span>
      ${TG.LIVERIES[kind].map(p => {
        const owned = c.owned[kind].includes(p.id), on = c.livery[kind] === p.id;
        return `<button data-buy="${kind}:${p.id}" class="swatch ${on ? "on" : ""}" title="${esc(p.name)}"
          ${!owned && c.coins < p.price ? "disabled" : ""}>
          <span style="background:#${p.color.toString(16).padStart(6, "0")}${p.top !== undefined ? `;border-top:5px solid #${p.top.toString(16).padStart(6, "0")}` : ""}"></span>
          ${esc(p.name)}<small>${on ? "In use" : owned ? "Owned" : `\u{1FA99} ${p.price}`}</small></button>`;
      }).join("")}</div>`).join("");

    $("#achievements").innerHTML = TG.ACHIEVEMENTS.map(a => {
      const got = c.achievements.includes(a.id);
      return `<div class="ach ${got ? "got" : ""}" title="${esc(a.desc)}"><span>${a.icon}</span><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`;
    }).join("");
  }

  function renderAll() {
    renderRewards();
    renderStory();
    $("#voyage-no").textContent = `No. ${state.voyage.number}`;
    const breached = state.voyage.compartments.filter(c => c.breached).length;
    $("#damage-btn").classList.toggle("alert", breached > 0);
    $("#damage-btn").textContent = breached ? `⚓ Damage control (${breached} breached!)` : "⚓ Damage control";
    chart.render(state);
    ship.render(state, isNight());
    renderTelegraph();
    renderGauges();
    renderSouls();
    renderLeg();
    renderMissions();
    renderLog();
    renderManifest();
  }

  // ---------------------------------------------------------------- overlays
  const BERG_SCENE = hit => `
    <svg viewBox="0 0 600 240" class="berg-scene ${hit ? "hit" : ""}" aria-hidden="true">
      <defs><linearGradient id="night-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0a121e"/><stop offset="1" stop-color="#2a3b50"/></linearGradient></defs>
      <rect width="600" height="240" fill="url(#night-sky)"/>
      ${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 149) % 600}" cy="${(i * 53) % 150}" r="${i % 4 ? 0.8 : 1.5}" fill="#e8e2cf"/>`).join("")}
      <g class="berg-group">
        <polygon points="190,180 240,92 268,112 300,52 342,118 372,100 420,180" class="berg-light"/>
        <polygon points="300,52 342,118 372,100 420,180 318,180" class="berg-dark"/>
      </g>
      <rect y="176" width="600" height="64" fill="#0d1a28"/>
      <path d="M0,190 q25,-4 50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0" class="night-wave"/>
      <rect y="150" width="600" height="40" class="fog"/>
      <path d="M0,240 L0,196 L150,214 L260,240 Z" fill="#050505"/>
      <path d="M0,190 L160,208" stroke="#3a3a3a" stroke-width="3"/>
    </svg>`;

  function overlayContent(o) {
    const v = state.voyage;
    switch (o.kind) {
      case "welcome":
      case "mode":
        return {
          title: o.kind === "welcome" ? "FOCUS: The Last Voyage" : `Voyage ${v.number}`,
          body: `${o.kind === "welcome" ? `<p class="tagline-big">Study hard. Keep her afloat.</p>` : ""}
            <p>2,215 souls are sailing from Southampton to New York, and <b>the ship only moves while you study</b>.
            Every focused minute carries her ${TG.stat(state, "nmPerMin")} nautical miles closer.</p>
            <ul class="report">
              <li><b>Study sessions</b> sail the ship. Ring <i>FULL AHEAD</i> on the engine telegraph to start one.</li>
              <li><b>Honest check-ins</b> after each session keep the wireless room sharp, and the wireless will matter.</li>
              <li><b>Breaks</b> are when passengers come to talk. Their stories change how the voyage ends.</li>
              <li><b>Distractions</b> become ship trouble: phones bring icebergs, entertainment starts fires.</li>
            </ul>
            ${o.kind === "welcome" && C.SIMULATOR ? `<p class="small">Until the Study Monitor is connected, the simulator panel at the bottom stands in for the
            webcam. Switch to <i>Fast</i> to watch a voyage unfold quickly.</p>` : ""}
            <h3>Choose how to sail</h3>`,
          choices: [
            { label: "Change history (recommended)", note: "Prepare well enough and the ship can avoid the iceberg.", run: () => TG.setMode(state, "change") },
            { label: "Historical mode (hard)", note: "The collision always happens. Save as many as you can.", run: () => TG.setMode(state, "historical") },
          ],
        };
      case "chapter": {
        const ch = TG.CHAPTERS[o.chapter];
        return {
          title: `Chapter ${o.chapter} · ${ch.title}`,
          body: `${ch.text.map(p => `<p>${esc(p.replace("{captain}", TG.CAPTAIN))}</p>`).join("")}
            <p class="goal"><b>Goal:</b> ${esc(ch.goal)}</p>
            ${o.chapter === 3 ? `<p class="small">Bridge readiness is ${TG.readiness(state)}% right now. It needs ${TG.READINESS_NEEDED}% by Sunday night.</p>` : ""}`,
          button: "Onward",
        };
      }
      case "warning":
        return o.clear ? {
          title: "Wireless: Ice Warning",
          body: `<div class="telegram"><div>FROM: ${esc(o.ship.toUpperCase())}</div><div>TO: R.M.S. TITANIC</div><p>${esc(o.text.toUpperCase())}</p></div>
            <p class="small">Warnings heard so far: ${v.warnings.clear} of ${TG.WARNINGS.length}. Each one raises bridge readiness.</p>`,
          button: "Take it to the bridge",
        } : {
          title: "Wireless: Message Garbled", danger: true,
          body: `<div class="telegram garbled"><div>FROM: ${esc(o.ship.toUpperCase())}</div><p>…ICE… 4–2°N … BE…G… ST…</p></div>
            <p>The operators were too swamped to copy it. Wireless is at <b>${Math.round(v.wireless)}%</b>; warnings only come through at 40% or more.</p>
            <p class="small">Raise it with honest self-checks after your study sessions.</p>`,
          button: "Understood",
        };
      case "decision": {
        const extra = Math.round((TG.route.fateNm - v.distance) / TG.stat(state, "nmPerMin") * 0.25);
        return {
          title: "Your decision, Officer",
          body: `<p>The ice warnings are real. ${TG.CAPTAIN} asks for your recommendation.</p>
            <p><b>Slow down</b> and the ship covers 4 nm per focused minute instead of 5 until the ice is behind us,
            about <b>${extra} extra minutes of study</b>, but bridge readiness rises by 20%.</p>
            <p><b>Keep full speed</b> and she stays on schedule, but you'll need near-perfect lookouts and wireless to be safe.</p>`,
          choices: [
            { label: "Slow down for the ice", run: () => TG.decideSpeed(state, true) },
            { label: "Keep full speed", run: () => TG.decideSpeed(state, false) },
          ],
        };
      }
      case "scene": {
        const sc = TG.SCENES.find(x => x.id === o.id), who = TG.NAMED.find(p => p.id === sc.who);
        return {
          title: sc.title,
          body: `<p class="who">${esc(who.name)} · <span>${TG.CLASS_NAMES[who.cls]}</span></p><p>${esc(sc.text)}</p>`,
          choices: sc.choices.map((c, i) => ({ label: c.label, run: () => TG.choose(state, sc.id, i) })),
        };
      }
      case "fate": {
        const r = `Bridge readiness was <b>${o.readiness}%</b>.`;
        if (o.outcome === "avoided") return {
          title: "She swings clear!", scene: BERG_SCENE(false),
          body: `<p>11:40 PM, Sunday 14 April. “Iceberg, right ahead!” Your lookouts saw it early, the ship was already slowed, and she turns in time.
            The iceberg slides past the starboard side close enough to touch.</p><p>${r} <b>History has changed.</b></p>`,
          button: "Steady as she goes",
        };
        if (o.outcome === "glancing") return {
          title: "A glancing blow", scene: BERG_SCENE(true), danger: true,
          body: `<p>11:40 PM. She almost made the turn. The ice scrapes along the starboard bow and opens several compartments, but not enough to sink her.</p>
            <p>${r} Keep studying: every ${C.REPAIR_MIN} focused minutes the carpenters seal one breach.</p>`,
          button: "Man the pumps!",
        };
        return {
          title: "Iceberg, right ahead!", scene: BERG_SCENE(true), danger: true,
          body: `<p>11:40 PM, Sunday 14 April. Too late to turn. The iceberg tears along the starboard side and opens the forward compartments to the sea.</p>
            <p>${r}${v.mode === "historical" ? " In historical mode the collision was always coming. What happens next is up to you." : ""}</p>`,
          button: "What now?",
        };
      }
      case "night": {
        const n = v.night;
        return {
          title: "The Night", danger: true,
          body: `<p>The carpenter's report is final: <b>she will sink.</b> The real ship took 2 hours and 40 minutes.</p>
            <ul class="report">
              <li>Ring <b>FULL AHEAD</b> to begin the emergency watch. Every focused minute loads more people into the ${n.totalBoats} lifeboats.</li>
              <li>Every distraction costs <b>5 minutes</b> you don't have.</li>
              <li>The night waits for you: its clock only runs while you study.</li>
            </ul>
            <p class="small">Your earlier choices still matter: a clear wireless brings the rescue ship sooner, and the passengers you helped will help others.</p>`,
          button: "To the boats!",
        };
      }
      case "iceberg":
        return o.hit ? {
          title: "Iceberg, right ahead!",
          scene: BERG_SCENE(true), danger: true,
          body: `<p>Too late to turn. We struck it. <b>Compartment${o.compartments.length > 1 ? "s" : ""} ${o.compartments.join(", ")}</b>
            ${o.compartments.length > 1 ? "are" : "is"} breached and taking on water.</p>
            <p>Every ${C.REPAIR_MIN} focused minutes, the carpenters seal one breach. A breached compartment fills up in
            ${Math.round(1 / C.WATER_PER_HOUR)} hours, then spills over the bulkhead into the next one.
            If ${TG.stat(state, "sinkAt")} compartments flood, she will sink.</p>`,
          button: "Man the pumps!",
        } : {
          title: "Iceberg spotted in time",
          scene: BERG_SCENE(false),
          body: `<p>Your sharp-eyed lookouts saw it early. Hard a-starboard, and we slipped past with yards to spare.</p>
            <p>A well-rested lookout is your best defence. Every phone sighting makes them worse.</p>`,
          button: "Steady as she goes",
        };
      case "port": {
        const p = TG.route.ports[o.port];
        return {
          title: `Greetings from ${p.port}`,
          postcard: true,
          body: `<p class="postcard-country">${p.country}</p><p>${p.fact}</p>
            <p><b>The bunkers are coaled and the stores restocked to 100%.</b></p>`,
          button: "Cast off",
        };
      }
      case "report": {
        const stars = [1, 2, 3].map(i => `<span class="${i <= o.stars ? "lit" : ""}">★</span>`).join("");
        const distractions = o.phone + o.screen;
        const r = TG.rank(state.career.xp);
        return {
          title: "Session Report",
          body: `<div class="report-stars">${stars}</div>
            <table class="report-table">
              <tr><td>Focused study</td><td>${o.minutes} min</td></tr>
              <tr><td>Distance sailed</td><td>${fmt(o.nm)} nm</td></tr>
              <tr><td>Distractions</td><td>${distractions ? `${distractions} (${o.phone} phone, ${o.screen} screen)` : "None, well done!"}</td></tr>
              <tr class="earn"><td>Coins earned</td><td>+${o.coins} \u{1FA99}</td></tr>
              <tr class="earn"><td>Experience</td><td>+${o.xp} XP</td></tr>
            </table>
            ${o.rankAfter !== o.rankBefore ? `<p class="promotion">Promoted to <b>${o.rankAfter}</b>!</p>` : ""}
            <div class="xp-bar"><div style="width:${Math.round(r.progress * 100)}%"></div></div>
            <p class="small center">${r.next ? `${fmt(r.toNext)} XP to ${r.next}` : "Admiral of the Fleet"}
              ${o.stars < 3 ? " &middot; Tip: 50+ minutes with no distractions earns all 3 stars." : ""}</p>
            <div class="checkin">
              <h3>Study check-in</h3>
              ${o.goal ? `<p>Did you finish: <b>${esc(o.goal)}</b>?</p>
                <div class="answers">${answer(o, "goal", "done", "Yes")}${answer(o, "goal", "partly", "Partly")}${answer(o, "goal", "no", "Not yet")}</div>` : ""}
              <p>Without your notes, could you explain ${o.subject ? `<b>${esc(o.subject)}</b>` : "what you just studied"} to a friend?</p>
              <div class="answers">${answer(o, "explain", "yes", "Yes")}${answer(o, "explain", "somewhat", "Somewhat")}${answer(o, "explain", "no", "Not yet")}</div>
              <p class="small">Be honest: "Not yet" is fine, and it tells you what to revise. Check-ins keep the wireless room sharp.</p>
            </div>`,
          button: "Back to the bridge",
          onClose: () => { if (o.answers) TG.selfCheck(state, o.answers); },
        };
      }
      case "dawn":
        return {
          title: `Dawn report · Day ${TG.voyageDay(state)}`,
          body: `<ul class="report">${o.lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>
            <p>New orders have been posted for today.</p>`,
          button: "Carry on",
        };
      case "ending": {
        const e = TG.ENDINGS[o.ending], n = v.night;
        const letters = TG.NAMED.filter(p => v.named.find(x => x.id === p.id).status === "aboard")
          .map(p => `<blockquote class="letter">“${esc(p.letter)}”<cite>${esc(p.name)}</cite></blockquote>`).join("");
        const lostNamed = TG.NAMED.filter(p => v.named.find(x => x.id === p.id).status === "lost").map(p => esc(p.name));
        const a = state.career.archive[0] || {};
        return {
          title: e.title, danger: o.ending === "tragedy",
          body: `<p class="ending-label">${o.ending === "safe" ? "Ending" : "The night of 14 April"} · Voyage ${v.number} · ${v.mode === "historical" ? "Historical mode" : "Change history"}</p>
            <p>${esc(e.text)}</p>
            <p class="big-number">${fmt(o.saved)} <small>of 2,215 souls ${o.ending === "safe" ? "delivered to New York" : "saved"}</small></p>
            ${n && n.help && n.help.length ? `<ul class="report">${n.help.map(h => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}
            ${n && n.rescue ? `<p class="small">Your wireless operators' clear distress calls brought the rescue ship sooner: ${n.rescue} more lives.</p>` : ""}
            ${lostNamed.length ? `<p class="memorial">In memory of ${lostNamed.join(", ")}.</p>` : ""}
            <h3>Voyage archive</h3>
            <table class="report-table">
              <tr><td>Days at sea</td><td>${a.days}</td></tr>
              <tr><td>Focused study</td><td>${Math.floor(a.studyMin / 60)} h ${a.studyMin % 60} min</td></tr>
              <tr><td>Distractions</td><td>${a.distractions}</td></tr>
              <tr><td>Ice warnings heard</td><td>${a.warnings} of ${TG.WARNINGS.length}</td></tr>
              ${a.readiness !== null ? `<tr><td>Bridge readiness at the ice</td><td>${a.readiness}%</td></tr>` : ""}
            </table>
            ${letters ? `<h3>Letters from your passengers</h3>${letters}` : ""}`,
          button: "Begin a new voyage", next: true,
        };
      }
    }
    return { title: "", body: "", button: "Close" };
  }

  /** A toggle button for the study check-in; the choice is kept on the overlay until it closes. */
  function answer(o, group, value, label) {
    const on = o.answers && o.answers[group] === value;
    return `<button class="answer ${on ? "on" : ""}" data-answer="${group}:${value}">${label}</button>`;
  }

  function showOverlay() {
    const box = $("#overlay");
    if (!box.hidden || !state.overlays.length) return;
    if (document.querySelector(".cutscene.on")) return;   // let the cinematic finish first
    const raw = state.overlays[0];
    const o = overlayContent(raw);
    const close = () => {
      state.overlays.shift();
      if (o.next) TG.newVoyage(state);
      box.hidden = true;
      dirty = true;
      TG.save(state);
    };
    const actions = o.choices
      ? `<div class="choices">${o.choices.map((c, i) => `<button class="brass-btn choice" data-choice="${i}">${esc(c.label)}${c.note ? `<small>${esc(c.note)}</small>` : ""}</button>`).join("")}</div>`
      : `<button class="brass-btn" id="overlay-btn">${o.button}</button>`;
    box.innerHTML = `<div class="modal ${o.postcard ? "postcard" : ""} ${o.danger ? "danger" : ""}" role="dialog" aria-modal="true">
      ${o.scene || ""}
      ${o.postcard ? `<div class="stamp-box">&#9875;<span>1d</span></div><div class="postmark">${esc(state.voyage ? TG.shipDate(state).getFullYear() : "")}</div>` : ""}
      <h2>${o.title}</h2>
      <div class="modal-body">${o.body}</div>
      ${actions}
    </div>`;
    box.hidden = false;

    box.querySelectorAll("[data-answer]").forEach(b => b.addEventListener("click", () => {
      const [group, value] = b.dataset.answer.split(":");
      raw.answers = { ...raw.answers, [group]: value };
      box.querySelectorAll(`[data-answer^="${group}:"]`).forEach(x => x.classList.toggle("on", x === b));
    }));

    const ok = $("#overlay-btn");
    if (ok) {
      ok.focus({ preventScroll: true });   // long cards (endings) should open at the top
      ok.addEventListener("click", () => { if (o.onClose) o.onClose(); close(); });
    }
    box.querySelectorAll("[data-choice]").forEach(b => b.addEventListener("click", () => {
      const result = o.choices[Number(b.dataset.choice)].run();
      if (typeof result !== "string" || !result) return close();
      // Show what the choice led to, then continue
      box.querySelector(".modal-body").innerHTML += `<p class="result">${esc(result)}</p>`;
      box.querySelector(".choices").outerHTML = `<button class="brass-btn" id="overlay-btn">Continue</button>`;
      $("#overlay-btn").addEventListener("click", close);
    }));
  }

  // ---------------------------------------------------------------- main loop
  let lastSave = 0;
  function loop() {
    if (TG.tick(state)) dirty = true;
    renderClock();
    if (dirty) {
      renderAll();
      dirty = false;
    }
    showOverlay();
    if (Date.now() - lastSave > 2000) {
      TG.save(state);
      lastSave = Date.now();
    }
  }
  loop();
  setInterval(loop, 250);
  window.addEventListener("beforeunload", () => TG.save(state));

  // For debugging in the browser console, and for the Study Monitor bridge later.
  TG.state = () => state;
  TG.send = act;
})();
