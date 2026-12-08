# Premium (The Deep): setup

Premium is â‚¹199/month through **Razorpay subscriptions** (UPI Autopay or card). Players can't switch premium on
themselves: only the payment server (Supabase Edge Functions, in `supabase/functions/`) can, after Razorpay confirms
the payment. Under-18s can't buy: a parent buys it for them on the parent page.

## 1. The database (once)
Supabase â†’ SQL Editor â†’ New query â†’ paste all of `supabase/schema_4_premium.sql` â†’ **Run**. Safe to run again.

## 2. Try The Deep before payments are set up
Give your own account 30 days of premium (SQL Editor, put your email in):

```sql
update public.profiles set premium_until = now() + interval '30 days', plan = 'premium'
where id = (select id from auth.users where email = 'you@example.com');
```

Then open the website â†’ **Dive into The Deep** in the menu. To take it away again: `premium_until = null, plan = 'free'`.

## 3. Razorpay (test mode first: no KYC, no real money)
1. Sign up at https://dashboard.razorpay.com and switch to **Test Mode** (top bar).
2. **Subscriptions â†’ Plans â†’ Create plan**: period *monthly*, every *1* month, amount **â‚¹199**, name "FOCUS Premium".
   Copy the plan ID (`plan_...`).
3. **Account & Settings â†’ API Keys â†’ Generate test key**. Copy the Key ID (`rzp_test_...`) and Key Secret.

## 4. The payment functions
From the `Study_Monitor` folder, in a terminal (the Supabase CLI runs through npx, nothing to install):

```bat
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_PLAN_ID=plan_xxx RAZORPAY_WEBHOOK_SECRET=make-up-a-long-random-password
npx supabase functions deploy create-subscription
npx supabase functions deploy verify-payment
npx supabase functions deploy cancel-subscription
npx supabase functions deploy razorpay-webhook --no-verify-jwt
```

`YOUR_PROJECT_REF` is the part before `.supabase.co` in your project URL (it's in `app/.env.local`).

## 5. The webhook (renewals, failed payments, cancellations)
Razorpay â†’ **Account & Settings â†’ Webhooks â†’ Add new webhook**:
- URL: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/razorpay-webhook`
- Secret: the same `RAZORPAY_WEBHOOK_SECRET` as above
- Events: `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`,
  `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `payment.captured`, `payment.failed`

## 6. Test a purchase
Website â†’ **Get Premium** â†’ Razorpay opens â†’ pay with test UPI ID `success@razorpay` (or a Razorpay test card).
Premium switches on at once; Supabase â†’ Table Editor â†’ `subscriptions` and `payments` show the records.

## Before taking real money
- Razorpay **KYC** and **Live mode**: create the same plan in Live mode, then set the live key, secret and plan ID
  as secrets (step 4) and add the webhook again in Live mode.
- Razorpay asks for public pages on your website: **Terms**, **Privacy**, **Refund & cancellation policy**,
  **Contact us**, and a pricing page. (The Premium page already says the price and how to cancel.)
- **GST**: talk to an accountant about registration and invoices.
- Recurring payments follow RBI's e-mandate rules: Razorpay sends the pre-debit notice before each charge;
  â‚¹199 is well under the limit for charges without extra authentication.
- Keep it a purchase of content, never a paid contest: no prizes for premium players (see the business notes).
