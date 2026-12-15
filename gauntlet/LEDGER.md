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
