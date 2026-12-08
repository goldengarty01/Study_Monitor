/* Website version only: your island in your account, and your study time on the server.
   - On start: if your account has a newer island than this browser, it's loaded (one reload).
   - While you play: the island is copied to your account every 30 s, on "Take a break", and when you leave.
   - Focused study time is reported every minute (add_focus on the server: it never accepts more time than
     has really passed), which drives your streak and the weekly board.
   - A small chip in the top bar shows your streak and today's minutes.
   The Deep (?world=deep, premium) keeps its own save in deep_saves, and only premium accounts may open it. */
const CW = window.CW;
const TABLE = CW.DEEP ? "deep_saves" : "game_saves";
const VEHICLE = CW.DEEP ? "sub" : "boat";

function script(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => fail(new Error(`couldn't load ${src}`));
    document.head.append(s);
  });
}

async function start() {
  await script("vendor/supabase.js");   // the island's own copy of the Supabase library
  await script("js/config.js");         // Supabase address + key, made by the website (app/vite.config.js) from app/.env.local
  const cfg = window.FOCUS_CONFIG;
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const { data: { session } } = await db.auth.getSession();
  if (!session) return location.replace("/auth");
  const me = session.user.id;
  if (me !== CW.account.id) return location.reload();   // the login changed since the page started
  const { data: allowed } = await db.rpc("can_play");
  if (allowed === false) return location.replace("/home");   // e.g. still waiting for a parent
  if (CW.DEEP) {
    const { data: premium, error: pe } = await db.rpc("is_premium");
    if (pe || premium !== true) return location.replace("/premium?from=deep");   // members only
  }

  // ---- the save: newest wins
  const { data: row } = await db.from(TABLE).select("data, updated_at").eq("user_id", me).maybeSingle();
  const local = CW.state && CW.state();
  const cloudAt = row ? Date.parse(row.updated_at) : 0;
  if (row && (!local || cloudAt > (local.savedAt || 0) + 2000) && !sessionStorage.getItem("focus-cloud-pulled")) {
    CW.forget();   // don't let the old island be written back while the page reloads
    localStorage.setItem(CW.SAVE_KEY, JSON.stringify({ ...row.data, savedAt: cloudAt }));
    sessionStorage.setItem("focus-cloud-pulled", "1");
    return location.reload();
  }
  sessionStorage.removeItem("focus-cloud-pulled");

  let uploadedAt = cloudAt, summaryOk = true;
  async function upload(force) {
    const s = CW.state && CW.state();
    if (!s || !s.savedAt || (!force && s.savedAt <= uploadedAt)) return;
    const copy = JSON.parse(JSON.stringify(s));
    copy.session = null;   // a study session never carries over to another device
    const at = s.savedAt;
    const row = { user_id: me, data: copy, updated_at: new Date(at).toISOString() };
    // What the portal and your friends see: your level, its title, your boat and how many levels you've finished
    const n = Math.min(s.mission, CW.LEVELS.length - 1);
    const summary = { level: n + 1, level_title: CW.LEVELS[n].title || null,
                      [VEHICLE]: CW.LADDER[CW.boatLevel(s)] || null, levels_done: CW.levelsDone(s) };
    let { error } = await db.from(TABLE).upsert(summaryOk ? { ...row, ...summary } : row);
    if (error && summaryOk && /column/i.test(error.message)) {   // schema_3_social.sql not run yet: save the island anyway
      summaryOk = false;
      ({ error } = await db.from(TABLE).upsert(row));
    }
    if (!error) uploadedAt = at;
    else console.warn("Cloud save failed:", error.message);
  }

  // ---- study time -> streak and weekly board
  let pending = 0;
  CW.on("focus", e => { pending += e.seconds; });
  async function report() {
    if (pending < 1) return;
    const secs = Math.min(300, Math.round(pending));
    pending -= secs;
    const { error } = await db.rpc("add_focus", { secs });
    if (error) { pending += secs; console.warn("Couldn't report study time:", error.message); }
    else stats();
  }

  // ---- the streak chip
  const chip = document.createElement("span");
  chip.className = "chip streak-chip";
  chip.title = "Your streak: days in a row with 30+ focused minutes";
  document.querySelector(".top-actions").prepend(chip);
  async function stats() {
    const { data, error } = await db.rpc("my_stats");
    if (error || !data || !data[0]) return;
    const s = data[0];
    chip.textContent = `🔥 ${s.streak} · ${Math.min(s.today_minutes, s.goal_minutes)}/${s.goal_minutes} min today`;
    chip.classList.toggle("done", s.today_minutes >= s.goal_minutes);
  }

  setInterval(() => { report(); upload(); }, 30000);
  CW.on("session_end", () => { report(); upload(true); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { report(); upload(); } });
  addEventListener("pagehide", () => { report(); upload(); });
  if (local) upload(true);   // put the island (and your level and boat for the portal) in the cloud right away
  stats();
}

if (CW.account) start().catch(e => console.error("Cloud:", e));
