/* Castaway: the rules.

   Everything that changes the game goes through CW.handle(state, event). The test panel sends these
   events now; the Study Monitor will send the same ones:
     session_start, session_end, focus_seconds { seconds }, phone, screen, eyes_closed, face_covered, away

   Rules: each mission is a list of items. Focused study fills the current item's timer; when it's full
   you collect the item and the next one begins. A distraction adds 2 minutes to the current item (at most
   6 extra per item). Nothing is ever taken away, and nothing decays while you're gone.
   When a mission's last item is collected, its finishing action (set sail, build the raft...) starts the next. */
window.CW = window.CW || {};

(function () {
  const SAVE_KEY = "castaway-v1";
  const PENALTY_MIN = 2, MAX_PENALTY_MIN = 6;

  // The places, levels and boats live in levels.js (loaded right after this file).

  // ---------------------------------------------------------------- events
  const listeners = {};
  CW.on = (type, fn) => (listeners[type] = listeners[type] || []).push(fn);
  function emit(type, data) {
    for (const fn of listeners[type] || []) {
      try { fn(data); } catch (e) { console.error(e); }
    }
  }

  function log(s, text, kind = "info") {
    s.log.unshift({ at: Date.now(), text, kind });
    s.log.length = Math.min(s.log.length, 100);
  }

  // ---------------------------------------------------------------- state
  CW.newGame = function (name) {
    return {
      version: 2,
      profile: { name: String(name || "Castaway").trim().slice(0, 24) || "Castaway", created: Date.now() },
      mission: 0,                 // index into CW.MISSIONS
      stage: "working",           // working -> done (finishing action available) -> next mission ... -> end
      step: 0,                    // which item of the mission you're working on
      progress: 0,                // focused seconds put into the current item
      penalty: 0,                 // extra minutes added to the current item by distractions
      penalties: [],              // what caused them, for display
      session: null,
      totals: { studySec: 0, sessions: 0, distractions: 0 },
      speed: 1,                   // test panel only
      log: [],
    };
  };

  /** Saves from older versions: v1 (island / repaired / sailed), and any save that finished the last
      level of its time and can now carry on because more levels were added. */
  function migrate(s) {
    if (s.version === 2) return carryOn(s);
    const stage = s.stage;
    s.version = 2;
    s.mission = stage === "sailed" ? 1 : 0;
    s.stage = stage === "repaired" ? "done" : "working";
    if (stage === "sailed") { s.step = 0; s.progress = 0; s.penalty = 0; s.penalties = []; }
    return s;
  }
  function carryOn(s) {
    if (s.stage === "end" && s.mission + 1 < CW.MISSIONS.length) {
      Object.assign(s, { mission: s.mission + 1, stage: "working", step: 0, progress: 0, penalty: 0, penalties: [] });
    }
    return s;
  }

  // The website gives each account its own save (CW.SAVE_KEY, set by js/account.js) and copies it to the cloud
  // The Deep (?world=deep) never touches the island's save
  const key = () => CW.SAVE_KEY || (CW.DEEP ? "deep-v1" : SAVE_KEY);
  CW.save = s => { try { s.savedAt = Date.now(); localStorage.setItem(key(), JSON.stringify(s)); } catch (e) { /* private mode */ } };
  CW.load = () => {
    try {
      const s = JSON.parse(localStorage.getItem(key()));
      if (s && (s.version === 1 || s.version === 2)) return migrate(s);
    } catch (e) { /* none or unreadable */ }
    return null;
  };
  CW.wipe = () => { try { localStorage.removeItem(key()); } catch (e) { /* ignore */ } };

  CW.missionOf = s => CW.MISSIONS[Math.min(s.mission, CW.MISSIONS.length - 1)];
  CW.itemOf = s => { const m = CW.missionOf(s); return m.items[Math.min(s.step, m.items.length - 1)]; };

  /** Seconds of focus the current item needs, including any penalty. */
  CW.need = s => (CW.itemOf(s).minutes + s.penalty) * 60;

  /** 0..1 progress through the current mission. */
  CW.missionProgress = s => {
    if (s.stage !== "working") return 1;
    const items = CW.missionOf(s).items;
    const done = items.slice(0, s.step).reduce((a, it) => a + it.minutes, 0);
    const total = items.reduce((a, it) => a + it.minutes, 0);
    return Math.min(1, (done + Math.min(s.progress / 60, CW.itemOf(s).minutes)) / total);
  };

  /** Levels finished so far (a completed level counts even before you take its finishing action). */
  CW.levelsDone = s => s.mission + (s.stage === "working" ? 0 : 1);
  /** How many boats up the ladder you are (0 = broken boat). */
  CW.boatLevel = s => { const n = CW.levelsDone(s); return n ? CW.MISSIONS[n - 1].tierAfter : 0; };
  /** The boat you're sailing (or building beside) during the current level. */
  CW.tierOf = s => (s.mission ? CW.MISSIONS[s.mission - 1].tierAfter : 0);

  // ---------------------------------------------------------------- the rules
  CW.handle = function (s, ev) {
    switch (ev.type) {
      case "session_start":
        if (s.session || s.stage !== "working") return;
        s.session = { startedAt: Date.now(), sec: 0, distractions: 0, collected: [] };
        s.totals.sessions++;
        emit("session_start");
        return;

      case "session_end": {
        const se = s.session;
        if (!se) return;
        s.session = null;
        log(s, `Study session: ${Math.round(se.sec / 60)} min, ${se.collected.length} item${se.collected.length === 1 ? "" : "s"} found.`);
        emit("session_end", se);
        return;
      }

      case "focus_seconds":
        if (!s.session || !(ev.seconds > 0)) return;
        s.session.sec += ev.seconds;
        s.totals.studySec += ev.seconds;
        emit("focus", { seconds: ev.seconds });   // the website reports this to your account (streaks, weekly board)
        if (s.stage === "working") work(s, ev.seconds);
        return;

      case "phone": case "screen": case "eyes_closed": case "face_covered": case "away": {
        if (!s.session || s.stage !== "working") return;
        s.session.distractions++;
        s.totals.distractions++;
        const added = Math.min(PENALTY_MIN, MAX_PENALTY_MIN - s.penalty);
        s.penalty += added;
        if (added) s.penalties.push(ev.type);
        const what = CW.itemOf(s).name.toLowerCase();
        log(s, added ? `Distracted (${ev.type.replace("_", " ")}): +${added} min on the ${what}.`
          : `Distracted (${ev.type.replace("_", " ")}), but this item already has the maximum +${MAX_PENALTY_MIN} min.`, "warn");
        emit("penalty", { type: ev.type, added, total: s.penalty });
        return;
      }
    }
  };

  function work(s, seconds) {
    s.progress += seconds;
    while (s.stage === "working" && s.progress >= CW.need(s)) {
      s.progress -= CW.need(s);
      collect(s);
    }
  }

  function collect(s) {
    const mission = CW.missionOf(s), item = CW.itemOf(s);
    if (s.session) s.session.collected.push(item.id);
    s.step++;
    s.penalty = 0;
    s.penalties = [];
    log(s, `Found: ${item.name}. ${item.use}.`, "good");
    emit("collect", { item, index: s.step - 1, mission: s.mission });
    if (s.step >= mission.items.length) {
      s.stage = "done";
      s.progress = 0;
      log(s, `Level ${s.mission + 1} complete: ${mission.doneTitle}.`, "good");
      emit("mission_done", { mission: s.mission });
    }
  }

  /** The finishing action of a completed mission: starts the next one (or ends the story so far). */
  CW.advance = function (s) {
    if (s.stage !== "done") return;
    if (s.session) CW.handle(s, { type: "session_end" });
    const finished = s.mission;
    if (finished + 1 < CW.MISSIONS.length) {
      s.mission++;
      s.stage = "working";
      s.step = 0;
      s.progress = 0;
      s.penalty = 0;
      s.penalties = [];
      log(s, `Level ${s.mission + 1} begins: ${CW.missionOf(s).title}.`, "good");
    } else {
      s.stage = "end";
      log(s, `Level ${finished + 1} done: that's every level so far. More of the world is coming.`, "good");
    }
    emit("advance", { from: finished, to: s.mission, stage: s.stage });
  };
})();
