/* The Supabase connection, shared by every page. Settings come from app/.env.local. */
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const ready = Boolean(url && key);

// Same storage as the island game (js/account.js, js/cloud.js), so one login works everywhere on this site
export const db = ready
  ? createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
  })
  : null;

/** Where emailed links land (Supabase must allow them: Authentication -> URL Configuration -> Redirect URLs). */
export const pageUrl = path => `${window.location.origin}${path}`;

/** Ask a parent to approve: Supabase emails them a sign-in link/code that opens the parent page. */
export function askParent(email) {
  return db.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: pageUrl("/parent"), data: { role: "parent" } },
  });
}
