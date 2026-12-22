# End-to-end tests

They run the real page against a local Postgres + PostgREST that stands in for
Supabase (same schema, same row-level security). Sign-in is faked by putting a
signed test token in the browser; the `/auth/v1/*` calls are answered locally.

Needs: Postgres 16 (`/usr/lib/postgresql/16/bin`), the PostgREST binary at
`/tmp/pgrst/postgrest` (download `postgrest-v12.2.12-linux-static-x86-64.tar.xz`
from the PostgREST GitHub releases), Node with Playwright.

    tests/db.sh                         # fresh database + PostgREST on :3001
    python3 -m http.server 8787 &       # from the repo root
    mkdir -p tests/out
    node tests/e2e-new-user.js          # sign-in, setup, check-in, PB, plan, settings
    node tests/e2e-import-v4.js         # bring v4 data over from the browser
    node tests/e2e-game.js              # challenge, badges, goal check, phone tabs
    node tests/e2e-past-day.js          # fix a past day, unlogged numbers score 0, reminder prompt
    node tests/e2e-city.js              # floors, lit windows, past days, finished building, long history
    node tests/e2e-workout.js           # log a workout set by set, resume, failed save, new best
    node tests/e2e-routines.js          # routines and the exercise picker
    tests/push-test.sh                  # coach note sent as web push (needs http_ece in /tmp/gtools)
    tests/coach-test.sh                 # the coach connector, run in Deno (npx deno)
