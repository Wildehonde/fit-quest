# Fit Quest

A gamified tracker for general fitness and habits. Pick what you want to improve, set a weekly training goal, tick a few habits each day, and watch your score, streak and level climb.

Live: https://wildehonde.github.io/fit-quest/

## Status
- **v4**: one desktop page with a ten-second daily check-in, custom metrics, an overall score (70% results, 30% consistency), a monthly habit grid, XP, levels and personal bests. Data stays in the browser (`localStorage` key `fitquest-v2`).
- **v5**: the same page backed by Supabase, so data syncs across devices, plus a Claude coach that writes a short morning note and a Sunday recap with next week's plan. See `DESIGN.md` for the plan and every design decision.

## Run locally
    python3 -m http.server 8787
Open http://localhost:8787 and sign in with an email link. Add `http://localhost:8787` to the Supabase redirect URLs first.

## Files
- `index.html`, `styles.css`, `fonts.css`: page shell and styles.
- `app.js`: the page (sign-in, Today, week, score, metrics, habit grid, coach panels).
- `import-v4.js`: brings data over from the v4 app.
- `vendor/supabase.js`: Supabase client.
- `tests/`: end-to-end tests against a local stand-in for Supabase.
- `sw.js`: offline service worker. Bump `VERSION` on every release so installed copies update.
- `supabase/`: v5 database schema and setup steps.
- `DESIGN.md`: product and design decisions.

## Privacy
Usage analytics are off unless you opt in, and never include your name, weight, photos or anything you type.

## Credits

Exercise data by [MoveKit](https://movekit.com), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), adapted (see `tools/build-exercises.js`).
