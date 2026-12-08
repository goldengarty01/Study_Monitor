// POST { razorpay_payment_id, razorpay_subscription_id, razorpay_signature } -> { premium_until }
// Called by the website right after Checkout succeeds, so premium switches on at once (the webhook confirms it too).
import { admin, applySubscription, caller, cors, env, hmacHex, json, razorpay, same } from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await caller(req);
    if (!user) return json({ error: "Please log in again." }, 401);
    const { razorpay_payment_id: pay, razorpay_subscription_id: subId, razorpay_signature: sig } = await req.json();
    // Razorpay signs "payment_id|subscription_id" with our secret key: proof the payment is real
    const expected = await hmacHex(env("RAZORPAY_KEY_SECRET"), `${pay}|${subId}`);
    if (!same(expected, sig)) return json({ error: "The payment couldn't be verified." }, 400);

    const db = admin();
    const { data: row } = await db.from("subscriptions").select("user_id, payer_id").eq("provider_id", subId).maybeSingle();
    if (!row || row.payer_id !== user.id) return json({ error: "That subscription isn't yours." }, 403);

    const sub = await razorpay(`/subscriptions/${subId}`);
    const until = await applySubscription(db, sub);
    const payment = await razorpay(`/payments/${pay}`).catch(() => null);
    await db.from("payments").upsert({
      provider_id: pay, subscription: subId, user_id: row.user_id, payer_id: row.payer_id,
      amount_paise: payment ? payment.amount : null, currency: payment ? payment.currency : null, status: payment ? payment.status : "authorized",
    }, { onConflict: "provider_id" });
    return json({ premium_until: until });
  } catch (e) {
    return json({ error: e.message }, 400);
  }
});
