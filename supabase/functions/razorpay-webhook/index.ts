// Razorpay calls this on every subscription event (renewals, failures, cancellations).
// Deploy with --no-verify-jwt: Razorpay has no Supabase login. It proves itself with X-Razorpay-Signature instead.
import { admin, applySubscription, env, hmacHex, same } from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const raw = await req.text();
  const expected = await hmacHex(env("RAZORPAY_WEBHOOK_SECRET"), raw);
  if (!same(expected, req.headers.get("X-Razorpay-Signature") || "")) return new Response("bad signature", { status: 400 });

  try {
    const ev = JSON.parse(raw);
    const db = admin();
    const sub = ev.payload && ev.payload.subscription && ev.payload.subscription.entity;
    const pay = ev.payload && ev.payload.payment && ev.payload.payment.entity;

    // Every subscription event carries the subscription as it is now: save it, and extend premium if it's paid
    if (sub) await applySubscription(db, sub);

    if (pay && (pay.subscription_id || (sub && sub.id))) {
      const subId = pay.subscription_id || sub.id;
      const { data: row } = await db.from("subscriptions").select("user_id, payer_id").eq("provider_id", subId).maybeSingle();
      await db.from("payments").upsert({
        provider_id: pay.id, subscription: subId, user_id: row ? row.user_id : null, payer_id: row ? row.payer_id : null,
        amount_paise: pay.amount, currency: pay.currency, status: pay.status,
      }, { onConflict: "provider_id" });
    }
    return new Response("ok");
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });   // Razorpay retries later
  }
});
