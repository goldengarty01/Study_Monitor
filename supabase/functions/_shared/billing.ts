// Shared by the payment functions: Razorpay calls, signatures, who is asking, and switching premium on.
// Secrets (Supabase -> Edge Functions -> Secrets): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_PLAN_ID,
// RAZORPAY_WEBHOOK_SECRET. SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

export const env = (name) => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret ${name}`);
  return v;
};

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** Full access to the database (only on the server). */
export const admin = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/** The logged-in user who called this function, or null. */
export async function caller(req) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await db.auth.getUser();
  return error ? null : data.user;
}

/** A call to the Razorpay API. */
export async function razorpay(path, method = "GET", body) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: "Basic " + btoa(`${env("RAZORPAY_KEY_ID")}:${env("RAZORPAY_KEY_SECRET")}`),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && data.error.description) || `Razorpay said ${res.status}`);
  return data;
}

/** HMAC-SHA256 as hex. */
export async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** Compare two strings without leaking where they differ. */
export function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Saves what Razorpay says about a subscription, and gives its user premium until the paid period ends (+1 day grace). */
export async function applySubscription(db, sub) {
  const currentEnd = sub.current_end ? new Date(sub.current_end * 1000) : null;
  const { data: row } = await db.from("subscriptions")
    .update({ status: sub.status, current_end: currentEnd ? currentEnd.toISOString() : null, updated_at: new Date().toISOString() })
    .eq("provider_id", sub.id).select("user_id").maybeSingle();
  const userId = (row && row.user_id) || (sub.notes && sub.notes.user_id);
  if (!userId) return null;
  if (["active", "authenticated"].includes(sub.status)) {
    // Paid (or the first payment is going through): premium until the end of the paid month, plus a day
    const until = new Date((currentEnd ? currentEnd.getTime() : Date.now() + 31 * 864e5) + 864e5);
    const { data: p } = await db.from("profiles").select("premium_until").eq("id", userId).single();
    if (!p || !p.premium_until || new Date(p.premium_until) < until) {
      await db.from("profiles").update({ premium_until: until.toISOString(), plan: "premium" }).eq("id", userId);
    }
    return until;
  }
  return null;
}

/** Who may buy premium for whom: an adult for themselves, a parent for their approved child. */
export async function checkBuyer(db, user, forChild) {
  const { data: me } = await db.from("profiles").select("id, role, is_minor").eq("id", user.id).single();
  if (!me) throw new Error("No profile");
  if (!forChild) {
    if (me.role !== "student" || me.is_minor) throw new Error("Under 18? Ask a parent: they can get premium for you on the parent page.");
    return user.id;
  }
  const email = (user.email || "").toLowerCase();
  if (!user.email_confirmed_at || !email) throw new Error("Please confirm your email first.");
  const { data: child } = await db.from("profiles").select("id, is_minor, consent_status, parent_email").eq("id", forChild).single();
  if (!child || !child.is_minor || child.consent_status !== "approved" || child.parent_email !== email) {
    throw new Error("You can only get premium for your own approved child.");
  }
  return child.id;
}
