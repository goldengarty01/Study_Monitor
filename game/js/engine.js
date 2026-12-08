/* Game rules.

   Everything that changes the game goes through TG.handle(state, event). The simulator
   panel sends these events now; later the Study Monitor will send the same ones:
     session_start, session_end, focus_minute, phone, screen, eyes_closed, away

   Time-based dangers (food running out, compartments filling) follow the game clock,
   which runs at real time (or faster in the simulator). */
(function () {
  const C = TG.CONFIG;
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const SAVE_KEY = "titanic-voyage-v1";
  const CLASSES = ["first", "second", "third", "crew"];

  // ---------------------------------------------------------------- route geometry
  function nmBetween([lon1, lat1], [lon2, lat2]) {
    const r = Math.PI / 180;
    const a = Math.sin((lat2 - lat1) * r / 2) ** 2 +
      Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
    return 2 * 3440.065 * Math.asin(Math.sqrt(a));
  }

  const cumulative = [0];
  for (let i = 1; i < TG.ROUTE.length; i++) {
    cumulative.push(cumulative[i - 1] + nmBetween(TG.ROUTE[i - 1].at, TG.ROUTE[i].at));
  }

  TG.route = {
    cumulative,
    total: cumulative[cumulative.length - 1],
    ports: TG.ROUTE.map((p, i) => (p.port ? { ...p, nm: cumulative[i], index: i } : null)).filter(Boolean),
    /** Position along the route `nm` miles from Southampton: { at: [lon, lat], seg } */
    pointAt(nm) {
      nm = Math.max(0, Math.min(nm, this.total));
      let i = 0;
      while (i < cumulative.length - 2 && cumulative[i + 1] < nm) i++;
      const span = cumulative[i + 1] - cumulative[i] || 1;
      const t = (nm - cumulative[i]) / span;
      const [a, b] = [TG.ROUTE[i].at, TG.ROUTE[i + 1].at];
      return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], seg: i };
    },
  };

  // Where on our route the real ship met the iceberg
  let bestFate = Infinity;
  for (let nm = 0; nm <= TG.route.total; nm += 1) {
    const d = nmBetween(TG.route.pointAt(nm).at, TG.FATE.at);
    if (d < bestFate) { bestFate = d; TG.route.fateNm = nm; }
  }

  // ---------------------------------------------------------------- events
  // Sound, cutscenes and the UI listen here: depart, arrive, iceberg, sink, mission, achievement,
  // session_start, session_end, distraction, purchase, chapter, warning, fate, night, lifeboat, choice, ending.
  const listeners = {};
  TG.on = (type, fn) => (listeners[type] = listeners[type] || []).push(fn);
  function emit(type, data) {
    for (const fn of listeners[type] || []) {
      try { fn(data); } catch (e) { console.error(e); }
    }
  }

  // ---------------------------------------------------------------- helpers
  const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
  const sum = obj => Object.values(obj).reduce((a, b) => a + b, 0);

  /** Values that shipyard upgrades change. */
  function stat(s, key) {
    const u = s.career.upgrades;
    switch (key) {
      // Slowing down for the ice costs a fifth of the speed until the danger is past
      case "nmPerMin": return (u.boilers ? 6 : C.NM_PER_FOCUS_MIN) * (s.voyage.slowed && !s.voyage.fate ? 0.8 : 1);
      case "coalRange": return u.bunkers ? 2400 : C.COAL_RANGE_NM;
      case "foodPerDay": return u.coldstore ? 13 : C.FOOD_PER_DAY;
      case "sinkAt": return u.bulkheads ? 6 : C.SINK_AT_FLOODED;
      case "lifeboats": return u.lifeboats2 ? 2215 : u.lifeboats1 ? 1800 : C.LIFEBOAT_SEATS;
      case "spotBonus": return u.binoculars ? 20 : 0;
    }
    throw new Error(`unknown stat ${key}`);
  }
  TG.stat = stat;

  function careerDefaults(c = {}) {
    return {
      voyages: 0, delivered: 0, lost: 0, sunk: 0, coins: 0, xp: 0, streak: 0, lastStudyDay: null, nm: 0, dodged: 0,
      achievements: [], upgrades: {}, livery: { hull: "black", funnel: "buff" }, owned: { hull: ["black"], funnel: ["buff"] },
      archive: [], subjects: [],
      ...c,
    };
  }

  /** Story fields, also filled in for saves from before the story existed. */
  function storyDefaults(v) {
    return {
      mode: "change", chapter: 1, wireless: 60, warnings: { next: 0, clear: 0, garbled: 0 },
      slowed: false, speedDecision: null, flags: {}, scenesSeen: [], fate: null, night: null, ending: null,
      studyMin: 0, distractions: 0,
      ...v,
    };
  }

  /** Lookouts, wireless, morale, warnings heard and speed together decide what happens at the iceberg. */
  TG.readiness = function (s) {
    const v = s.voyage;
    const binoculars = v.flags.binoculars || s.career.upgrades.binoculars;
    return Math.round(clamp(v.lookout * 0.3 + v.wireless * 0.25 + v.morale * 0.1 +
      (v.warnings.clear / TG.WARNINGS.length) * 20 + (v.slowed ? 20 : 0) + (binoculars ? 10 : 0)));
  };

  TG.rank = function (xp) {
    let i = 0;
    while (i < TG.RANKS.length - 1 && xp >= TG.RANKS[i + 1][0]) i++;
    const [from, name] = TG.RANKS[i], next = TG.RANKS[i + 1];
    return { name, index: i, next: next && next[1], toNext: next ? next[0] - xp : 0,
      progress: next ? (xp - from) / (next[0] - from) : 1 };
  };

  function gameDay(s) {
    const ms = s.clock.gameMs;
    return Math.floor((ms - new Date(ms).getTimezoneOffset() * MIN) / DAY);   // local calendar day
  }

  function log(s, text, kind = "info", toast = false) {
    s.log.unshift({ ms: s.clock.gameMs, text, kind });
    s.log.length = Math.min(s.log.length, 200);
    if (toast && TG.notify) TG.notify(text, kind);
  }

  const overlay = (s, o) => s.overlays.push(o);

  TG.aboard = s => sum(s.voyage.aboard);
  TG.flooded = s => s.voyage.compartments.filter(c => c.water >= 1).length;
  TG.hullIntegrity = s => {
    const water = s.voyage.compartments.reduce((a, c) => a + c.water, 0);
    return clamp(100 * (1 - water / stat(s, "sinkAt")));
  };
  TG.gameDay = gameDay;
  TG.shipDate = s => {
    const [y, m, d] = C.START_DATE;
    const day = new Date(y, m, d + (gameDay(s) - s.voyage.startDay));
    const clock = new Date(s.clock.gameMs);
    day.setHours(clock.getHours(), clock.getMinutes());
    return day;
  };
  TG.voyageDay = s => gameDay(s) - s.voyage.startDay + 1;

  // ---------------------------------------------------------------- creation
  // The one iceberg that matters waits at its historical position (TG.route.fateNm); others come from phone use.
  function newVoyage(number, day) {
    return storyDefaults({
      number, status: "sailing", startDay: day, distance: 0, legPort: 0,
      coal: 100, food: 100, health: 100, morale: 80, lookout: 60,
      compartments: Array.from({ length: 16 }, () => ({ water: 0, breached: false })),
      repairProgress: 0, nextIceberg: 1, icebergs: [], coalWarned: false,
      aboard: { ...TG.PASSENGERS }, lost: { first: 0, second: 0, third: 0, crew: 0 },
      named: TG.NAMED.map(p => ({ id: p.id, status: "aboard" })),
    });
  }

  function newDay(s, day) {
    const pool = Object.keys(TG.MISSIONS).filter(id => id !== "galley");
    const picks = [];
    while (picks.length < 2) {
      const id = pool[Math.floor(Math.random() * pool.length)];
      if (!picks.includes(id)) picks.push(id);
    }
    return { day, focus: 0, sessions25: 0, missions: ["galley", ...picks].map(id => ({ id, state: "active" })) };
  }

  TG.newGame = function () {
    const now = Date.now();
    const s = {
      version: 1,
      clock: { gameMs: now, lastRealMs: now, speed: 1 },
      voyage: null, session: null, today: null, yesterdayFocus: 0,
      career: careerDefaults(),
      log: [], overlays: [],
    };
    s.voyage = newVoyage(1, gameDay(s));
    s.today = newDay(s, gameDay(s));
    log(s, "The R.M.S. Titanic is moored at Southampton. 2,215 souls aboard await your orders.");
    overlay(s, { kind: "welcome" });
    return s;
  };

  TG.newVoyage = function (s) {
    s.session = null;
    s.voyage = newVoyage(s.voyage.number + 1, gameDay(s));
    s.today = newDay(s, gameDay(s));
    log(s, `Voyage ${s.voyage.number} begins. A fresh ship and 2,215 new souls wait at Southampton.`);
    overlay(s, { kind: "mode" });
  };

  /** "change": your preparation can avoid the iceberg. "historical": the collision always happens. */
  TG.setMode = function (s, mode) {
    s.voyage.mode = mode === "historical" ? "historical" : "change";
    overlay(s, { kind: "chapter", chapter: 1 });
    emit("chapter", 1);
  };

  TG.save = function (s) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* private mode etc. */ }
  };

  TG.load = function () {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.version === 1) {
        s.career = careerDefaults(s.career);   // saves from before rewards existed
        s.voyage = storyDefaults(s.voyage);    // ...and from before the story existed
        return s;
      }
    } catch (e) { /* no save or unreadable */ }
    return null;
  };

  TG.wipe = function () {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  };

  // ---------------------------------------------------------------- events
  TG.handle = function (s, ev) {
    const v = s.voyage;
    if (ev.type === "session_end") return endSession(s);
    if (v.status !== "sailing" && v.status !== "night") return;

    if (ev.type === "session_start") {
      if (s.session) return;
      const subject = String(ev.subject || "").trim().slice(0, 60), goal = String(ev.goal || "").trim().slice(0, 120);
      s.session = { minutes: 0, nm: 0, phone: 0, screen: 0, sincePhone: 0, subject, goal };
      if (subject && !s.career.subjects.includes(subject)) s.career.subjects = [subject, ...s.career.subjects].slice(0, 12);
      log(s, v.night ? "Emergency watch begins. Every focused minute gets more people into the boats."
        : `Engine telegraph rung: FULL AHEAD.${subject ? ` Studying: ${subject}.` : ""} The stokers fire the boilers.`);
      emit("session_start");
      return;
    }
    if (ev.type === "focus_minute") {
      if (!s.session) TG.handle(s, { type: "session_start" });
      return v.night ? nightMinute(s) : focusMinute(s);
    }
    if (!s.session) return;   // distractions only matter while you're meant to be studying
    v.distractions++;

    if (v.night) {
      // On the night there is no worse cost than lost time
      const lost = ev.type === "eyes_closed" ? 3 : 5;
      v.night.minutesLeft = Math.max(0, v.night.minutesLeft - lost);
      if (ev.type === "phone") s.session.phone++;
      if (ev.type === "screen") s.session.screen++;
      log(s, `Precious minutes lost (−${lost} min). The water is still rising.`, "danger", true);
      emit("distraction", { type: ev.type });
      if (v.night.minutesLeft <= 0) resolveNight(s);
      return;
    }

    if (ev.type === "phone") {
      s.session.phone++;
      s.session.sincePhone = 0;
      v.lookout = clamp(v.lookout - 15);
      const at = v.distance + 30 + Math.random() * 50;
      if (at < TG.route.total) v.icebergs.push({ id: v.nextIceberg++, at });
      log(s, "Phone sighted on the bridge! The lookouts lost focus and an iceberg drifts into our path.", "danger", true);
    } else if (ev.type === "screen") {
      s.session.screen++;
      v.coal = clamp(v.coal - 8);
      v.morale = clamp(v.morale - 5);
      log(s, "Fire in coal bunker No. 6! The stokers burned 8% of our coal putting it out.", "danger", true);
    } else if (ev.type === "eyes_closed") {
      const legStart = TG.route.ports[v.legPort].nm;
      v.distance = Math.max(legStart, v.distance - 10);
      log(s, "The helmsman dozed off. The ship drifted 10 nm off course.", "warn", true);
    } else if (ev.type === "away") {
      v.lookout = clamp(v.lookout - 5);
      log(s, "The bridge is unmanned! Officers are asking where the captain went.", "warn", true);
    }
    emit("distraction", { type: ev.type });
  };

  function focusMinute(s) {
    const v = s.voyage, se = s.session;
    const nm = v.coal > 0 ? stat(s, "nmPerMin") : C.SLOW_NM_PER_FOCUS_MIN;
    se.minutes++;
    se.sincePhone++;
    se.nm += nm;
    s.today.focus++;
    v.studyMin++;
    s.career.nm += nm;
    if (s.career.nm >= 1000) unlock(s, "miles_1000");
    checkStreak(s);
    v.lookout = clamp(v.lookout + 0.2);
    v.coal = clamp(v.coal - nm * 100 / stat(s, "coalRange"));
    if (v.coal === 0 && !v.coalWarned) {
      v.coalWarned = true;
      log(s, "The coal bunkers are empty! We crawl along at 2 nm a minute. Complete Coal Loading to refuel.", "danger", true);
    }

    repairTick(s);
    sail(s, nm);
    if (v.status !== "sailing") return;

    if (se.minutes >= 50) complete(s, "coal");
    if (se.sincePhone >= 45) complete(s, "lookout");
    if (se.minutes >= 90) complete(s, "overdrive");
    if (s.today.focus >= C.DAILY_GOAL_MIN) complete(s, "galley");
    if (s.today.focus >= ballroomTarget(s)) complete(s, "ballroom");
  }

  function endSession(s) {
    const se = s.session;
    if (!se) return;
    s.session = null;
    if (se.minutes >= 25) s.today.sessions25++;
    if (s.voyage.status === "sailing") {
      if (se.minutes >= 30 && se.screen === 0) complete(s, "hull");
      if (s.today.sessions25 >= 2) complete(s, "medical");
    }
    log(s, `Telegraph rung: STOP. Session over after ${se.minutes} focused min and ${Math.round(se.nm)} nm.`);
    if (se.minutes < 1) return;

    // Report card: up to 3 stars, coins and experience
    const clean = se.phone + se.screen === 0;
    const stars = (se.minutes >= 25 ? 1 : 0) + (se.minutes >= 50 ? 1 : 0) + (se.minutes >= 25 && clean ? 1 : 0);
    const coins = Math.round(se.minutes / 2) + stars * 5 + (clean && se.minutes >= 10 ? Math.round(se.minutes / 4) : 0);
    const xp = se.minutes + stars * 5;
    const c = s.career, rankBefore = TG.rank(c.xp).name;
    c.coins += coins;
    c.xp += xp;
    const rankAfter = TG.rank(c.xp).name;
    if (rankAfter !== rankBefore) log(s, `Promoted to ${rankAfter}!`, "good", true);

    unlock(s, "first_session");
    if (se.minutes >= 50) unlock(s, "deep_50");
    if (se.minutes >= 50 && se.phone === 0) unlock(s, "no_phone_50");
    if (se.minutes >= 90) unlock(s, "overdrive");

    const report = { kind: "report", minutes: se.minutes, nm: Math.round(se.nm), phone: se.phone, screen: se.screen,
      stars, coins, xp, rankBefore, rankAfter, subject: se.subject, goal: se.goal };
    overlay(s, report);
    emit("session_end", report);

    // Break time: a passenger may want a word
    const v = s.voyage;
    const scene = TG.SCENES.find(sc => sc.chapter <= v.chapter && !v.scenesSeen.includes(sc.id));
    if (scene && v.status === "sailing") overlay(s, { kind: "scene", id: scene.id });
  }

  // ---------------------------------------------------------------- study check-ins and choices
  /** After a session: did you finish your goal, and could you explain the topic without notes? */
  TG.selfCheck = function (s, { goal, explain }) {
    const v = s.voyage, c = s.career, notes = [];
    const wireless = { yes: 20, somewhat: 10, no: 3 }[explain];
    if (wireless) {
      v.wireless = clamp(v.wireless + wireless);
      notes.push(`wireless +${wireless}`);
    }
    const food = { done: 8, partly: 4 }[goal];
    if (food) {
      v.food = clamp(v.food + food);
      c.coins += food + 2;
      notes.push(`food +${food}, +${food + 2} coins`);
    }
    if (notes.length) log(s, `Study check-in logged: ${notes.join(", ")}.`, "good", true);
  };

  /** Pick an option in a passenger scene. Returns the result text. */
  TG.choose = function (s, sceneId, index) {
    const v = s.voyage, scene = TG.SCENES.find(x => x.id === sceneId);
    if (!scene || v.scenesSeen.includes(sceneId)) return "";
    const choice = scene.choices[index];
    v.scenesSeen.push(sceneId);
    for (const [k, amount] of Object.entries(choice.effect)) {
      if (k === "coins") s.career.coins += amount;
      else v[k] = clamp(v[k] + amount);
    }
    if (choice.flag) v.flags[choice.flag] = true;
    log(s, `${scene.title}: ${choice.result}`);
    emit("choice", { scene: sceneId, index });
    return choice.result;
  };

  /** The speed decision after the first clear ice warning. */
  TG.decideSpeed = function (s, slow) {
    const v = s.voyage;
    v.speedDecision = slow ? "slow" : "full";
    v.slowed = !!slow;
    log(s, slow ? "You order the ship slowed for the ice. She will take longer to reach the danger, and arrive better prepared."
      : "Full speed is maintained. The schedule matters to the company.", slow ? "good" : "warn", true);
  };

  // ---------------------------------------------------------------- rewards
  function unlock(s, id) {
    const c = s.career;
    if (c.achievements.includes(id)) return;
    c.achievements.push(id);
    c.coins += TG.ACHIEVEMENT_COINS;
    const a = TG.ACHIEVEMENTS.find(x => x.id === id);
    log(s, `Achievement unlocked: ${a.name} (+${TG.ACHIEVEMENT_COINS} coins).`, "good", true);
    emit("achievement", a);
  }

  /** A study day counts once you reach 25 focused minutes. */
  function checkStreak(s) {
    const c = s.career, day = gameDay(s);
    if (s.today.focus < 25 || c.lastStudyDay === day) return;
    c.streak = c.lastStudyDay === day - 1 ? c.streak + 1 : 1;
    c.lastStudyDay = day;
    log(s, `Study streak: ${c.streak} day${c.streak === 1 ? "" : "s"} running!`, "good", c.streak > 1);
    if (c.streak >= 3) unlock(s, "streak_3");
    if (c.streak >= 7) unlock(s, "streak_7");
  }

  /** Spend coins in the shipyard. kind: "upgrade", "hull" or "funnel". Returns true if it worked. */
  TG.buy = function (s, kind, id) {
    const c = s.career;
    if (kind === "upgrade") {
      const u = TG.UPGRADES.find(x => x.id === id);
      if (!u || c.upgrades[id] || (u.requires && !c.upgrades[u.requires]) || c.coins < u.price) return false;
      c.coins -= u.price;
      c.upgrades[id] = true;
      log(s, `The shipyard fitted: ${u.name}.`, "good", true);
    } else {
      const item = (TG.LIVERIES[kind] || []).find(x => x.id === id);
      if (!item) return false;
      if (!c.owned[kind].includes(id)) {
        if (c.coins < item.price) return false;
        c.coins -= item.price;
        c.owned[kind].push(id);
        log(s, `New paint: ${item.name}.`, "good", true);
      }
      c.livery[kind] = id;
    }
    if (kind === "upgrade" || TG.LIVERIES[kind].find(x => x.id === id).price) unlock(s, "shopper");
    emit("purchase", { kind, id });
    return true;
  };

  // ---------------------------------------------------------------- missions
  const ballroomTarget = s => Math.max(30, s.yesterdayFocus + 1);

  TG.missionProgress = function (s, id) {
    const se = s.session || { minutes: 0, sincePhone: 0, screen: 0 };
    switch (id) {
      case "galley": return [s.today.focus, C.DAILY_GOAL_MIN, "min today"];
      case "coal": return [se.minutes, 50, "min this session"];
      case "lookout": return [se.sincePhone, 45, "min without phone"];
      case "hull": return [se.screen ? 0 : se.minutes, 30, se.screen ? "screen alarm: start a new session" : "min, no screen alarms"];
      case "overdrive": return [se.minutes, 90, "min this session"];
      case "medical": return [s.today.sessions25, 2, "sessions of 25+ min"];
      case "ballroom": return [s.today.focus, ballroomTarget(s), "min today"];
    }
    return [0, 1, ""];
  };

  function complete(s, id) {
    const m = s.today.missions.find(x => x.id === id && x.state === "active");
    if (!m) return;
    m.state = "done";
    const v = s.voyage;
    if (id === "galley") v.food = clamp(v.food + C.GALLEY_FOOD);
    if (id === "coal") { v.coal = clamp(v.coal + 20); v.coalWarned = false; }
    if (id === "lookout") v.lookout = clamp(v.lookout + 25);
    if (id === "hull") { if (!seal(s)) v.morale = clamp(v.morale + 10); }
    if (id === "medical") v.health = clamp(v.health + 15);
    if (id === "ballroom") v.morale = clamp(v.morale + 15);
    v.morale = clamp(v.morale + 3);
    s.career.coins += 10;
    log(s, `Orders complete: ${TG.MISSIONS[id].title}. ${TG.MISSIONS[id].reward}, +10 coins.`, "good", true);
    emit("mission", { id });
    if (id === "overdrive") sail(s, 50);
  }

  function penalise(s, id, report) {
    const v = s.voyage;
    if (id === "coal" || id === "hull" || id === "overdrive") v.morale = clamp(v.morale - 5);
    if (id === "lookout") v.lookout = clamp(v.lookout - 10);
    if (id === "medical") v.health = clamp(v.health - 10);
    if (id === "ballroom") v.morale = clamp(v.morale - 8);
    report.push(`Failed orders: ${TG.MISSIONS[id].title} (${TG.MISSIONS[id].penalty}).`);
  }

  // ---------------------------------------------------------------- sailing & dangers
  function sail(s, nm) {
    const v = s.voyage;
    const nextPort = TG.route.ports[v.legPort + 1];
    const from = v.distance;
    const to = Math.min(from + nm, nextPort.nm);
    if (from === TG.route.ports[v.legPort].nm && to > from) emit("depart", { port: TG.route.ports[v.legPort], next: nextPort });
    for (const berg of v.icebergs.filter(b => b.at > from && b.at <= to).sort((a, b) => a.at - b.at)) {
      v.distance = berg.at;
      encounter(s, berg);
      if (v.status !== "sailing") return;
    }
    v.distance = to;
    hearWarnings(s);
    if (!v.fate && to >= TG.route.fateNm) {
      v.distance = TG.route.fateNm;
      return meetTheIceberg(s);
    }
    updateChapter(s);
    if (to >= nextPort.nm) arrive(s, v.legPort + 1);
  }

  // ---------------------------------------------------------------- the story
  TG.chapterFor = function (s) {
    const v = s.voyage;
    if (v.night && !v.night.done) return 4;
    if (v.fate) return 5;
    if (v.distance < TG.route.ports[2].nm) return 1;
    if (v.distance < TG.route.fateNm - TG.WARNING_ZONE_NM) return 2;
    return 3;
  };

  function updateChapter(s) {
    const v = s.voyage, ch = TG.chapterFor(s);
    if (ch === v.chapter) return;
    v.chapter = ch;
    log(s, `Chapter ${ch}: ${TG.CHAPTERS[ch].title}.`, "info");
    overlay(s, { kind: "chapter", chapter: ch });
    emit("chapter", ch);
  }

  /** Ice warnings come in by wireless; a neglected wireless room garbles them. */
  function hearWarnings(s) {
    const v = s.voyage;
    while (v.warnings.next < TG.WARNINGS.length && v.distance >= TG.route.fateNm - TG.WARNINGS[v.warnings.next].before) {
      const w = TG.WARNINGS[v.warnings.next++];
      if (v.wireless >= 40) {
        v.warnings.clear++;
        log(s, `Ice warning from the ${w.ship}: “${w.text}”`, "warn", true);
        overlay(s, { kind: "warning", ship: w.ship, text: w.text, clear: true });
        if (!v.speedDecision) overlay(s, { kind: "decision" });
        if (v.warnings.clear === TG.WARNINGS.length) unlock(s, "honest");
      } else {
        v.warnings.garbled++;
        log(s, `A message from the ${w.ship} came through garbled. The wireless room was too swamped to copy it.`, "danger", true);
        overlay(s, { kind: "warning", ship: w.ship, clear: false });
      }
      emit("warning", { clear: v.wireless >= 40 });
    }
  }

  /** Sunday night at the historical position: preparation decides what happens. */
  function meetTheIceberg(s) {
    const v = s.voyage, readiness = TG.readiness(s);
    let outcome = "struck";
    if (v.mode !== "historical") outcome = readiness >= TG.READINESS_NEEDED ? "avoided" : readiness >= 50 ? "glancing" : "struck";
    v.fate = { outcome, readiness, atMs: s.clock.gameMs };

    if (outcome === "avoided") {
      log(s, `11:40 PM. "Iceberg, right ahead!" The lookouts saw it early and she swings clear. Readiness ${readiness}%. History has changed.`, "good");
      unlock(s, "history");
    } else {
      const count = (outcome === "glancing" ? 3 : 6) + (v.flags.bunkerHidden ? 1 : 0);   // the fire-weakened bulkhead gives way
      for (let i = 0; i < count; i++) {
        v.compartments[i].breached = true;
        v.compartments[i].water = Math.max(v.compartments[i].water, outcome === "glancing" ? 0.15 : 0.5);
      }
      log(s, outcome === "glancing"
        ? `11:40 PM. A glancing blow along the starboard bow. ${count} compartments breached, but she can be saved.`
        : `11:40 PM. The iceberg tears along the starboard side. ${count} compartments are open to the sea.`, "danger");
    }
    overlay(s, { kind: "fate", outcome, readiness });
    emit("fate", { outcome, readiness });
    if (outcome === "struck") beginNight(s);
    else updateChapter(s);
  }

  // ---------------------------------------------------------------- the night
  function beginNight(s) {
    const v = s.voyage, seats = stat(s, "lifeboats");
    const boats = Math.round(seats / 59);
    v.status = "night";
    v.night = { minutesLeft: TG.NIGHT_MINUTES, loaded: 0, seats, boats: 0, totalBoats: boats, seatsPerBoat: seats / boats, done: false, saved: 0 };
    log(s, `She is going down. You have ${TG.NIGHT_MINUTES} focused minutes to get ${boats} lifeboats away.`, "danger");
    overlay(s, { kind: "night" });
    updateChapter(s);
    emit("night");
  }

  function nightMinute(s) {
    const v = s.voyage, n = v.night, se = s.session;
    se.minutes++;
    s.today.focus++;
    v.studyMin++;
    checkStreak(s);
    n.minutesLeft--;
    // Boats fill steadily: every seat loaded after about 140 focused minutes (a confident crew is quicker)
    n.loaded = Math.min(n.seats, n.loaded + n.seats / 140 * (v.morale >= 70 ? 1.1 : 1));
    while (n.boats < n.totalBoats && n.loaded >= (n.boats + 1) * n.seatsPerBoat - 0.01) {
      n.boats++;
      log(s, `Lifeboat ${n.boats} of ${n.totalBoats} lowered away with ${Math.round(n.seatsPerBoat)} aboard.`, "good", n.boats % 5 === 0);
      emit("lifeboat", n.boats);
    }
    if (n.minutesLeft <= 0 || n.boats >= n.totalBoats) resolveNight(s);
  }

  function resolveNight(s) {
    const v = s.voyage, n = v.night;
    if (n.done) return;
    n.done = true;
    const help = TG.NIGHT_HELP.filter(h => v.flags[h.flag]);
    const rescue = v.wireless >= 60 ? 250 : v.wireless >= 40 ? 120 : 0;   // a clear distress call brings the rescue ship sooner
    const total = TG.aboard(s);
    const saved = Math.min(total, Math.round(n.loaded + rescue + help.reduce((a, h) => a + h.saved, 0)));
    n.saved = saved;
    n.rescue = rescue;
    n.help = help.map(h => h.text);
    const lost = lose(s, total - saved);
    if (n.boats >= n.totalBoats) unlock(s, "every_boat");
    endSession(s);
    v.status = "sunk";
    s.career.sunk++;
    s.career.delivered += saved;
    const ending = rescue >= 250 && saved >= total * 0.6 ? "rescue" : saved >= total * 0.5 ? "survivors" : "tragedy";
    log(s, `The ship is gone. ${saved.toLocaleString()} souls saved, ${lost.toLocaleString()} lost.`, ending === "tragedy" ? "danger" : "info");
    finishStory(s, ending, { saved, lost });
    emit("sink", { lost });
  }

  function finishStory(s, ending, { saved, lost }) {
    const v = s.voyage;
    v.ending = ending;
    s.career.archive = [{
      voyage: v.number, ending, mode: v.mode, date: new Date().toISOString().slice(0, 10), days: TG.voyageDay(s),
      studyMin: v.studyMin, distractions: v.distractions, saved, lost, warnings: v.warnings.clear,
      readiness: v.fate ? v.fate.readiness : null,
    }, ...s.career.archive].slice(0, 30);
    overlay(s, { kind: "ending", ending, saved, lost });
    emit("ending", ending);
  }

  function encounter(s, berg) {
    const v = s.voyage;
    v.icebergs = v.icebergs.filter(b => b.id !== berg.id);
    if (Math.random() * 100 < v.lookout + stat(s, "spotBonus")) {
      log(s, "Lookout: \"Iceberg, right ahead!\" Spotted in time, hard a-starboard. We passed it safely.", "good", true);
      overlay(s, { kind: "iceberg", hit: false });
      if (++s.career.dodged >= 3) unlock(s, "dodge_3");
      emit("iceberg", { hit: false });
      return;
    }
    const count = 1 + (v.lookout < 30 ? 2 : Math.floor(Math.random() * 2));
    const start = Math.floor(Math.random() * (6 - count + 1));   // the bow takes the blow
    const hit = [];
    for (let i = start; i < start + count; i++) {
      v.compartments[i].breached = true;
      v.compartments[i].water = Math.max(v.compartments[i].water, 0.1);
      hit.push(i + 1);
    }
    v.morale = clamp(v.morale - 10);
    log(s, `We struck an iceberg! Compartment${hit.length > 1 ? "s" : ""} ${hit.join(", ")} breached and taking on water.`, "danger");
    overlay(s, { kind: "iceberg", hit: true, compartments: hit });
    emit("iceberg", { hit: true, compartments: hit });
  }

  function repairTick(s) {
    const v = s.voyage;
    if (!v.compartments.some(c => c.breached)) { v.repairProgress = 0; return; }
    if (++v.repairProgress >= C.REPAIR_MIN) {
      v.repairProgress = 0;
      seal(s);
    }
  }

  function seal(s) {
    const comps = s.voyage.compartments;
    let worst = -1;
    comps.forEach((c, i) => { if (c.breached && (worst < 0 || c.water > comps[worst].water)) worst = i; });
    if (worst < 0) return false;
    comps[worst].breached = false;
    log(s, `The carpenters sealed compartment ${worst + 1}. The pumps are draining it.`, "good", true);
    return true;
  }

  function hazards(s, hours) {
    const v = s.voyage;
    if (v.status !== "sailing") return;
    const comps = v.compartments;
    comps.forEach((c, i) => {
      if (c.breached) {
        const before = c.water;
        c.water = Math.min(1, c.water + hours * C.WATER_PER_HOUR);
        if (before < 1 && c.water >= 1) {
          log(s, `Compartment ${i + 1} is completely flooded!`, "danger", true);
          // The bulkheads stop short of the top deck, so a full compartment spills into the next.
          const next = comps[i + 1];
          if (next && !next.breached && next.water < 1) {
            next.breached = true;
            log(s, `Water is spilling over the bulkhead into compartment ${i + 2}.`, "danger");
          }
        }
      } else if (c.water > 0) {
        c.water = Math.max(0, c.water - hours * C.PUMP_PER_HOUR);
      }
    });
    if (TG.flooded(s) >= stat(s, "sinkAt")) beginNight(s);
  }

  /** Remove up to n souls, weighted by class. Returns how many were lost. */
  function lose(s, n) {
    const v = s.voyage;
    const before = { ...v.aboard };
    let left = Math.min(n, TG.aboard(s));
    for (const cls of ["third", "crew", "second", "first"]) {
      const take = Math.min(v.aboard[cls], Math.round(n * TG.DEATH_WEIGHTS[cls]), left);
      v.aboard[cls] -= take; v.lost[cls] += take; left -= take;
    }
    for (const cls of ["third", "crew", "second", "first"]) {   // rounding leftovers
      const take = Math.min(v.aboard[cls], left);
      v.aboard[cls] -= take; v.lost[cls] += take; left -= take;
    }
    v.named.forEach(p => {
      const cls = TG.NAMED.find(x => x.id === p.id).cls;
      const share = before[cls] ? (before[cls] - v.aboard[cls]) / before[cls] : 0;
      if (p.status === "aboard" && Math.random() < share) p.status = "lost";
    });
    const lost = sum(before) - TG.aboard(s);
    s.career.lost += lost;
    return lost;
  }

  function arrive(s, i) {
    const v = s.voyage, port = TG.route.ports[i];
    v.legPort = i;
    v.distance = port.nm;
    if (i === TG.route.ports.length - 1) return finishVoyage(s);
    v.coal = 100;
    v.food = 100;
    v.coalWarned = false;
    log(s, `Arrived at ${port.port}, ${port.country}. Bunkers coaled and stores restocked.`, "good");
    overlay(s, { kind: "port", port: i });
    unlock(s, "port");
    emit("arrive", { port, final: false });
  }

  function finishVoyage(s) {
    const v = s.voyage;
    endSession(s);
    v.status = "arrived";
    s.career.voyages++;
    s.career.delivered += TG.aboard(s);
    log(s, `New York! ${TG.aboard(s).toLocaleString()} souls delivered safely.`, "good");
    const perfect = sum(v.lost) === 0;
    s.career.coins += perfect ? 200 : 100;
    unlock(s, "crossing");
    if (perfect) unlock(s, "perfect");
    emit("arrive", { port: TG.route.ports[TG.route.ports.length - 1], final: true, perfect });
    finishStory(s, "safe", { saved: TG.aboard(s), lost: sum(v.lost) });
  }

  function dayEnd(s) {
    const v = s.voyage;
    s.yesterdayFocus = s.today.focus;
    if (v.status !== "sailing") return;
    const report = [];
    for (const m of s.today.missions) {
      if (m.state === "active") { m.state = "failed"; penalise(s, m.id, report); }
    }
    v.wireless = clamp(v.wireless - 12);   // without study check-ins the operators fall behind
    v.food = clamp(v.food - stat(s, "foodPerDay"));
    if (v.food === 0) {
      v.health = clamp(v.health - 25);
      v.morale = clamp(v.morale - 15);
      report.push("The stores are empty. Passengers are starving.");
    } else if (v.food < C.RATIONING_BELOW) {
      v.health = clamp(v.health - 8);
      v.morale = clamp(v.morale - 10);
      report.push("Food is being rationed. Passengers grow weak.");
    } else {
      v.health = clamp(v.health + 5);
    }
    if (v.health < 40) {
      const lost = lose(s, Math.round(TG.aboard(s) * (40 - v.health) / 800));
      if (lost) report.push(`${lost} souls were lost overnight to sickness and hunger.`);
    }
    if (v.morale < 25) report.push("Unrest below decks: morale is dangerously low.");
    report.unshift(`Yesterday you studied ${s.today.focus} minutes. Food stores now at ${Math.round(v.food)}%.`);
    report.forEach(line => log(s, line, line.includes("lost") || line.includes("starving") ? "danger" : "info"));
    overlay(s, { kind: "dawn", lines: report });
  }

  // ---------------------------------------------------------------- clock
  /** Advance the game clock to now. Returns true when the game state changed. */
  TG.tick = function (s, realNow = Date.now()) {
    const c = s.clock;
    let elapsed = Math.min((realNow - c.lastRealMs) * c.speed, 14 * DAY);
    c.lastRealMs = realNow;
    let changed = false;
    while (elapsed > 0) {
      const toNextMinute = MIN - (c.gameMs % MIN);
      const step = Math.min(elapsed, toNextMinute);
      const dayBefore = gameDay(s);
      c.gameMs += step;
      elapsed -= step;
      hazards(s, step / HOUR);
      if (step === toNextMinute) {
        changed = true;
        if (C.SIMULATOR && s.session) TG.handle(s, { type: "focus_minute" });
      }
      const day = gameDay(s);
      if (day !== dayBefore) {
        dayEnd(s);
        s.today = newDay(s, day);
        if (s.career.lastStudyDay !== null && s.career.lastStudyDay < day - 1) s.career.streak = 0;   // a missed day breaks it
        changed = true;
      }
    }
    return changed;
  };

  /** Jump the game clock forward (simulator). */
  TG.skip = function (s, ms) {
    s.clock.lastRealMs -= ms / s.clock.speed;
    return TG.tick(s);
  };
})();
