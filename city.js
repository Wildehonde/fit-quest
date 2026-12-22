/* Fit Quest v5.9: your city. Drawn from what is already saved, nothing extra is stored. Loaded before app.js.
   Every day you log is a floor (taller if you trained), ticked habits light its windows, a new best puts a gold line on it.
   Four weeks make a building. Nothing you've built ever comes down. */

const CITY_WEEKS = 4, CITY_DAYS = CITY_WEEKS * 7, TRAIN_TALL = 1.5;
const CITY_WALLS = [['#8a2a20', '#5f1716'], ['#e25a26', '#ad3c14'], ['#6b2130', '#46121f'], ['#f08a48', '#c5622a'], ['#b13c20', '#7f2612']];
const LANDMARKS = [[6000, 'a bull elephant'], [40000, 'a humpback whale'], [140000, 'a blue whale'], [204000, 'the Statue of Liberty'], [420000, 'the Space Station'], [575000, 'a full A380']];
const daysBetween = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 864e5);
const plural = (n, w) => `${n.toLocaleString('en-GB')} ${w}${n === 1 ? '' : 's'}`;

/* ---------- worked out from check-ins, numbers and workouts ---------- */
function bestDays() { // day → names of what hit a new best that day
  const out = {}, add = (d, n) => { (out[d] = out[d] || []).includes(n) || out[d].push(n); };
  for (const m of D.metrics) { let b = +m.baseline; for (const e of D.entries) if (e.metric_id === m.id && better(m, +e.value, b)) { b = +e.value; add(e.day, m.name); } }
  const top = {};
  for (const w of [...(D.workouts || [])].sort((a, b) => a.started_at < b.started_at ? -1 : 1)) for (const e of w.exercises) {
    if (!e.sets.length) continue;
    const k = e.name.trim().toLowerCase(), t = setTotal(e.sets, e.step);
    if (top[k] != null && t > top[k]) add(w.day, e.name);
    top[k] = Math.max(top[k] ?? 0, t);
  }
  return out;
}
const kgLifted = ws => ws.reduce((a, w) => a + w.exercises.reduce((b, e) => b + (e.step ? setTotal(e.sets, e.step) : 0), 0), 0);
function cityData() {
  const from = weekStart(started()), T = today(), bests = bestDays(), n = Math.floor(daysBetween(from, T) / CITY_DAYS) + 1;
  const buildings = [...Array(n)].map((_, i) => {
    const start = addDays(from, i * CITY_DAYS), end = addDays(start, CITY_DAYS - 1), floors = [];
    for (let d = start; d <= end && d <= T; d = addDays(d, 1)) {
      const r = D.checkins[d], ids = (r && r.habit_ids) || [];
      if (!answered(r) && !ids.length) continue; // a day with nothing logged adds nothing
      const hs = activeHabits(d), ticked = hs.filter(h => ids.includes(h.id)).length;
      floors.push({ d, trained: r.status === 'trained', ticked, lit: hs.length ? ticked / hs.length : 0, best: bests[d] });
    }
    return { i, start, end, floors, done: end < T, kg: kgLifted((D.workouts || []).filter(w => w.day >= start && w.day <= end)) };
  });
  return { buildings, floors: buildings.reduce((a, b) => a + b.floors.length, 0), kg: kgLifted(D.workouts || []) };
}

