// Gates: syntax, e2e tests, axe (WCAG 2.1 AA), console errors, page weight.
// Usage: node gauntlet/harness/gates.js [out.json]   (needs tests/db.sh running and the page served at FQ_URL)
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs'), path = require('path');
const seed = require('./seed');
const { open, BASE } = require('./lib');
const AXE = fs.readFileSync(process.env.AXE || '/tmp/gtools/node_modules/axe-core/axe.min.js', 'utf8');
const root = path.resolve(__dirname, '../..');
const R = { syntax: [], e2e: {}, axe: {}, consoleErrors: [], bytes: 0 };

for (const f of ['app.js', 'friends.js', 'import-v4.js', 'sw.js']) { try { execSync(`node --check ${f}`, { cwd: root, stdio: 'pipe' }); } catch (e) { R.syntax.push(f + ': ' + e.stderr.toString().split('\n')[0]); } }
for (const t of ['e2e-new-user.js', 'e2e-import-v4.js', 'e2e-friends.js']) {
  try { const o = execSync(`node tests/${t}`, { cwd: root, stdio: 'pipe', env: { ...process.env } }).toString(); R.e2e[t] = /errors \[\]|e2e ok/.test(o) ? 'pass' : 'fail: ' + o.slice(-300); }
  catch (e) { R.e2e[t] = 'fail: ' + (e.stderr || e.stdout || '').toString().slice(0, 300); }
}
R.bytes = ['app.js', 'friends.js', 'import-v4.js', 'styles.css', 'index.html', 'fonts.css', 'vendor/supabase.js', ...fs.readdirSync(path.join(root, 'fonts')).map(f => 'fonts/' + f)].reduce((a, f) => a + fs.statSync(path.join(root, f)).size, 0);

const STATES = [
  ['signin', null, 'desktop', async p => { await p.goto(BASE); await p.waitForSelector('input[type=email]'); }],
  ['setup', 'fresh', 'desktop', async p => { await p.goto(BASE); await p.waitForSelector('form'); }],
  ['today-desktop', 'returning', 'desktop', async p => { await p.goto(BASE); await p.waitForLoadState('networkidle'); }],
  ['today-phone', 'returning', 'phone', async p => { await p.goto(BASE); await p.waitForLoadState('networkidle'); }],
  ['settings', 'returning', 'desktop', async p => { await p.goto(BASE); await p.waitForLoadState('networkidle'); await p.getByRole('button', { name: /settings/i }).first().click(); await p.waitForTimeout(300); }],
  ['empty', 'empty', 'desktop', async p => { await p.goto(BASE); await p.waitForLoadState('networkidle'); }],
  ['long-phone', 'long', 'phone', async p => { await p.goto(BASE); await p.waitForLoadState('networkidle'); }],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, who, view, go] of STATES) {
    const p = await open(b, { user: who ? seed[who]() : null, view });
    const t0 = Date.now(); await go(p); await p.waitForTimeout(300);
    if (name.startsWith('today')) R['readyMs_' + view] = Date.now() - t0;
    await p.addScriptTag({ content: AXE });
    const res = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map(x => x.target.join(' ')) })));
    R.axe[name] = res;
    if (p.errors.length) R.consoleErrors.push({ name, errors: p.errors });
    await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close();
  }
  await b.close();
  R.axeTotal = Object.values(R.axe).flat().reduce((a, v) => a + v.n, 0);
  R.axeRules = [...new Set(Object.values(R.axe).flat().map(v => v.id))].sort();
  const out = process.argv[2]; if (out) fs.writeFileSync(out, JSON.stringify(R, null, 1));
  console.log(JSON.stringify({ syntax: R.syntax, e2e: R.e2e, axeTotal: R.axeTotal, axeRules: R.axeRules, consoleErrors: R.consoleErrors.length, bytes: R.bytes, readyMs: [R.readyMs_desktop, R.readyMs_phone] }));
})().catch(e => { console.error(e); process.exit(1); });
