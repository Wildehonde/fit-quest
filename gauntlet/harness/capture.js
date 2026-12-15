// Walk each key job and screenshot each step at desktop and phone sizes.
// Usage: node gauntlet/harness/capture.js <outDir> [desktop|phone|both] [jobFilter]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const seed = require('./seed');
const { sql } = require('../../tests/lib');
const { TODAY } = seed;
const { open, BASE } = require('./lib');

const out = path.resolve(process.argv[2] || 'gauntlet/captures/current');
const views = (process.argv[3] || 'both') === 'both' ? ['desktop', 'phone'] : [process.argv[3]];
const only = process.argv[4] ? new RegExp(process.argv[4]) : null;
const pause = ms => new Promise(r => setTimeout(r, ms));
const btn = (p, re) => p.getByRole('button', { name: re }).first();

const JOBS = {
  'j1-onboard': async (p, shot) => {
    await p.goto(BASE); await p.waitForSelector('input[type=email]'); await shot('signin');
    await p.fill('input[type=email]', 'sam@example.com'); await p.locator('form button').first().click(); await pause(400); await shot('check-email');
  },
  'j1b-setup': { user: 'fresh', run: async (p, shot) => {
    await p.goto(BASE); await p.waitForSelector('form'); await pause(300); await shot('setup');
    await p.locator('input[name=name]').first().fill('Sam'); await p.locator('.chip', { hasText: /2L water/ }).click(); await pause(150); await shot('habits-changed');
    await btn(p, /^next$/i).click(); await pause(200); await shot('metric');
    await p.locator('.chip', { hasText: /body weight/i }).click(); await p.locator('[name=baseline]').fill('92.5'); await pause(150); await shot('metric-filled');
    await btn(p, /^start$/i).click(); await pause(900); await shot('first-today');
  } },
  'j2-checkin': { user: 'returning', run: async (p, shot, u) => {
    const one = q => sql(q.replace('$U', u.id)), xp0 = +one(`select xp from profiles where user_id='$U'`);
    await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(300); await shot('today');
    await btn(p, /^done$/i).click(); await pause(150);
    await btn(p, /7h\+ sleep/i).click(); await btn(p, /2L water/i).click(); await pause(150); await shot('ticked');
    await p.waitForFunction(() => window.V && V.pending === 0); await pause(600); await shot('saved'); // every tap saves: no Save button
    const row = one(`select status||' '||coalesce(session_type,'-')||' '||array_length(habit_ids,1) from checkins where user_id='$U' and day='${TODAY}'`), gained = +one(`select xp from profiles where user_id='$U'`) - xp0;
    if (row !== 'trained Run 2' || gained !== 60) throw new Error(`j2 not saved: ${row}, +${gained} XP`);
  } },
  'j3-swap': { user: 'returning', run: async (p, shot) => {
    await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(300);
    await btn(p, /swap/i).click(); await pause(250); await shot('swap-open');
    await btn(p, /walk/i).click(); await pause(250); await shot('swapped');
  } },
  'j4-log': { user: 'returning', run: async (p, shot) => {
    await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(300);
    const row = p.locator(':is(.m,[data-metric]):has-text("Body weight")').first(); await row.scrollIntoViewIfNeeded();
    await row.getByRole('button', { name: /log/i }).first().click(); await pause(200);
    await p.locator('input[id^=log-]').first().fill('81.2'); await shot('log-open');
    await p.locator('input[id^=log-]').first().press('Enter'); await pause(600); await shot('logged');
  } },
  'j5-plan': { user: 'returning', run: async (p, shot) => {
    await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(300);
    await btn(p, /plan this week|edit this week|plan/i).click(); await pause(300); await shot('plan-open');
  } },
  'j6-recap': { user: 'returning', run: async (p, shot) => {
    await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(300);
    const b = btn(p, /use this plan/i); await b.scrollIntoViewIfNeeded(); await pause(200); await shot('recap');
    await b.click(); await pause(600); await shot('plan-used');
  } },
  'j7-overview': { user: 'returning', run: async (p, shot) => { await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(400); await shot('page', true); } },
  'j8-grid': { user: 'returning', run: async (p, shot) => {
    await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(300);
    await p.locator('table').first().scrollIntoViewIfNeeded(); await pause(200); await shot('grid');
  } },
  'j9-settings': { user: 'returning', run: async (p, shot) => {
    await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(300);
    await btn(p, /settings/i).click(); await pause(300); await shot('settings');
  } },
  's-empty': { user: 'empty', run: async (p, shot) => { await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(400); await shot('empty', true); } },
  's-long': { user: 'long', run: async (p, shot) => { await p.goto(BASE); await p.waitForLoadState('networkidle'); await pause(400); await shot('long', true); } },
  's-error': { user: 'returning', fail: true, run: async (p, shot) => { await p.goto(BASE); await pause(3000); await shot('error-3s'); await pause(9000); await shot('error-12s'); } },
  's-loading': { user: 'returning', slow: 5000, run: async (p, shot) => { await p.goto(BASE); await pause(900); await shot('loading'); } },
};

(async () => {
  const b = await chromium.launch(), log = [];
  for (const view of views) {
    fs.mkdirSync(path.join(out, view), { recursive: true });
    for (const [job, def] of Object.entries(JOBS)) {
      if (only && !only.test(job)) continue;
      const d = typeof def === 'function' ? { run: def } : def;
      const user = d.user ? seed[d.user]() : null;
      const p = await open(b, { user, view, fail: d.fail, slow: d.slow });
      let n = 0;
      const shot = async (label, full = false) => { const f = path.join(out, view, `${job}-${++n}-${label}.png`); await p.screenshot({ path: f, fullPage: full }); log.push({ view, job, step: n, label, file: path.relative(out, f) }); };
      try { await d.run(p, shot, user); }
      catch (e) { await shot('FAILED').catch(() => {}); log.push({ view, job, error: e.message.split('\n')[0] }); }
      if (p.errors.length && !d.fail) log.push({ view, job, consoleErrors: p.errors });
      await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close();
    }
  }
  fs.writeFileSync(path.join(out, 'steps.json'), JSON.stringify(log, null, 1));
  const bad = log.filter(l => l.error || l.consoleErrors);
  console.log(`captured ${log.filter(l => l.file).length} shots to ${out}; problems: ${bad.length}`); bad.forEach(x => console.log(JSON.stringify(x)));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
