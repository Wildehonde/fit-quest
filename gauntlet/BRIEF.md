# Gauntlet brief: Fit Quest v5

## What the app is for
A gamified tracker for general fitness and habits. One person (the owner first, then friends) opens it once a day, mostly on a phone, to say whether they trained, tick a few habits and now and then log a number. A coach (Claude) writes a morning note and a Sunday recap with next week's plan. The product problem is retention past week one, so the daily check-in must be fast and rewarding, and the page must make "how am I doing" obvious.

Stack: static HTML/CSS/JS (no build), Supabase (auth, Postgres with row-level security), GitHub Pages. Everything is in `app.js` and `styles.css`.

### Key jobs
1. Sign up and finish setup (name, weekly goal, habits, one metric).
2. Daily check-in: say trained or rest, tick habits, save.
3. Swap today's session for a different one.
4. Log a new number (for example weight) and see progress to the target.
5. Plan this week.
6. Read the coach's weekly recap and accept (or edit) the suggested plan.
7. Understand how the week is going and what the score means.
8. Fix a habit tick on an earlier day.
9. Change settings: add a habit, change the weekly goal.

## Run it locally (seeded, fixed clock)
    tests/db.sh                                  # Postgres + PostgREST stand-in on :3001
    python3 -m http.server 8787 &
    node gauntlet/harness/capture.js gauntlet/captures/<name>   # all jobs, desktop + phone
    node gauntlet/harness/gates.js gauntlet/results/gates-<name>.json
Seed states (`gauntlet/harness/seed.js`, synthetic people only): `fresh` (new account), `returning` (six weeks of history, coach note today, recap with a suggested plan), `empty`, `long` (long names, 8 habits, 6 metrics), plus error and slow-loading states. Clock: Tue 15 Dec 2026 07:30, Africa/Johannesburg.

## The bar
Best in class for this kind of app: **Streaks** (iOS habit tracker; one-tap daily ticks), **Apple Fitness** (rings: progress at a glance), **Strava** (training log, weekly progress), **Duolingo** (streaks, XP and daily reward done right). Reference screenshots could not be captured: this environment's network blocks the app-store and product image hosts, so `vs-ref` judging uses the judge's own knowledge of these products, and there is no image hold-out set. That is a known weakness of this run.

Brand rules (from DESIGN.md and the owner): dark, game-like, orange accent, Barlow Condensed headings, Inter body. General fitness positioning only.

## Axes
Visual polish, usability of each key job, copy and empty/error states, onboarding, performance, accessibility, reliability, phone layout.
Coupled (one owner at a time): `styles.css` tokens and shared components, the data model, `render()`. Independent: each block function in `app.js` (`todayBlock`, `weekBlock`, `scoreBlock`, `metricsBlock`, `recapBlock`, `habitGrid`, `settings`, `setupPage`, `signInPage`), though they share two files, so builders run one at a time per file region.

## Gates
- `node --check` on every script; both e2e tests pass (`tests/e2e-new-user.js`, `tests/e2e-import-v4.js`).
- axe WCAG 2.1 AA on 7 states: no new violations (baseline: 55 nodes, rules color-contrast and select-name).
- No console errors. Whole page bytes (HTML, CSS, JS including vendor/supabase.js, fonts) within +15% of baseline 399.7 KB (owner decision 15 Dec; was own files only).
- Capture script walks every job with no failed step.

## Budget and ship target
3 rounds before reporting (owner's rule: no big spend without OK), builders one at a time on shared files. Winners land on branch `claude/project-thread-ch5ycb` with a PR. Nothing goes live: the owner sees before/after screenshots and merges.
