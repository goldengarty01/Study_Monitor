/* The player portal's server calls (supabase/schema_3_social.sql), study history, avatars and achievements. */
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Clock, Compass, Crown, Flame, Globe, GraduationCap, Landmark, Map, Medal, Mountain, Sailboat, Swords, Trophy, Zap } from "lucide-react";
import { db } from "./supabase.js";
import { friendly } from "./util.js";

/** Calls a server function; throws an Error with a plain-language message. */
export async function call(fn, args) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(friendly(error));
  return data;
}

/** Loads a server function's result: { data, error, reload }. data is null while loading. */
export function useCall(fn, args) {
  const key = JSON.stringify(args || {});
  const [state, setState] = useState({ data: null, error: null });
  const reload = useCallback(() => {
    call(fn, JSON.parse(key)).then(data => setState({ data: data || [], error: null }),
      e => setState({ data: null, error: e.message }));
  }, [fn, key]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

// ---------------------------------------------------------------- days (the server counts days in India time)
export const indiaToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const shortDate = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export const weekday = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
export const GOAL = 30;   // minutes a day for the streak

/** Your focused minutes per day for the last `days` days: [{ day, minutes }] oldest first (missing days = 0). */
export function useHistory(days) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const today = indiaToday(), from = addDays(today, -(days - 1));
    db.from("study_days").select("day, seconds").gte("day", from).then(({ data }) => {
      const by = Object.fromEntries((data || []).map(r => [r.day, Math.floor(r.seconds / 60)]));
      setRows(Array.from({ length: days }, (_, i) => { const d = addDays(from, i); return { day: d, minutes: by[d] || 0 }; }));
    });
  }, [days]);
  return rows;
}

/** Best streak ever inside a history (days with GOAL+ minutes in a row). */
export function bestStreak(rows) {
  let best = 0, run = 0;
  for (const r of rows || []) { run = r.minutes >= GOAL ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

// ---------------------------------------------------------------- avatars: initials on a color
export const AVATAR_COLORS = {
  // island colors, dark enough for white initials
  blue: "#1b86d6", orange: "#d9532c", aqua: "#0e8a8a", green: "#1e8f58", sun: "#b7791f", violet: "#6250d6", magenta: "#c2416f", red: "#c0392b", slate: "#16324f",
};
const keys = Object.keys(AVATAR_COLORS);
export function avatarColor(avatar, username) {
  if (AVATAR_COLORS[avatar]) return AVATAR_COLORS[avatar];
  let h = 0;
  for (const c of String(username || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;   // no player ID yet: null
  return AVATAR_COLORS[keys[h % keys.length]];
}
export function initials(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(p => /^[\p{L}\p{N}]/u.test(p));
  return ((parts[0] || "?")[0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

// ---------------------------------------------------------------- achievements
const h = m => Math.floor((m || 0) / 60);
export const ACHIEVEMENTS = [
  { icon: Clock, name: "First hour", how: "Study 1 hour in total", unit: "h", at: c => [h(c.total_minutes), 1] },
  { icon: BookOpen, name: "Bookworm", how: "Study 10 hours in total", unit: "h", at: c => [h(c.total_minutes), 10] },
  { icon: GraduationCap, name: "Scholar", how: "Study 50 hours in total", unit: "h", at: c => [h(c.total_minutes), 50] },
  { icon: Landmark, name: "Professor", how: "Study 100 hours in total", unit: "h", at: c => [h(c.total_minutes), 100] },
  { icon: Flame, name: "Warming up", how: "Reach a 3-day streak", unit: "days", at: c => [c.streak, 3] },
  { icon: Zap, name: "On fire", how: "Reach a 7-day streak", unit: "days", at: c => [c.streak, 7] },
  { icon: Mountain, name: "Unstoppable", how: "Reach a 30-day streak", unit: "days", at: c => [c.streak, 30] },
  { icon: Compass, name: "Set sail", how: "Finish 5 levels", unit: "levels", at: c => [c.levels_done, 5] },
  { icon: Map, name: "Navigator", how: "Finish 10 levels", unit: "levels", at: c => [c.levels_done, 10] },
  { icon: Sailboat, name: "Captain", how: "Finish 25 levels", unit: "levels", at: c => [c.levels_done, 25] },
  { icon: Globe, name: "World sailor", how: "Finish 50 levels", unit: "levels", at: c => [c.levels_done, 50] },
  { icon: Crown, name: "Around the world", how: "Finish all 65 levels", unit: "levels", at: c => [c.levels_done, 65] },
  { icon: Trophy, name: "Champion", how: "Finish a week in the top 2", unit: "weeks", at: c => [c.champion_weeks, 1] },
  { icon: Medal, name: "First win", how: "Win a friendly battle", unit: "wins", at: c => [c.battles_won, 1] },
  { icon: Swords, name: "Warrior", how: "Win 5 friendly battles", unit: "wins", at: c => [c.battles_won, 5] },
];

/** The badges for a player card (only cards with full details: yourself or a friend), earned ones first. */
export function badges(card) {
  return ACHIEVEMENTS.map(a => {
    const [have, need] = a.at(card);
    return { ...a, have: Math.min(have || 0, need), need, got: (have || 0) >= need };
  });
}

export const TOTAL_LEVELS = 65;

/** A player's Deep progress, if they're premium and you may see it (yourself or a friend): { level, level_title, sub } or null. */
export function useDeep(username) {
  const [deep, setDeep] = useState(null);
  useEffect(() => {
    setDeep(null);
    if (!username) return;
    db.rpc("deep_progress", { target: username }).then(({ data }) => setDeep(data && data[0] && data[0].is_premium ? data[0] : null));
  }, [username]);
  return deep;
}
