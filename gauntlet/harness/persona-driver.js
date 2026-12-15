// Persona driver: holds one real browser page and takes plain commands, so a persona agent can use the app
// like a person (look, click, type, scroll) without reading any code. Every command is logged with a timestamp.
// Server: node persona-driver.js serve <port> <state> <desktop|phone> <logFile> <shotDir>
// Client: node persona-driver.js <port> look | click <n> | type <n> <text> | key <Key> | scroll <down|up> | note <text>
const http = require('http'), fs = require('fs'), path = require('path');
const [, , a1, ...rest] = process.argv;

if (a1 === 'serve') {
  const { chromium } = require('playwright');
  const seed = require('./seed'); const { open, BASE } = require('./lib');
  const [port, state, view, logFile, shotDir] = rest;
  fs.mkdirSync(shotDir, { recursive: true });
  (async () => {
    const b = await chromium.launch(); const p = await open(b, { user: state === 'signedout' ? null : seed[state](), view });
    await p.goto(BASE); await p.waitForTimeout(1200);
    let n = 0; const t0 = Date.now();
    const log = o => fs.appendFileSync(logFile, JSON.stringify({ t: ((Date.now() - t0) / 1000).toFixed(1), ...o }) + '\n');
    async function look() {
      const els = await p.evaluate(() => {
        const sel = 'button, a[href], input, select, textarea, summary, [role=button], [role=checkbox], label.chip';
        const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && s.visibility !== 'hidden' && s.display !== 'none'; };
        document.querySelectorAll('[data-pd]').forEach(e => e.removeAttribute('data-pd'));
        const out = []; let i = 0;
        for (const e of document.querySelectorAll(sel)) {
          if (!vis(e) || (e.tagName === 'INPUT' && e.type === 'file')) continue;
          const name = (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || (e.labels && e.labels[0] && e.labels[0].innerText) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
          const kind = e.tagName === 'INPUT' ? (e.type === 'checkbox' ? 'checkbox' + (e.checked ? ' (checked)' : '') + (e.disabled ? ' (disabled)' : '') : 'text field') : e.tagName === 'SELECT' ? 'dropdown: ' + e.value : e.tagName === 'A' ? 'link' : 'button';
          e.setAttribute('data-pd', ++i); out.push(`[${i}] ${kind}: ${name || '(no label)'}${e.getAttribute('aria-pressed') === 'true' ? ' (on)' : ''}`);
        }
        return { els: out, text: document.body.innerText.replace(/\n{2,}/g, '\n').slice(0, 2500), scroll: `${Math.round(scrollY)}/${Math.max(0, document.documentElement.scrollHeight - innerHeight)}` };
      });
      const shot = path.join(shotDir, `step-${String(++n).padStart(2, '0')}.png`); await p.screenshot({ path: shot });
      return `SCREENSHOT: ${shot}\nSCROLL: ${els.scroll} px\nVISIBLE CONTROLS:\n${els.els.join('\n')}\n\nPAGE TEXT (whole page, trimmed):\n${els.text}`;
    }
    http.createServer(async (req, res) => {
      let body = ''; req.on('data', c => body += c); await new Promise(r => req.on('end', r));
      const [cmd, ...args] = JSON.parse(body || '[]'); let reply = 'ok';
      try {
        if (cmd === 'look') reply = await look();
        else if (cmd === 'click') { await p.locator(`[data-pd="${args[0]}"]`).click({ timeout: 3000 }); await p.waitForTimeout(500); reply = await look(); }
        else if (cmd === 'type') { await p.locator(`[data-pd="${args[0]}"]`).fill(args.slice(1).join(' '), { timeout: 3000 }); reply = await look(); }
        else if (cmd === 'select') { await p.locator(`[data-pd="${args[0]}"]`).selectOption({ label: args.slice(1).join(' ') }); reply = await look(); }
        else if (cmd === 'key') { await p.keyboard.press(args[0]); await p.waitForTimeout(500); reply = await look(); }
        else if (cmd === 'scroll') { await p.mouse.wheel(0, args[0] === 'up' ? -600 : 600); await p.waitForTimeout(300); reply = await look(); }
        else if (cmd === 'note') reply = 'noted';
        else if (cmd === 'quit') { res.end('bye'); log({ cmd }); await b.close(); process.exit(0); }
        else reply = 'unknown command';
      } catch (e) { reply = 'ERROR: ' + e.message.split('\n')[0] + '\n' + await look().catch(() => ''); }
      log({ cmd, args, err: reply.startsWith('ERROR') || undefined, errors: p.errors.splice(0).join(' | ') || undefined });
      res.end(reply);
    }).listen(+port, () => console.log('ready on', port));
  })();
} else {
  const req = http.request({ host: 'localhost', port: +a1, method: 'POST' }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => console.log(d)); });
  req.end(JSON.stringify(rest));
}
