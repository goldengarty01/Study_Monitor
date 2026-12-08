// POST { for_child?: uuid } -> { cancelled: true, until }
// Stops renewals. Premium stays until the end of the month that's already paid for: no partial charges, no tricks.
import { admin, caller, cors, json, razorpay } from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await caller(req);
    if (!user) return json({ error: "Please log in again." }, 401);
    const { for_child } = await req.json().catch(() => ({}));
    const db = admin();
    const { data: rows } = await db.from("subscriptions").select("provider_id, current_end")
      .eq("payer_id", user.id).eq("user_id", for_child || user.id)
      .in("status", ["authenticated", "active", "pending", "halted"]).order("created_at", { ascending: false }).limit(1);
    if (!rows || !rows.length) return json({ error: "There's no running subscription to cancel." }, 404);
    const sub = await razorpay(`/subscriptions/${rows[0].provider_id}/cancel`, "POST", { cancel_at_cycle_end: 1 });
    await db.from("subscriptions").update({ cancel_at_end: true, status: sub.status, updated_at: new Date().toISOString() })
      .eq("provider_id", rows[0].provider_id);
    return json({ cancelled: true, until: rows[0].current_end });
  } catch (e) {
    return json({ error: e.message }, 400);
  }
});
