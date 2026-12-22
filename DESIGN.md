# Fit Quest: design notes

Fit Quest is a gamified tracker for general fitness and habits. The core problem it solves for is retention past week one. This file records every product and design decision; update it with each change.

## v5.9: your city (22 Dec 2026)

The feeling to give: something powerful is stacking up, week after week, and you can see it. Seven ideas were mocked up (tower, mountain, wall, city, barbell, rings, climb); the owner picked the city.

- **A day you log is a floor** (trained, rest, or any habit ticked). Training days are 1.5 times as tall. A daily floor, rather than a weekly one, means today's check-in changes the picture straight away.
- **Habits light the windows** of that day's floor, in proportion to how many were ticked.
- **A new best** (a tracked number, or an exercise total in a logged workout) puts a gold line on that floor.
- **Four Mon-Sun weeks make a building**, counted from the first week. The one in progress has a crane. A finished one gets a roof and a short full-screen moment, once. Four weeks with nothing logged become a small park, never a gap or a ruin.
- **Nothing comes down.** Missed days add nothing and take nothing away. The only way to lose a floor is to clear that day's log yourself.
- The headline is floors, because everyone has them. Kilos lifted and a landmark comparison show once sets are logged.
- **Place:** directly under the Today block on phone, top of the right column on desktop, so ticking a habit and seeing its window light happen on one screen. Tapping a building shows its dates, floors, training days, habits, kilos and bests.
- About 14 buildings fit on a phone; a longer history scrolls sideways and opens at today. Sunset in the light theme, night in the dark one.
- Worked out from saved data in `city.js`; no new tables. The finished-building moment is remembered per device (`fq-city:` in localStorage).

## v5 plan (agreed 11 Dec 2026)

v4 still waits for the user to open it and type numbers in. v5 reaches out every morning with one specific thing to do today and makes the check-in a few taps. Audience order: Matt first, then friends, then a public launch, with no deadline on the later stages. No native app for now; app stores only if it proves out.

### Shape
The same shape as a page plus background agents:

| Part | What it does | Runs on |
| --- | --- | --- |
| The page | Today (planned session + habit ticks), this week, score, metrics, habit grid, coach note, Sunday recap. Laptop and phone. | GitHub Pages, static HTML/JS, no build step |
| Data | Email-link sign-in; check-ins, habits, metrics, plans and coach notes. Each person sees only their own rows. | Supabase free tier, schema in `supabase/schema.sql` |
| FitQuest connector | Lets Claude read a person's last 7 days and write a coach note or a suggested plan, nothing else. | Supabase Edge Function exposing a small MCP server |
| Morning coach | 06:30 daily: reads the last 7 days, writes the coach note, sends a phone notification. | Scheduled Claude task + `fitquest-coach` skill |
| Sunday recap | Sunday 18:00: recap of the week and next week's suggested plan. | Scheduled Claude task + the same skill |

Agents only write notes and suggested plans. A plan changes nothing until the person taps **Use this plan**.

### Today page (mockup approved 11 Dec 2026)
- **Coach note** at the top, written from the last 7 days.
- **Today**: the planned session first, with Swap and Rest day, then habit ticks, then one Save button showing the XP.
- **This week**: Mon to Sun strip against the weekly session goal; planned rest counts.
- **Overall score** (70% results, 30% consistency, as v4), **What you're improving** (metrics), **Sunday recap** with Use this plan / Edit, and the v4 month habit grid below.

### Decisions
- Repo stays public; its docs describe the product in general terms only.
- Data in Supabase (free tier). The anon key may sit in the page; the service-role key is only ever a secret for the connector.
- Coach times: 06:30 daily note, Sunday 18:00 recap.
- The hidden v3 features (Iron 75, Hyrox, photos, share cards, exercise library, badges, kit) are retired in phase 2. They remain in git history.
- Scheduled tasks run on Matt's Claude account, so they coach Matt only. Coaching friends needs a server-side coach on the pay-per-use Claude API, priced before phase 4.

