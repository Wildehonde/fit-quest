// Build blind judge folders. The key goes to a separate folder the judge never sees.
// single: node sheets.js single <captureDir> <judgeDir> <keyFile>
// ab:     node sheets.js ab <prevDir> <newDir> <judgeDir> <keyFile> [shotRegex]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [, , mode, ...a] = process.argv;
const JOB = {
  'j1-onboard': 'Sign in for the first time', 'j1b-setup': 'Set up the app as a new user', 'j2-checkin': "Record today's training and habits",
  'j3-swap': "Change today's session type", 'j4-log': 'Log a new body weight and see progress', 'j5-plan': 'Plan this week',
  'j6-recap': "Read the coach's weekly recap and accept the suggested plan", 'j7-overview': 'See how the week and overall progress are going',
  'j8-grid': 'Fix a habit tick on an earlier day', 'j9-settings': 'Change settings (habits, weekly goal)', 's-empty': 'First day with nothing tracked yet',
  's-long': 'A person with long names and many habits', 's-error': 'The data failed to load', 's-loading': 'The page is loading',
};
const SINGLE = ['desktop/j7-overview-1-page', 'desktop/j1-onboard-1-signin', 'desktop/j1b-setup-1-setup', 'desktop/j6-recap-1-recap', 'desktop/j9-settings-1-settings', 'desktop/s-empty-1-empty',
  'phone/j2-checkin-1-today', 'phone/j2-checkin-2-ticked', 'phone/j2-checkin-3-saved', 'phone/j4-log-1-log-open', 'phone/j6-recap-1-recap', 'phone/j8-grid-1-grid', 'phone/s-long-1-long', 'phone/s-error-1-error-3s'];
const jobOf = f => JOB[path.basename(f).replace(/-\d+-.*$/, '')] || '';
const shuffle = (arr, s = 11) => arr.map(x => [x, (s = (s * 16807) % 2147483647)]).sort((p, q) => p[1] - q[1]).map(p => p[0]);

(async () => {
  if (mode === 'single') {
    const [cap, jd, keyFile] = a; fs.mkdirSync(jd, { recursive: true });
    const key = {}, sheets = [];
    shuffle(SINGLE).forEach((f, i) => {
      const src = path.join(cap, f + '.png'); if (!fs.existsSync(src)) return;
      const name = `s${String(i + 1).padStart(2, '0')}.png`; fs.copyFileSync(src, path.join(jd, name));
      key[name] = f; sheets.push({ sheet: name, job: jobOf(f), device: f.split('/')[0] });
    });
    fs.writeFileSync(path.join(jd, 'sheets.json'), JSON.stringify(sheets, null, 1)); fs.writeFileSync(keyFile, JSON.stringify(key, null, 1));
    return console.log(`${sheets.length} single sheets in ${jd}`);
  }
  const [prev, next, jd, keyFile, re] = a; fs.mkdirSync(jd, { recursive: true });
  const filt = re ? new RegExp(re) : null, key = {}, sheets = [];
  const files = ['desktop', 'phone'].flatMap(v => fs.existsSync(path.join(next, v)) ? fs.readdirSync(path.join(next, v)).map(f => `${v}/${f}`) : [])
    .filter(f => f.endsWith('.png') && !/FAILED/.test(f) && fs.existsSync(path.join(prev, f)) && (!filt || filt.test(f)));
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1800, height: 1000 } });
  let i = 0;
  for (const f of files) {
    const flip = ((i * 7 + 3) % 5) % 2 === 0, A = flip ? next : prev, B = flip ? prev : next;
    const isPhone = f.startsWith('phone'), w = isPhone ? 420 : 860, name = `ab${String(++i).padStart(2, '0')}.png`;
    const img = d => 'data:image/png;base64,' + fs.readFileSync(path.join(d, f)).toString('base64');
    await p.setContent(`<body style="margin:0;background:#fff;font:700 28px sans-serif;display:flex;gap:30px;padding:16px;align-items:flex-start">
      <div><div>A</div><img src="${img(A)}" style="width:${w}px;border:1px solid #999"></div><div><div>B</div><img src="${img(B)}" style="width:${w}px;border:1px solid #999"></div></body>`);
    await p.waitForTimeout(100);
    await p.screenshot({ path: path.join(jd, name), fullPage: true });
    key[name] = { file: f, A: flip ? 'new' : 'prev', B: flip ? 'prev' : 'new' };
    sheets.push({ sheet: name, job: jobOf(f), device: f.split('/')[0], step: path.basename(f, '.png').replace(/^.*-\d+-/, '') });
  }
  await b.close();
  fs.writeFileSync(path.join(jd, 'sheets.json'), JSON.stringify(sheets, null, 1)); fs.writeFileSync(keyFile, JSON.stringify(key, null, 1));
  console.log(`${sheets.length} A/B sheets in ${jd}`);
})().catch(e => { console.error(e); process.exit(1); });
