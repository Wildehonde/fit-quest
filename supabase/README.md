# Supabase setup (FitQuest v5)

FitQuest v5 keeps each person's data in Supabase so it is the same on every
device and the Claude coach can read it. Free tier is enough.

1. Sign up at supabase.com and create a project called `fitquest`
   (pick the region closest to you, keep the generated database password).
2. Open **SQL Editor**, paste `schema.sql` from this folder, and run it.
3. Open **Authentication → Sign In / Providers** and make sure **Email** is on
   (magic link). Under **URL Configuration**, set the Site URL to
   `https://wildehonde.github.io/fit-quest/` and add `http://localhost:8787`
   as a redirect URL for local testing.
4. Open **Project Settings → API** and copy the **Project URL** and the
   **anon public** key. Both are safe to put in the page: row-level security
   is what protects the data. Never put the `service_role` key in the page or
   in this repo; only the coach connector uses it, stored as a secret.

Tables: `profiles`, `habits`, `checkins`, `metrics`, `metric_entries`,
`plans`, `coach_notes`, `push_subscriptions`, `workouts`, `routines`. Every row belongs to one user, and a signed-in person
can only read and write their own. People can read coach notes but only the
coach connector writes them.

Free projects pause after about a week without activity; the daily coach run
keeps it awake.

## v5.4 update (sign-in code, morning reminders, retention)

1. **SQL Editor:** paste `v5.4.sql` and run it (safe to run twice).
2. **Authentication → Emails → Magic Link** template: add the code, for example
   `<p>Your Fit Quest code: <strong>{{ .Token }}</strong></p>` above the link.
   Under **Authentication → Sign In / Providers → Email**, set **Email OTP Length** to 6.
3. **Edge Functions → Secrets:** add `VAPID_PUBLIC_KEY` (the `VAPID_PUBLIC` value in
   `app.js`) and `VAPID_PRIVATE_KEY` (kept outside the repo). Then redeploy
   `fitquest-coach` with the new `functions/fitquest-coach/index.ts`.
4. Check it: `select * from fitquest_retention();` in the SQL Editor.

## v5.7 update (workouts, set by set)

**SQL Editor:** paste `v5.7.sql` and run it (safe to run twice). A project that is also missing the v5.4 or v5.6 updates can run `catch-up.sql` instead, which holds all three. Until then the app works as before and hides Start workout.
