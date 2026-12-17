# Supabase setup (FitQuest v5)

FitQuest v5 keeps each person's data in Supabase so it is the same on every
device and the Claude coach can read it. Free tier is enough.

1. Sign up at supabase.com and create a project called `fitquest`
   (pick the region closest to you, keep the generated database password).
2. Open **SQL Editor**, paste `schema.sql` from this folder, and run it.
   Then do the same with `friends.sql` (invite links and the friends board).
3. Open **Authentication → Sign In / Providers** and make sure **Email** is on
   (magic link). Under **URL Configuration**, set the Site URL to
   `https://wildehonde.github.io/fit-quest/` and add `http://localhost:8787`
   as a redirect URL for local testing.
4. Open **Project Settings → API** and copy the **Project URL** and the
   **anon public** key. Both are safe to put in the page: row-level security
   is what protects the data. Never put the `service_role` key in the page or
   in this repo; only the coach connector uses it, stored as a secret.

Tables: `profiles`, `habits`, `checkins`, `metrics`, `metric_entries`,
`plans`, `coach_notes`, `friend_links`. Every row belongs to one user, and a signed-in person
can only read and write their own. People can read coach notes but only the
coach connector writes them. Friends never read each other's tables: the
friends board comes from `friends_board()`, which returns only a name and
the small snapshot a person chose to share.

Free projects pause after about a week without activity; the daily coach run
keeps it awake.
