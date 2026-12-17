# Gauntlet ledger

## Round 0: baseline (15 Dec 2026, v5.1 on main)

**Gates:** syntax ok, both e2e pass, axe 55 nodes (color-contrast on white-on-orange buttons, one unlabelled select), 0 console errors, 61.9 KB shipped, ready in about 1 s.

**Blind judge (one fresh judge, 14 single screens vs Streaks, Apple Fitness, Strava, Duolingo):** overall 4/10, mean of the screens 4.7.
Lowest: error state 1 (bare "Loading…" for about 10 s before any message), phone habit grid 3, long-content phone 4, log a weight 4, empty first day 4 (score renders as a white box).
Judge's top three:
1. Failure and empty states look broken: about 10 s of "Loading…" before an error, and a white box where the score should be.
2. The phone month grid is clipped to today and future days, so fixing a past tick is nearly impossible. The phone header takes about 270 px.
3. The cards contradict each other: the coach says "Run day" while Today says "No plan yet". The suggested plan is a text string with no days, and the save toast covers the Save button.

**Persona runs (fresh agents, no code):**
| Job | Device | Done | Commands | Main problem |
| --- | --- | --- | --- | --- |
| Set up (3 habits, weight 92 → 85) | phone | yes | 7 | Weight chip gives no feedback: its form is below the fold, Start is off screen |
| Record today (ran, slept, water) | phone | yes, not confident | 6 | Today never says the session was a run; "Train today?" stays a question |
| Accept the coach plan, Friday to swim | desktop | yes | 8 | The plan editor opens out of view; the plan is a text line |
| Log weight 81.2, how far to goal? | phone | yes | 13 | No "kg to go"; "+3% from start" reads as a gain; the target is only in Settings |
| Fix last Thursday's water, explain score | desktop | yes | 8 | The score gives no clue what to do; the grid is at the very bottom |

## Round 1 (15 Dec)
Three builders, one area each. Each was judged blind against round 0, A/B shuffled.
| Change | Blind picks | Test user | Result |
| --- | --- | --- | --- |
| Today, week and recap tell one story; plan as 7 days; reward toast at the top | 16/16 | record today: 6 → 6 commands, now confident; accept plan: 8 → 7 | shipped |
| Metrics in own units, kg to go, sparkline, labelled score | 8/8 | log weight: 13 → 6 commands, answered correctly | shipped |
| Fail-fast error, skeleton loader, empty score, inline add chips | 10/10 | – | shipped |
Gates after merge: e2e pass, axe 54, 0 console errors, 72.0 KB (over the +15% budget on our own files; raised with the owner).

## Round 2 (15 Dec)
| Change | Blind picks | Test user | Result |
| --- | --- | --- | --- |
| Phone: one-row header, 7-day grid with week paging, bottom sheets | 8/8 | fix a past day on a phone: done in 15 commands (no phone baseline) | shipped |
| Labelled Done, swap doesn't tick, quiet saved state, dark-on-orange buttons, trims | 13/13 | record today: 6 → 8, 1 wrong turn (rows moved after Done) | redo |
| Redo: controls stay put after tapping | 10/10 | record today: 7, no wrong turns | shipped |
| Guided 3-step setup | 4/4 (2 judges) | setup: 7 → 13 commands | redo |
| Redo: 2 steps, habits pre-picked | 2/2 | setup: 7 commands | shipped |
Then by hand: the last two contrast issues (future grid days, days before start). axe 0.

## Round 3: full re-run (15 Dec)
**Blind judge vs best in class (same 14 screens, fresh judge):** overall 4 → 5.5; mean of the screens 4.7 → 5.7. Error state 1 → 7, phone grid 3 → 5, log weight 4 → 6, empty day 4 → 5.
**Test users (fresh, same jobs):** setup 7 → 8 commands; record today 6 → 6; accept plan + Friday swim 8 → 6; log weight + how far 13 → 8 (now answered from the screen, not from Settings); fix past day + explain score 8 → 6. All completed.
**Gates:** e2e pass, axe 55 → 0, console errors 0, ready about 1 s, our files 61.9 → 73.4 KB (about 1% of the whole page).
**Judge's top three now:** (1) ticks need a separate Save while the grid and Settings save instantly; (2) the week shows twice (This week and the recap plan) and the page repeats itself; (3) score oddities with real data (push-ups 100 with 9 reps to go, plank 99 with no target) and truncated grid names.
Owner decision (15 Dec): the size budget counts the whole page. Baseline 399.7 KB, now 388.9 KB (the removed font outweighs the code growth), budget 459.6 KB: green.

## Round 4: owner-approved targets (15 Dec, on v5.2)
| Change | Blind picks | Test user | Result |
| --- | --- | --- | --- |
| Ticks save instantly, no Save button | 11/12 (the one loss was two identical screens) | record today: 9 commands vs 6; no wrong turns; the user checked yesterday's water in the grid instead of wrongly ticking today's | shipped |
| Scores follow the target; score card says why and what next | 8/8 | fix past day + explain score: 5 vs 6 | shipped |
| Week once: plan moved into This week | 3/8 | accept plan: 10 vs 6, 1 wrong turn | redo |
| Redo: plan in recap, pointer in This week | 4/8 (2 judges) | accept plan: 5 | redo |
| Redo 2: v5.2 layout + pre-filled editor, opt-in habit, "Change plan", headline | 7/8 | accept plan: 11, then 9 after adding a link from the coach note (v5.2: 6) | shipped, slower plan job flagged to the owner |
Gates: e2e pass, axe 0, console errors 0, 401.1 KB (budget 459.6 KB).