/* ---------- the drawing ---------- */
function cityScene(c) {
  const wide = innerWidth >= PHONE, BASE = wide ? 620 : 360, H = wide ? 330 : 262, ground = H - 30, B = c.buildings, N = B.length;
  const gap = N > 6 ? 4 : 12, bw = clamp((BASE - 28 - gap * (N - 1)) / N, 22, wide ? 92 : 74), used = bw * N + gap * (N - 1);
  const VW = Math.max(BASE, used + 28), x0 = Math.max(14, Math.min((VW - used) / 2, wide ? 90 : 48)); // few buildings stand to the left, with room to grow into
  const tall = b => b.floors.reduce((a, f) => a + (f.trained ? TRAIN_TALL : 1), 0);
  const unit = Math.min(wide ? 10 : 8.5, (ground - 52) / Math.max(24, ...B.map(tall))), cols = Math.max(2, Math.round(bw / 11)), r1 = v => +v.toFixed(1);
  const newest = V.cityNew && Date.now() < V.cityNew.until ? V.cityNew.day : null;
  const houses = B.map((b, i) => {
    const x = x0 + i * (bw + gap), [wall, dark] = CITY_WALLS[i % CITY_WALLS.length], cx = x + bw / 2, cw = (bw - 6) / cols;
    let y = ground, s = '';
    b.floors.forEach((f, k) => {
      const h = unit * (f.trained ? TRAIN_TALL : 1), lit = Math.round(f.lit * cols); y -= h;
      const win = [...Array(cols)].map((_, q) => `<rect class="${(q * 3 + k * 2) % cols < lit || lit === cols ? 'lit' : 'off'}" x="${r1(x + 3 + q * cw + cw * .17)}" y="${r1(y + h * .24)}" width="${r1(cw * .66)}" height="${r1(h * .54)}" rx=".8"/>`).join('');
      s += `<g class="fl${f.d === newest ? ' land' : ''}"><rect x="${r1(x)}" y="${r1(y)}" width="${r1(bw)}" height="${r1(h + .4)}" fill="${wall}"/><rect x="${r1(x + bw * .74)}" y="${r1(y)}" width="${r1(bw * .26)}" height="${r1(h + .4)}" fill="${dark}"/>${win}${f.best ? `<rect class="gold" x="${r1(x - 2)}" y="${r1(y - 1)}" width="${r1(bw + 4)}" height="2.6" rx="1"/>` : ''}</g>`;
    });
    y = r1(y);
    if (b.done && !b.floors.length) s = `<g class="park"><path d="M${cx} ${ground}v-9"/><circle cx="${cx}" cy="${ground - 14}" r="7"/>${bw > 40 ? `<path d="M${cx + 16} ${ground}v-6"/><circle cx="${cx + 16}" cy="${ground - 10}" r="5"/>` : ''}</g>`; // four quiet weeks are a park, not a gap
    else if (b.done) s += [`<path d="M${cx} ${y}v${-Math.min(22, bw * .5)}" stroke="${wall}" stroke-width="2"/><rect x="${r1(x + bw * .25)}" y="${y - 5}" width="${r1(bw * .5)}" height="5.4" fill="${wall}"/>`,
      `<path d="M${r1(x)} ${y + .4}H${r1(x + bw)}V${r1(y - Math.min(15, bw * .4))}Z" fill="${wall}"/>`,
      `<rect x="${r1(x + bw * .15)}" y="${y - 6}" width="${r1(bw * .7)}" height="6.4" fill="${wall}"/><rect x="${r1(x + bw * .32)}" y="${y - 11}" width="${r1(bw * .36)}" height="5.4" fill="${wall}"/>`][i % 3];
    else { const k = Math.min(1, bw / 60), l = r1(x + bw * .22), t = r1(y - 30 * k), top = r1(t - 9 * k), a = r1(x - 5 * k), e = r1(x + bw + 9 * k); s += `<path class="crane" stroke-width="${r1(1.6 * k + .5)}" d="M${l} ${y}V${top}M${a} ${t}H${e}M${l} ${top}L${a} ${t}M${l} ${top}L${e} ${t}M${r1(e - 7 * k)} ${t}v${r1(10 * k)}"/>`; }
    const name = `Building ${i + 1}, from ${niceDate(b.start)}: ${plural(b.floors.length, 'floor')}`;
    const label = N < 7 || i % 3 === (N - 1) % 3 ? `<text x="${r1(cx)}" y="${ground + 19}">${dateOf(b.start).toLocaleDateString('en-GB', N < 7 ? { day: 'numeric', month: 'short' } : { month: 'short' })}</text>` : '';
    return `<g class="bld" role="button" tabindex="0" aria-label="${name}" onclick="openBuilding(${i})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openBuilding(${i})}"><rect class="hit" x="${r1(x - gap / 2)}" y="0" width="${r1(bw + gap)}" height="${H}"/>${s}${label}</g>`;
  }).join('');
  const far = [...Array(Math.ceil(VW / 22))].map((_, k) => { const h = 22 + (k * 37 % 11) * 6; return `M${k * 22} ${ground}v${-h}h22.5v${h}z`; }).join('');
  return `<div class="cityscroll" tabindex="-1"><svg class="city" viewBox="0 0 ${r1(VW)} ${H}" style="width:${r1(VW / BASE * 100)}%" role="group" aria-label="Your city">
    <defs><linearGradient id="citysky" x2="0" y2="1"><stop class="k1"/><stop class="k2" offset="1"/></linearGradient><linearGradient id="citysun" x2="0" y2="1"><stop class="u1"/><stop class="u2" offset="1"/></linearGradient></defs>
    <rect width="${r1(VW)}" height="${H}" fill="url(#citysky)"/><circle cx="${r1(VW - BASE * .2)}" cy="${ground - H * .36}" r="${wide ? 46 : 36}" fill="url(#citysun)"/><path class="far" d="${far}"/>${houses}<rect class="road" y="${ground}" width="${r1(VW)}" height="2"/></svg></div>`;
}
function cityBlock() {
  const c = cityData(), T = today(), cur = c.buildings[c.buildings.length - 1], in_ = cur.floors.some(f => f.d === T);
  const mark = LANDMARKS.filter(([k]) => k <= c.kg).pop(), left = daysBetween(T, cur.end);
  const now = in_ ? "Today's floor is in." : c.floors ? 'Log today to add a floor.' : 'Log today to lay the first floor.';
  const rest = left ? `${plural(left, 'day')} left on building ${cur.i + 1}.` : `Last day on building ${cur.i + 1}.`;
  return `<section class="panel citycard" id="city"><div class="cityhd"><h3>Your city</h3><p class="citynum"><b>${c.floors.toLocaleString('en-GB')}</b> floor${c.floors === 1 ? '' : 's'} built</p>
      ${c.kg ? `<p class="citykg"><b>${wkBig(c.kg)} kg</b> lifted${mark ? `, heavier than ${mark[1]}` : ''}</p>` : ''}<p class="muted">${now} ${rest}</p></div>
    ${cityScene(c)}
    <details class="how"><summary>How your city grows</summary><p class="muted">Every day you log adds a floor, and training days are taller. Each habit you tick lights up more windows. A new best puts a gold line on the building. A new building starts every four weeks, and nothing you've built ever comes down.</p></details></section>`;
}
// Called around a save: the day that just became a floor drops into place, and a finished building gets its moment once.
const cityFloorOn = d => { const r = D.checkins[d]; return answered(r) || !!(r && r.habit_ids.length); };
function cityLand(day) { V.cityNew = { day, until: Date.now() + 900 }; }
function checkCity() {
  const c = cityData(), done = c.buildings.filter(b => b.done && b.floors.length), k = 'fq-city:' + user.id, was = localStorage.getItem(k);
  localStorage.setItem(k, done.length);
  const b = done[done.length - 1];
  if (was != null && done.length > +was) winBurst(`Building ${b.i + 1} finished`, `${plural(b.floors.length, 'floor')} high. The next one starts now.`);
}
function cityToNow() { const s = $('.cityscroll'); if (s) s.scrollLeft = s.scrollWidth; } // a long history opens at the newest building

