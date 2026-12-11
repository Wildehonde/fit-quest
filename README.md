# Fit Quest

A gamified tracker for general fitness and habits. Pick what you want to improve, set a weekly training goal, tick a few habits each day, and watch your score, streak and level climb.

Live: https://wildehonde.github.io/fit-quest/

## Status
- **v4 (live)**: one desktop page with a ten-second daily check-in, custom metrics, an overall score (70% results, 30% consistency), a monthly habit grid, XP, levels and personal bests. Data stays in the browser (`localStorage` key `fitquest-v2`).
- **v5 (in progress)**: the same page backed by Supabase, so data syncs across devices, plus a Claude coach that writes a short morning note and a Sunday recap with next week's plan. See `DESIGN.md` for the plan and every design decision.

## Run locally
    python3 -m http.server 8787
Open http://localhost:8787. Add `?demo` to load sample data (this replaces your saved data in that browser).

## Files
- `index.html`, `styles.css`, `fonts.css`: page shell and styles.
- `core.js`: the v4 page (check-in, metrics, score, habit grid).
- `app.js`, `howto.js`: the older app, hidden behind Settings › Show advanced features; to be retired in v5.
- `sw.js`: offline service worker. Bump `VERSION` on every release so installed copies update.
- `supabase/`: v5 database schema and setup steps.
- `DESIGN.md`: product and design decisions.

## Privacy
Usage analytics are off unless you opt in, and never include your name, weight, photos or anything you type.
