# Connecting the FOCUS website to Supabase

About 15 minutes, once. Everything here is on the free plan.

## 1. Create the project
1. Go to <https://supabase.com>, sign up, and click **New project**.
2. Name it `focus`, choose a strong database password (save it somewhere), and pick the region
   closest to your users ("Need a specific region?" → **Mumbai / ap-south-1**).
3. Security: **Enable Data API** on, **Automatically expose new tables** off, **Enable automatic RLS** on.

## 2. Create the database tables
1. Dashboard → **SQL Editor** → **New query**.
2. Paste everything from `supabase/schema.sql` and click **Run**. It should say "Success".

## 2b. Progress tables (cloud save, streaks, weekly board)
Same as step 2 with `supabase/schema_2_progress.sql`: SQL Editor -> New query -> paste -> **Run**.

## 2c. Player portal (player IDs, friends, battles, leaderboards)
Same again with `supabase/schema_3_social.sql`. Safe to run more than once.

## 2d. Premium (The Deep)
Same again with `supabase/schema_4_premium.sql`. Payments (Razorpay) are set up separately: see `supabase/PREMIUM_SETUP.md`.

## 3. Sign-up settings
Dashboard → **Authentication**:
1. **Sign In / Providers → Email**: turn on **Email** and **Confirm email**. Set the minimum password length to **8**.
   Set the **Email OTP length** to **6**.
2. **URL Configuration**:
   - **Site URL**: `http://localhost:8780` (later: your real website address)
   - **Redirect URLs**: add `http://localhost:8780/**` (later also `https://YOUR-SITE/**`)
3. **Emails → Templates** (copy from `supabase/email-templates/`; the subject is written at the top of each file):
   - **Confirm signup** ← `confirm-signup.html`
   - **Magic link** ← `magic-link-parent.html` (in FOCUS only parents sign in with a link)
   - **Reset password** ← `reset-password.html`

## 4. Sending emails to real people (important)
Supabase's built-in email sender is for testing only: it sends just a few emails per hour, and only to
addresses of your own Supabase team. Before anyone else can sign up, connect a free email service:
1. Create a free account with an email service such as **Resend** or **Brevo**, and verify your domain there.
2. Dashboard → **Authentication → Emails → SMTP Settings** → enable custom SMTP and paste their
   host, port, username and password.
3. Raise **Authentication → Rate Limits → emails per hour** to fit your users.

## 5. Connect the website
1. Dashboard → **Project Settings → API Keys**.
2. Copy the **Project URL** and the **publishable key** (`sb_publishable_…`; older projects call it the
   **anon public** key). Never use the secret / service_role key in the website.
3. Copy `app/.env.example` to `app/.env.local` and paste both in.
4. Double-click `run_app.bat` → <http://localhost:8780>.

## 6. Try it
- Sign up as an adult → code by email → your page.
- Sign up with a birth date under 18 and a parent email you can read → code → "waiting for your parent".
  Open the parent's email → **Review the request** → enter a date of birth (18+) → **Approve**.
  Back on the student's page, it now shows "Play the island".
- Log out → **Forgot password?** → code → new password.

## What's in the database
| Table / function | What it holds |
|---|---|
| `profiles` | Each account: role (student / parent), name, date of birth, under-18 flag, parent's email, consent status, plan (free / premium) |
| `consent_log` | Every parent decision with date and the parent's stated date of birth |
| `pending_children()` | The requests a signed-in parent can see |
| `decide_child()` | Approve or decline (checks the parent's email is verified and they're 18+) |
| `can_play()` | Whether an account may use FOCUS (adult, or approved by a parent); used by the next features |

Security: Row Level Security is on. Each person reads only their own profile and can change only their
display name. Consent, age and plan can't be changed from the browser.