window.openBuilding = i => {
  const b = cityData().buildings[i], n = b.floors.filter(f => f.trained).length, ticks = b.floors.reduce((a, f) => a + f.ticked, 0), bests = b.floors.filter(f => f.best);
  const cell = (v, l) => `<div><b>${v}</b><small>${l}</small></div>`;
  openModal(`<h2>Building ${i + 1}</h2><p class="muted">${niceDate(b.start)} to ${niceDate(b.end)}${b.done ? '' : ' · still going up'}</p>
    <div class="pc-stats bstats">${cell(b.floors.length, `floor${b.floors.length === 1 ? '' : 's'}`)}${cell(n, `training day${n === 1 ? '' : 's'}`)}${cell(ticks, `habit${ticks === 1 ? '' : 's'} ticked`)}${b.kg ? cell(wkBig(b.kg), 'kg lifted') : ''}</div>
    ${bests.length ? `<h3 class="sub">New bests</h3>${bests.map(f => `<div class="srow"><span>${f.best.map(esc).join(', ')}</span><small class="muted">${niceDate(f.d)}</small></div>`).join('')}` : ''}
    ${b.floors.length ? '' : `<p>${b.done ? 'A quiet four weeks, so this plot is a park.' : 'Nothing logged here yet. Log today to lay the first floor.'}</p>`}
    <button type="button" class="wide" onclick="closeModal()">Done</button>`);
};
