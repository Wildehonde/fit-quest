// Browser helpers for the gauntlet harness: real page, local Supabase stand-in, fixed clock and time zone.
const { jwt } = require('../../tests/lib');
const { CLOCK, TZ } = require('./seed');
const REF = 'lqvsdfhahrjrzudhezmx';
const BASE = process.env.FQ_URL || 'http://localhost:8787/?nosw';
const VIEW = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

async function open(browser, { user, view = 'desktop', fail = false, slow = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: VIEW[view], deviceScaleFactor: view === 'phone' ? 2 : 1, timezoneId: TZ, hasTouch: view === 'phone', isMobile: view === 'phone' });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') p.errors.push(m.text()); });
  await p.clock.setFixedTime(new Date(CLOCK));
  await p.route(`https://${REF}.supabase.co/**`, async route => {
    const r = route.request(), u = new URL(r.url());
    if (u.pathname.startsWith('/rest/v1')) {
      if (fail) return route.abort('failed');
      if (slow) await new Promise(res => setTimeout(res, slow));
      const h = { ...r.headers() }; delete h.apikey; delete h.host;
      const res = await route.fetch({ url: 'http://localhost:3001' + u.pathname.slice(8) + u.search, headers: h });
      return route.fulfill({ response: res });
    }
    if (u.pathname === '/auth/v1/user') return route.fulfill({ json: { id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated' } });
    if (u.pathname === '/auth/v1/otp') return route.fulfill({ json: {} });
    return route.fulfill({ status: 204, body: '' });
  });
  if (user) {
    const now = Math.floor(Date.now() / 1000), tok = jwt({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp: now + 86400 * 400 });
    const sess = { access_token: tok, refresh_token: 'r', token_type: 'bearer', expires_in: 86400 * 400, expires_at: now + 86400 * 400, user: { id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated' } };
    await p.addInitScript(([k, v]) => { localStorage.setItem(k, v); }, [`sb-${REF}-auth-token`, JSON.stringify(sess)]);
  }
  return p;
}
module.exports = { open, BASE, VIEW };