### Phases
Each phase ends with screenshots and Matt's OK before anything goes live.
1. **Foundations**: Supabase schema and setup steps, docs cleaned, `checkin_saved` analytics event.
2. **New Today page**: build the mockup on Supabase, import v4 data from an export file, retire the v3 code.
3. **Claude coach**: connector, `fitquest-coach` skill, the two scheduled tasks.
4. **Friends**: invites, opt-in friends board, server-side coach. Measure day-7 and day-28 check-ins with 3 to 5 friends over 4 weeks.
5. **Public launch**: landing, sign-up, privacy page, data export and delete; optional Strava or step import and web push.

## v5.0 built (phase 2, 14 Dec 2026)
Service worker cache `fq-v5.0.0`. The old v3/v4 code (`core.js`, `howto.js`, the old `app.js`) is removed; it stays in git history. A browser's old `fitquest-v2` save is never deleted.

- **Files:** `app.js` (the page), `import-v4.js` (bring v4 data over), `vendor/supabase.js` (supabase-js 2.120 UMD, no build step), `tests/` (end-to-end tests against a local stand-in for Supabase).
- **Sign-in:** email magic link (`signInWithOtp`, redirect back to the page). No passwords.
- **Setup:** name, sessions per week, pick 3 habits, one optional metric. If the browser holds a v4 save, a "Bring over my data" card skips setup.
- **v4 import:** profile name, weekly goal and XP; active habits (unknown or sensitive v4 habit ids get neutral names); metrics with baseline and target; every logged value as a metric entry (a scored metric with no dated value gets today's current value); every day as a check-in marked as already rewarded. Days already in the account are skipped. Also works from an exported JSON file. Runs once per browser (`fitquest-v5-imported`).
- **Today:** the planned session from this week's accepted plan (or "Train today?"), Swap (Gym, Run, Walk, Ride, Swim, Class, Sport, Mobility, Other), Rest day, tick for trained, then habit ticks and one Save button showing the XP still to earn. Status is stored as `trained`, `rest`, or `skipped` (not answered).
- **XP:** check-in 20, training day 30, habit 5, personal best 75. Stored on the profile; never goes down. Levels and stage names as v4.
- **This week:** Mon to Sun with done, rest, planned rest and missed days, using the v4 rest-budget rule. "Plan this week" sets a session or Rest per day (saved as an accepted plan).
- **Score, metrics, habit grid:** v4 maths unchanged. Metrics log a new value inline; a value that beats the best gets the PB celebration. Habits are rows with `active_from`/`active_to`, so stopping a habit keeps its history. Past days in the grid are editable without XP; ticking today after saving grants the habit XP.
- **Coach panels:** the morning note shows when a `coach_notes` row of kind `morning` exists for today or yesterday; otherwise a "coach starts soon" line. The weekly recap shows the latest `recap` note from the last 7 days and any `suggested` plan for this week or later, with Use this plan (accepts it, dismisses the old one, adds any `habit_changes: [{add, icon}]`) and Edit.
- **Dropped from v4:** score-over-time chart, avatar drawing (an initial badge stands in), Settings toggle for the old app.

## v5.1 Claude coach (phase 3, 14 Dec 2026)
- **Connector:** `supabase/functions/fitquest-coach/index.ts`, a Supabase Edge Function that speaks MCP (streamable HTTP, JSON responses, no dependencies). Three tools: `get_week` (today in the person's time zone, goal, sessions this and last week, this week's plan, last 14 days with habits done and missed, metrics with start, now, best, target, a week and four weeks ago, recent notes), `write_coach_note` (morning or recap, one per day and kind), `suggest_plan` (a Monday, one session or Rest per day, optional one habit to add; replaces earlier suggestions for that week).
- **Access:** the URL carries `?key=<FITQUEST_CONNECTOR_KEY>`; a wrong or missing key gets 404. The function serves one person, `FITQUEST_OWNER_EMAIL`. It uses the service key Supabase provides to functions, so it can write coach notes, which people cannot.
- **Time zone:** the app saves the browser's time zone to `profiles.timezone` on load; the connector uses it for "today".
- **Rules:** `coach/COACH.md` (voice, morning note, Sunday recap and plan, never-list).
- **Schedule:** two scheduled Claude tasks on Matt's account, 06:30 daily and Sunday 18:00 local, each using the FitQuest connector and sending a phone notification.
- **Schema:** grants for the Data API added to `schema.sql` (newer Supabase projects do not expose tables automatically).
- Tested locally: `tests/coach-test.sh` runs the function in Deno against the test database (wrong key, initialize, tools/list, each tool, a bad plan).

## v5.2 gauntlet polish (15 Dec 2026, live)
Built in a gauntlet loop: blind judges compared each change with the previous version, and test-user agents who never saw the code ran the key jobs. A change shipped only if it won the blind comparison, no test user did worse, and every check stayed green. Harness and ledger: `gauntlet/`. Service worker cache `fq-v5.2.0`.

- **Today matches the coach.** With no accepted plan, Today shows the coach's suggested session ("Run · Coach suggests"). The session row has Swap, Rest day and a labelled **Done**. Swapping no longer marks the session done. Controls stay in place after tapping (the option that no longer applies is greyed out), so rows never move under a quick tap. Once nothing has changed since saving, the button becomes a quiet "✓ Saved for today".
- **Save reward:** a toast at the top ("+60 XP · Run recorded") that never covers the Save button.
- **This week** shows suggested days dashed. **Weekly recap** shows the plan as seven labelled days with today marked, plus any habit it adds. After "Use this plan" the card stays with "Plan in use" and Change it.
- **Metrics:** change in the metric's own units and direction ("↓ 2.4 kg since start", "1:35 faster"), "3.6 kg to go to 78 kg" on every row, a sparkline, a labelled score, "Log kg" buttons, the unit in the log box and a live preview of the new value. Score maths unchanged.
- **Empty, loading, error:** the first load fails fast (no retries, 15 s timeout) into an error box with Try again in place. Loading shows a branded skeleton. Before the first score there is a "No score yet" ring (the en dash glyph rendered as a white box). Empty Today, metrics and grid offer one-tap habit and metric chips.
- **Setup:** two steps. Step 1: name (optional), sessions per week (1 to 7 picker, default 4), and three suggested habits already picked. Step 2: pick one number to improve. A preset asks only "Where are you now?" and "Goal: down to/up to"; "Something else" shows the custom fields. Old-data import sits behind "Used Fit Quest before?" and opens on its own when a v4 save is found.
- **Phone:** a one-row header that doesn't stick (avatar, streak, XP bar, gear). The habit grid shows the 7 days ending today, with week paging and names truncated (full name in a title). Modals are bottom sheets that are always in view. Desktop keeps the full month.
- **Accessibility:** primary buttons use dark text on the same orange (6.2:1). axe WCAG 2.1 AA violations went from 55 to 0. Fonts: one variable Inter face, and the unused Barlow 600 is removed.

## v5.3 instant save, plan and scores (15 Dec 2026, owner approved the three targets)
Service worker cache `fq-v5.3.0`.
- **Instant save:** the Save button is gone. Every tap on Done, Rest day, a habit tick, a swap, or today's cell in the habit grid shows straight away and saves in the background. Saves run one at a time in tap order, and each writes the card's latest state. A failed save puts the tick back and says so. A status line ("Tap what you did today. It saves as you go." / "Saving…" / "✓ Saved · +60 XP today") stands in for the button. XP rules are unchanged, except that check-in XP needs at least one thing recorded. A "+5 XP" float appears per habit, and the bigger toast shows for the first check-in and the session. Today patches the page in place so controls never move under a tap. A swap before Done is saved as `session_type` with status `skipped` (no XP), so it survives a reload.
- **Coach plan:** the This week card opens with a headline ("1 of 4 sessions · 3 to go in 6 days"). It only says "on track" from an accepted plan. Suggested days show dashed in This week, and the recap holds the plan strip, "Nothing changes until you use it", Use this plan and Change plan. A habit the plan adds is an opt-in checkbox, off by default. After accepting, a "Plan in use" banner stays. "Change plan" is the one editing verb. The editor opens pre-filled with the coach's plan, with full day names and today highlighted, and its Save stays in view. The morning note links to the plan ("See this week's plan from your coach").
- Tested, not adopted: showing the week once (moving the plan into This week, or replacing the This week preview with a pointer). Blind judges preferred seeing the suggestion in both places (3/8 and 4/8).

### Score rule change (15 Dec 2026, owner approved)
Real data showed scores nobody could trust: Push-ups 20 to 31 scored 100 with 9 reps still to go (+55% saturates the % curve), Plank 99 with no target. New per-metric rule, smallest honest fix:
- **With a target:** score = 50 + 40 × progress toward the target (0% of the way = 50, halfway = 70, target met = 90), then +20 per extra 100% of the gap, so 100 only at 150% of the way. Going backwards drops 40 per gap, floored at 0.
- **Without a target:** the % change curve as before (0% = 50, +10% = 73, +20% = 88), capped at 90. Only a met target can score above 90.
- Unlogged metrics still don't count; the row shows "–" and "log to score". (Changed in v5.4: they score 0.) Results is still the mean, Overall still 70/30.
- Effect on the seeded users: returning 73 to 69 (Results 73 to 69), long 75 to 72 (Results 77 to 73). Consistency unchanged.
- The Overall card now says what moved it this week (the part that moved most, with last week's sessions and habit rate, or the metric that changed most) and one next step. A points effect is shown only when computed by re-scoring with that change ("+1 consistency"); otherwise it points at an unlogged or stale (7+ days) metric with no claimed effect.

## v5.5.1 edit a goal (20 Dec 2026)
Service worker cache `fq-v5.5.1`. Before this a number you were improving could only be added or stopped, so a target missed at setup could never be set.
- Settings > What you're improving: each row has **Edit**, which opens name, unit, which way is better, start and target in place. Empty target means none. Logged numbers are kept.
- Today card: a metric with no target shows **Set a target**; one with a target shows **Change** next to "x to go". Both open that edit with the target field focused.
- A target must be a number on the better side of the start (below it when lower is better), on add and on edit; otherwise it would never score.

## v5.8 routines and the exercise picker (22 Dec 2026, owner approved the mockup)
Service worker cache `fq-v5.8.0`. Code in `routines.js`; mockups in project files `routines-mockups/`. Table `routines` came with the v5.7 SQL, so there is no new database step.
- **Today:** on a gym day (or a day with no plan) the session card becomes the routine done longest ago ("Next up"), in its colour, with one tap to start. The others are tiles below. With no routines yet, one row offers to set up Push, Pull and Legs. Settings also opens routines on any day.
- **Look:** one of four colours, each with its own artwork, so routines read apart at a glance.
- **Set up:** Pick your split (Push, Pull, Legs, Full body) adds routines with exercises filled in, or build your own. Editor: name, colour, sets, reps and kg, order, add, remove. Delete archives the routine, so past workouts keep their link.
- **Starting numbers:** the routine decides the exercises and how many sets. Reps and kg come from the last time you did that exercise in any workout; the routine's own numbers are only for the first time.
- **After a workout:** without a routine, the summary offers "Save as a routine". If you changed the exercises of a routine, it offers to use them from now on. Both are off until ticked.
- **What it trains:** a simple front and back figure, our own drawing, lights up the main muscles of the routine's exercises.
- **Picker:** search by name or common nickname ("rdl"), filter by muscle and equipment, tap to add several. Order: ones you've used, then common ones, then the rest. If nothing matches you can add your own. If the list can't load, the common ones still work. Held exercises (planks, hangs) count seconds.
- **Exercise data:** `exercises.json`, 667 exercises built by `tools/build-exercises.js` from MoveKit's open data (CC BY 4.0), with the credit in the picker and in Settings. Cardio and stretches are left out because they aren't logged as sets. **MoveKit's videos and pictures are watermarked and licensed for evaluation only, so they must not be used in the app.**

## v5.7 workouts, set by set (21 Dec 2026, owner approved the mockup)
Service worker cache `fq-v5.7.0`. Code in `workout.js`; mockups in project files `workout-mockups/v2/`.
- **Session card:** Today's session is one bold orange card (blue on a rest day) with the habits grouped in one card below. A Gym session, or a day with no plan, gets **Start workout**. Mark done still works on its own, so logging sets is always optional.
- **Workout screen:** big timer and a ring for sets done; both shrink into a slim bar on scroll. The current exercise's header ("Set 3 of 5 · last 5×12 · 20 kg" and a bar per set) stays pinned. The current set is large, with + and − and one Set done button; the other sets are quiet rows you can still edit or tick. A changed number carries to later sets that had the old one.
- **Starting list:** the exercises from the last workout, filled in with what was lifted last time. Skipped exercises stay on the list; ✕ removes one. Add exercise offers ones used before, then common ones, or your own (kg, or body weight and reps only).
- **New best:** the exercise's total (reps × kg, or reps for body weight) beats every earlier workout. Gold card, badge and confetti, no XP. The first time you do an exercise there is nothing to beat, so no badge.
- **Next time:** if every set matched or beat last time's, suggest one small step up in kg (one more rep for body weight); otherwise stay. The suggestion shows as a tap ("Try 22.5 kg") on the first set next time; it is never filled in by itself.
- **Finish:** a summary led by total kg lifted, then Save. Saving ticks the day's Gym session with the usual XP. A workout left open past midnight saves to the day it started, with no XP.
- **Never lose a set:** the workout in progress is kept on the device after every tap and reopens where it was. If saving fails it stays put and can be retried without being saved twice. After 30 minutes without a tick, the end time is the last tick.
- **Data:** table `workouts`, one row per finished workout, exercises as jsonb. Start workout stays hidden until the table exists (`supabase/v5.7.sql`). The same file adds `routines`, not used yet, for saved routines next.

## v5.6 challenge, badges, phone tabs, goal check (20 Dec 2026, owner approved the mockups)
Service worker cache `fq-v5.6.0`. Mockups: project files `v56-mockups/`.
- **Phone tabs:** under 820 px wide the page splits into three tabs in a bottom bar: Today (Today, coach note, This week), Progress (player card, challenge, numbers, recap) and History (habit grid). Desktop stays one page.
- **Challenge:** opt-in, 30, 60 or 75 days, starting today. Steady: a missed day doesn't count. Hard: a missed day sets the count back to 0. A day counts when it's a hit (trained or planned rest) and every habit is ticked; today can only count, never miss, until it's over. Stored in `profiles.challenge` (jsonb: start, days, mode, finished list); the card stays hidden until that column exists (`supabase/v5.6.sql`). Finishing gets a moment and is kept for the badge.
- **Badges (12), worked out from history:** First check-in, Perfect day, Perfect week, Goal week, Four in a row, Week on fire (7-day streak), Unbreakable (30-day), New best, Ten bests, Level 5, Slot earned, Challenge done. Shown on the player card (latest 6 and a count); tap for the full set with how to earn each. A newly earned badge gets a moment (remembered per device).
- **Goal check:** after two full weeks under the session goal, This week offers "Aim for N−1" or "Keep N"; Keep hides it for that week.

## v5.5 game round (20 Dec 2026, owner approved the mockups)
Service worker cache `fq-v5.5.0`. Mockups: project files `v55-mockups/` (dark) and `v55-mockups/light/` (as shipped).
- **Layout (owner):** Today (session and habit ticks) is the first block when you land, on phone and desktop; the coach note sits below it.
- **Light theme (owner):** light and bright is the default: pale grey page, white cards, the same orange accent, darker amber, green and blue for text so everything passes WCAG AA. Settings has a Look switch (Light / Dark), kept per device in `localStorage` (`fq-theme`) and applied before first paint.
- **Player card:** replaces the Overall score panel. Big rating (OVR = the overall score), tier and colour: Bronze under 50, Silver 50+, Gold 70+, Elite 85+, a bar to the next tier ("1 to Gold"), one tile per tracked number plus Consistency, then Why and Next. Reaching a higher tier than last time gets a full-screen moment (remembered per device; first load only remembers).
- **Perfect day:** session or rest answered plus every habit ticked: +15 XP once per day (`xp_granted.perfect`) and a full-screen moment. Moments queue one at a time, clear themselves in about 2 s and never block taps. New bests get a bigger celebration.
- **Habit slots:** 3 to start; each Mon–Sun week with every habit done on 6+ days earns one more, up to 8. Worked out from check-ins, so no new data. Today shows progress ("Slot 5: every habit on 6 days this week · 4/6"); Settings shows "4 of 4 slots" and hides Add when full. Setup lets you pick up to 3. People who already have more habits keep them.
- **Forgiving streak:** the first missed day in each Mon–Sun week doesn't break the daily streak (🛡 in the header, greyed once used). New week streak: weeks in a row at the session goal; this week joins once it's hit.

## v5.4 week-one fixes (19 Dec 2026, owner approved the review's order)
From the 16 Dec retention review, priority 1. Service worker cache `fq-v5.4.0`. Friends (PR #8) is paused and not part of this.
- **Fix a past day.** Any day in This week before today is a button. It opens a sheet for that day: Trained / Rest / Not logged, the session type (defaults to the planned one, else Gym), and that day's habits. ‹ › step through days, up to 14 days back (owner: people who miss a few days but keep their habits must be able to catch up). On a Monday, "fix yesterday" reaches last Sunday. Saves on every tap, in order, like Today; a failed save rolls back and says so. **No XP for past days**: XP is for logging on the day, so back-filling can't be farmed. Past days do count for streak, week and score. Scoring rules are unchanged: an explicit Rest is still a miss once the week's rest budget (7 − goal) is used up.
- **Unlogged numbers score 0** (owner's call, 19 Dec 2026, replaces "unlogged metrics don't count"). A metric with no log yet shows 0 and "log to score", and counts as 0 in the Results mean from the day it was created. Effect: a new user's Overall starts low and jumps on the first log; Next already says "Log your deadlift to start scoring it".
- **Sign-in code.** The email now carries a code (and still the link). The app asks for the code, so sign-in works inside a home-screen app on iPhone, where a link opens Safari instead. Needs the Supabase email template to include `{{ .Token }}`; see `supabase/README.md`.
- **Morning reminder (web push).** The app asks once, under the coach note: "Get this note as a notification each morning" (Turn on / Not now, asked again after 7 days). Settings has a Morning reminder panel (on/off per device; iPhone users are told to add it to the Home Screen first, which iOS requires). When the coach saves a note, the coach function sends it to each device as a push (title "Your coach" or "Your weekly recap is ready", body = the coach's `notify` line or the note's first sentence). Tapping it opens or focuses Today. Push is sent from the function with WebCrypto (aes128gcm + VAPID), no third party; dead devices are removed. Signing out removes this device. Table `push_subscriptions`, own rows only.
- **Fresh on return.** Coming back to the app after 5+ minutes reloads the data quietly, so a phone app left open overnight shows the new day and the new note. A failed background reload keeps the screen as it was.
- **Retention counts.** `fitquest_retention()` in the database: per person, active days (trained, rest or a habit ticked), active in the last 7 and 28 days, came back on days 7–13 and 28–34 after sign-up. Only the service role can call it (or the owner in the SQL editor). The coach function has `get_retention` so Claude can answer "is anyone sticking with it". No third-party analytics.

## Earlier versions (summary)
- **v1 to v2 (Oct 2026)**: phone-first game with XP, levels, streaks, a bobblehead avatar, an athlete card, earn-your-habits slots, progress photos and Iron 75 challenge tiers.
- **v3 (Oct to Nov 2026)**: goals-based tracking across six sports with 14-day baselines, a goal cap, bar charts, how-to animations, Hyrox race logging, offline PWA, avatar daily energy, and opt-in PostHog analytics.
- **v4 (Dec 2026)**: the app had grown too big and was not being used, so v4 cut it to one desktop page. Its spec follows. Full detail of earlier versions is in git history.

## v4 simple core (10 Dec 2026, live)

Matt had not used the app. It had grown too big (Hyrox, photos, exercise library, badges, kit, share cards, Iron 75 and more) and the layout was phone-only (`main` capped at 560px). v4 is a radically simpler, **desktop-first** tracker. Phone is a stacked fallback, not the design target. Old features are **hidden, not deleted**, behind one settings switch. The save key is still `fitquest-v2`. Photos stay in IndexedDB. Nothing is wiped.

Service worker cache: **`fq-v4.0.0`**. Bump `VERSION` in `sw.js` on every release so installed copies update.

### What you see
One desktop page, aimed at about 1280–1600px wide.

- **Header:** level, XP bar (XP only goes up), avatar, name, plan streak.
- **Left:** overall score, results vs consistency, daily check-in.
- **Right:** tracked metrics (now / best / target and progress) and the weekly overall-score chart.
- **Full width under that:** the month habit grid (it needs the width; a 31-day sheet does not fit a side column).
- **Under 960px** the two columns stack. The habit grid scrolls sideways and the habit names stay pinned. Today is scrolled into view when the grid is wider than the screen.

Onboarding is five short steps: name, pick metrics, baselines and optional targets, sessions per week, three habits. There is no intensity picker. The name can be left blank (the header says Athlete).

### Metrics
The catalog is the existing goal list (running, cycling, swimming, rowing, strength, bodyweight) plus three body metrics: **body weight**, **resting heart rate**, and **sleep**. Hyrox goals are not offered here; they remain on the advanced tracker. FTP is the existing FTP goal, and the number you type is your FTP in watts.

Each tracked metric has a **baseline** (starting value), a **current** value and an **optional target**. Weight, resting heart rate and times are lower-is-better. FTP, lifts, reps, holds, distance and sleep are higher-is-better.

### Results score (0–100)
Direction-aware change from **your** baseline, not from other people:

```
r = (baseline − current) / |baseline|     when lower is better
r = (current − baseline) / |baseline|     when higher is better
```

If the baseline is 0 (for example pull-ups), divide by the gap to the target, or by a small default span if there is no target.

```
score = 100 / (1 + e^(−r / 0.10))
```

| Change from baseline | Score |
| --- | --- |
| −20% | 12 |
| −10% | 27 |
| 0% | 50 |
| +5% | 62 |
| +10% | 73 |
| +20% | 88 |
| +30% | 95 |

The curve is centred on 50 so "no change yet" is neutral, and it flattens so one huge jump cannot leave the 0–100 range. **Results** is the unweighted average of those scores. A metric counts only after you log a value (a baseline alone does not). Adding a metric therefore does not pull the average until you update it.

A target is a **progress bar only** (`how far from baseline toward the target`, which may pass 100%). It does not change the score, so a soft target cannot inflate Results and a hard one cannot punish them. *(Superseded 15 Dec 2026: see "Score rule change" above.)*

### Consistency, streak, overall
You set sessions per week (1–7). The other days that week are **planned rest**.

Over a rolling 4 weeks, and not before the day you started:

- Each day is a session slot. Training is a hit. The first `(7 − goal)` non-training days in that Mon–Sun week are planned-rest hits, including days you did not open the app. Any further day without training is a miss.
- Each active habit on each counted day is a slot. It is a hit only if it is ticked.
- Today does not count as a missed session until you answer Trained or Rest. Habit ticks count as soon as you mark one.
- Consistency = (session hits + habit hits) / (session slots + habit slots), as a percent.

**Overall = 70% results + 30% consistency**, rounded. If you have no scored metric yet, overall is consistency. If no day has counted yet, overall is results, or an em dash if neither exists. The score is current form and **can go down**.

**Streak** is consecutive plan-hit days ending today (or yesterday, if you have not answered today). Planned rest counts. It is separate from the old persona streak, which is left untouched.

### Check-in, habits grid, rewards
Daily check-in: Trained or Rest, tick habits, optionally type a new value for any metric. XP (flat ×1 while this page is on, so the hidden intensity multiplier does not apply): check-in 20, training day 30, each habit 5, personal best 75. The same level curve as before: level L needs `50·L·(L+1)` XP. Level-up still celebrates. **XP and level never go down.** While advanced features are off, the old missed-day XP penalty does not run.

A personal best is a logged value that beats that metric's best (the baseline counts as the first best). The full-screen PB celebration is the existing one. The avatar is the existing bobblehead; its stage now follows **level** (1–2 Couch Starter, 3–4 Getting Going, 5–7 Solid, 8–11 Athlete, 12+ Elite Machine) instead of the old rating.

**Habits** use the old start-with-3 list and the earn-a-slot rule (6 of 7 solid days unlocks one slot). "Trained today" is the check-in toggle, not a grid row, so it is not counted twice. Habits that only the old app offered stay on a save that already has them active.

The habit panel is a month sheet:

- Rows are the current habits. Columns are days 1–31 (or 28–30) of the month you are viewing.
- Each cell is a checkbox. Future days are disabled. This month and past months can be edited.
- The **Done** row is that day's ticks ÷ habit count, as a percent.
- A line chart plots that daily percent across the month (0–100).
- ‹ › moves month by month, back to the month you started and not past this month.
- Today's cells write the same `checkins[date].habits` list as the check-in, so they stay in sync and feed consistency. XP for a habit is granted on check-in (or, after you have checked in, when you tick a new one). Editing an earlier day updates consistency and does not grant XP. Unticking never removes XP.

### Hidden, not deleted
`Show advanced features` lives at the top of Settings and defaults **off**. On, it opens the previous app (badges, Hyrox, photos, exercise library and how-tos, kit, share cards, Iron 75, intensity and depth, the old phone layout). Off returns here. Goals, sessions, habits, photos, XP and profile settings already stored are kept either way.

PostHog stays opt-in: no capture until the user says yes, still no name, photos, weight or typed text. From v4.0.1 a saved check-in sends `checkin_saved` (first save of the day only), so day-7 and day-28 retention can be measured.

### Migration
Existing onboarded saves gain `S.core` (version 4) once:

- Body weight and FTP map from `metrics` (FTP prefers the FTP goal when one exists, and keeps the higher of the test history and the FTP field).
- Each non-Hyrox goal that has at least one logged result becomes a metric: baseline from the goal, current from the latest result, best from the direction-aware best. Goals that were only picked, and never logged, stay in the advanced list rather than appearing with a template number as if it were a real baseline.
- Habit ticks and training days become check-ins, so the month grid, the streak and the score chart have history. Those check-ins are marked already-rewarded so XP is not paid again.
- Weekly sessions default to the recent training-day rate, clamped to 2–6, or 4 when there is not enough history.

`S.goals`, `S.sessions`, `S.habits`, `S.log`, `S.xp` and photos are not removed. New check-ins also write back into sessions and the weight/FTP fields so turning advanced features on still shows the work.
