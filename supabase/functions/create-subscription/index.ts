// POST { for_child?: uuid } -> { key_id, subscription_id }
// Starts a ₹199/month Razorpay subscription. The website then opens Razorpay Checkout with it (UPI Autopay or card).
import { admin, caller, checkBuyer, cors, env, json, razorpay } from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await caller(req);
    if (!user) return json({ error: "Please log in again." }, 401);
    const { for_child } = await req.json().catch(() => ({}));
    const db = admin();
    const target = await checkBuyer(db, user, for_child || null);

    // Already premium with a running subscription? Don't charge twice.
    const { data: running } = await db.from("subscriptions").select("provider_id, status").eq("user_id", target)
      .in("status", ["authenticated", "active", "pending"]).limit(1);
    if (running && running.length) return json({ error: "Premium is already active for this account." }, 409);

    const sub = await razorpay("/subscriptions", "POST", {
      plan_id: env("RAZORPAY_PLAN_ID"),
      total_count: 120,          // up to 10 years of monthly renewals; cancel any time
      quantity: 1,
      customer_notify: 1,        // Razorpay emails/SMS the payer about the mandate and each charge
      notes: { user_id: target, payer_id: user.id },
    });
    await db.from("subscriptions").insert({
      user_id: target, payer_id: user.id, provider_id: sub.id, plan_id: sub.plan_id, status: sub.status,
    });
    return json({ key_id: env("RAZORPAY_KEY_ID"), subscription_id: sub.id });
  } catch (e) {
    return json({ error: e.message }, 400);
  }
});
