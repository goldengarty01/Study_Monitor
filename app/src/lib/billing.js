/* Premium: your plan (my_plan), buying it with Razorpay Checkout, and cancelling.
   The secret key and the "premium on" switch live on the server (supabase/functions); this file only opens the
   checkout window and passes Razorpay's answer to the server to verify. */
import { useCallback, useEffect, useState } from "react";
import { db } from "./supabase.js";

export const PRICE = 199;   // ₹ per month (the Razorpay plan sets what is actually charged)

/** Your plan: { is_premium, premium_until, is_minor, can_buy, sub_status, cancel_at_end, current_end } or
    { missing: true } before supabase/schema_4_premium.sql has been run. */
export function usePlan() {
  const [plan, setPlan] = useState(null);
  const reload = useCallback(async () => {
    const { data, error } = await db.rpc("my_plan");
    setPlan(error ? { missing: true, is_premium: false } : (data && data[0]) || { is_premium: false });
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return [plan, reload];
}

async function call(name, body) {
  const { data, error } = await db.functions.invoke(name, { body: body || {} });
  if (error) {
    let message = error.message || "";
    try { const j = await error.context.json(); if (j && j.error) message = j.error; } catch { /* not JSON */ }
    if (/failed to send|not found|404|fetch/i.test(message)) message = "Payments aren't switched on yet. (Set up: supabase/PREMIUM_SETUP.md)";
    throw new Error(message);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

let checkoutReady = null;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutReady) {
    checkoutReady = new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = ok;
      s.onerror = () => { checkoutReady = null; fail(new Error("Couldn't open the payment window. Check your internet connection.")); };
      document.head.append(s);
    });
  }
  return checkoutReady;
}

/** Opens Razorpay Checkout for ₹199/month (UPI Autopay or card). Resolves with { premium_until } once paid and
    verified, or with null if the window was closed. forChild: a parent paying for their child. */
export async function buyPremium({ forChild, email, name, description } = {}) {
  const [, sub] = await Promise.all([loadCheckout(), call("create-subscription", forChild ? { for_child: forChild } : {})]);
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: sub.key_id,
      subscription_id: sub.subscription_id,
      name: "FOCUS Premium",
      description: description || "The Deep · ₹199 per month · cancel any time",
      prefill: { email: email || "", name: name || "" },
      theme: { color: "#0f2a44" },
      handler: response => call("verify-payment", response).then(resolve, reject),
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on("payment.failed", r => reject(new Error((r.error && r.error.description) || "The payment didn't go through.")));
    rzp.open();
  });
}

export const cancelPremium = forChild => call("cancel-subscription", forChild ? { for_child: forChild } : {});

export const longDate = d => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "");
