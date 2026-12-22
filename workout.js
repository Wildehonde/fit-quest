/* Fit Quest v5.7: log a workout set by set. Loaded before app.js and uses its helpers at call time.
   The workout in progress lives on this device (localStorage), so a lost signal or a closed app never loses a set.
   Finishing writes one row to `workouts` and ticks the day's Gym session. */

let W = null; // { id, day, t0, last, open, cur, rid, name, ex: [{ name, step, u, m, last: [[reps, kg]], best, tip, done, sets: [{ r, k, ok }] }] }
// step is the next jump in kg (0 = body weight). u is 'sec' for held exercises such as planks, and m lists the muscles worked.

const wkIcon = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const WK_ICON = {
  bell: wkIcon('<path d="M8.5 12h7M6.5 7v10M17.5 7v10M3.6 9.3v5.4M20.4 9.3v5.4"/>'),
  cable: wkIcon('<circle cx="12" cy="4.8" r="2.3"/><path d="M12 7.1v5.4M12 12.5 6.5 18.5h11z"/><path d="M5 18.5h14" stroke-width="3"/>'),
  body: wkIcon('<path d="M3 4.5h18M7.5 4.5v5l3 3.5h3l3-3.5v-5M10.5 13v7.5M13.5 13v7.5"/><circle cx="12" cy="8.2" r="1.9"/>'),
  plate: wkIcon('<circle cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.2"/>'),
  tick: wkIcon('<path d="M5.5 12.5l4.2 4.2 8.8-9.2" stroke-width="3"/>'),
  back: wkIcon('<path d="M15 5l-7 7 7 7" stroke-width="2.2"/>'),
  next: wkIcon('<path d="M9 6l6 6-6 6"/>'),
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  kettle: wkIcon('<path d="M8.6 9.2C7 4.5 9 3 12 3s5 1.5 3.4 6.2"/><path d="M8.6 9.2a6.6 6.6 0 1 0 6.8 0z"/>'),
  up: wkIcon('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  bin: wkIcon('<path d="M6 6l12 12M18 6L6 18"/>'),
};
/* ---------- history: worked out from saved workouts ---------- */
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const setTotal = (sets, step) => sets.reduce((a, [r, k]) => a + r * (step ? k : 1), 0); // kg moved, or reps for body weight
const canLogSets = () => !!(D && D.workouts); // false until the v5.7 SQL has added the table
function pastSets(name) { // newest first
  return D.workouts.flatMap(w => w.exercises.filter(e => sameName(e.name, name) && e.sets.length));
}
// it: { name, step, sets, reps, kg, m, u }, from a routine or the picker. What was lifted last time wins over its numbers; fixed keeps its number of sets.
function newExercise(it, fixed) {
  const past = pastSets(it.name), last = past[0], step = last ? last.step : it.step, n = it.sets || 3;
  const had = last ? last.sets : [], count = last && !fixed ? had.length : n;
  const from = Array.from({ length: count }, (_, i) => had[i] || had[had.length - 1] || [it.reps, step ? it.kg : 0]);
  return {
    name: it.name, step, u: it.u || (last && last.u) || '', m: it.m || (last && last.m) || [], done: false, last: had.slice(0, count), tip: last && last.next || null,
    best: past.length ? Math.max(...past.map(e => setTotal(e.sets, e.step))) : null,
    sets: from.map(([a, b]) => ({ r: a, k: b, ok: false })),
  };
}

/* ---------- the workout in progress ---------- */
const wkKey = () => 'fq-workout:' + user.id;
function keepWork() { try { W ? localStorage.setItem(wkKey(), JSON.stringify(W)) : localStorage.removeItem(wkKey()); } catch (e) { console.error(e); } }
function loadWork() {
  if (W) return;
  try { W = JSON.parse(localStorage.getItem(wkKey())); } catch (_) { W = null; }
  if (W && Date.now() - W.last > 3 * 3600e3) W.open = false; // an old one waits on Today instead of taking over the screen
}
const okSets = e => e.sets.filter(s => s.ok).map(s => [s.r, s.k]);
const exTotal = e => setTotal(okSets(e), e.step);
const isBest = e => e.best != null && exTotal(e) > e.best;
const repWord = e => e.u || 'reps';
const exUnit = e => e.step ? 'kg' : repWord(e);
const wkNum = v => String(+(+v).toFixed(2));
const wkBig = v => Math.round(v).toLocaleString('en-GB');
const doneSets = () => W.ex.reduce((a, e) => a + okSets(e).length, 0);
// Half an hour without a tick means the workout ended at the last one, not now.
const wkEnd = () => Date.now() - W.last > 30 * 60e3 ? W.last : Date.now();
const wkMins = (a, b) => Math.max(1, Math.round((b - a) / 60e3));
const wkClock = () => fmtTime(Math.max(0, Math.floor((Date.now() - W.t0) / 1000)));
function hitAll(e) { const d = okSets(e); return e.last.length > 0 && d.length >= e.last.length && e.last.every(([r, k], i) => d[i][0] >= r && d[i][1] >= k); }
const topKg = e => Math.max(...okSets(e).map(s => s[1]));
function describe(sets, step, u) { // [[12,20],[12,20],[10,20]] → "2×12, 1×10 · 20 kg"
  const g = [];
  for (const [r, k] of sets) { const p = g[g.length - 1]; if (p && p[1] === r && p[2] === k) p[0]++; else g.push([1, r, k]); }
  const oneKg = sets.every(s => s[1] === sets[0][1]);
  return g.map(([n, r, k]) => `${n}×${r}${step && !oneKg ? ` at ${wkNum(k)}` : ''}`).join(', ') + (step ? oneKg ? ` · ${wkNum(sets[0][1])} kg` : ' kg' : ` ${u || 'reps'}`);
}

/* ---------- Today's card ---------- */
function workoutButton(session, planned) { // what the session card offers: resume, start, or nothing
  if (!canLogSets()) return '';
  if (W) {
    const old = W.day !== today();
    return `<button type="button" class="start" data-k="workout" onclick="wk.open()">${WK_ICON.play}${old ? `Finish ${niceDate(W.day)}'s workout` : 'Resume workout'}</button>`;
  }
  const t = draft();
  if (t.status || !(session === 'Gym' || (!session && planned !== 'Rest'))) return '';
  const r = nextRoutine();
  return `<button type="button" class="start" data-k="workout" onclick="wk.start(${r ? `'${r.id}'` : ''})">${WK_ICON.play}Start ${r ? esc(r.name) : 'workout'}</button>`;
}
function workoutSummary(day) { // "15 sets in 32 minutes" once a workout is saved for that day
  const ws = ((D && D.workouts) || []).filter(w => w.day === day); if (!ws.length) return '';
  const n = ws.reduce((a, w) => a + w.exercises.reduce((b, e) => b + e.sets.length, 0), 0), m = ws.reduce((a, w) => a + wkMins(new Date(w.started_at), new Date(w.ended_at)), 0);
  return `${n} set${n === 1 ? '' : 's'} in ${m} minute${m === 1 ? '' : 's'}`;
}

/* ---------- the screen ---------- */
let ringWas = 0, justTicked = -1;
const RING = 2 * Math.PI * 17;
const wkRing = f => `<svg class="rg" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle class="p" data-to="${RING * (1 - f)}" cx="20" cy="20" r="17" transform="rotate(-90 20 20)" stroke-dasharray="${RING}" stroke-dashoffset="${RING * (1 - ringWas)}"/></svg>`;
const wkGlyph = e => !e.step ? WK_ICON.body : /cable|pulldown|triceps ext/i.test(e.name) ? WK_ICON.cable : /leg|squat|plate/i.test(e.name) ? WK_ICON.plate : WK_ICON.bell;
const setInput = (i, f, v, c = '') => `<input id="w${f}${i}" class="${c}" inputmode="${f === 'r' ? 'numeric' : 'decimal'}" autocomplete="off" aria-label="${f === 'r' ? W.ex[W.cur].u ? 'Seconds' : 'Reps' : 'Weight in kg'}, set ${i + 1}" value="${wkNum(v)}" onfocus="this.select()" onchange="wk.type(${i},'${f}',this.value)">`;
const sizeOf = t => t.length > 3 ? 'lg' : t.length > 2 ? 'md' : ''; // longer numbers get smaller type
const lastSet = (e, i) => i < e.last.length ? e.last[i][0] + (e.step ? ` × ${wkNum(e.last[i][1])}` : ` ${repWord(e)}`) : '';
const setField = (i, f, v, label) => `<div class="fld"><button type="button" onclick="wk.step(${i},'${f}',-1)" aria-label="Less ${label}">−</button>${setInput(i, f, v, sizeOf(wkNum(v)))}<button type="button" onclick="wk.step(${i},'${f}',1)" aria-label="More ${label}">+</button><small>${label}</small></div>`;

function exerciseCard() {
  const e = W.ex[W.cur]; if (!e) return '';
  const n = okSets(e).length, cur = e.sets.findIndex(s => !s.ok), best = isBest(e);
  const row = (s, i) => i === cur
    ? `<div class="now"><div class="nh"><b>Set ${i + 1}</b><span>${lastSet(e, i) ? `Last time ${lastSet(e, i)}` : 'New set'}</span></div>
      <div class="two${e.step ? '' : ' one'}">${setField(i, 'r', s.r, repWord(e))}${e.step ? setField(i, 'k', s.k, 'kg') : ''}</div>
      ${!n && e.tip && s.k < e.tip ? `<button type="button" class="tip" onclick="wk.tip()">You hit every rep last time. <b>Try ${wkNum(e.tip)} kg</b></button>` : ''}
      <button type="button" class="did" onclick="wk.tick(${i})">Set done</button></div>`
    : `<div class="sr${s.ok ? ' ok' : ''}${i === justTicked ? ' just' : ''}${e.step ? '' : ' body'}"><span class="no">${i + 1}</span><span class="last">${lastSet(e, i) ? `Last ${lastSet(e, i)}` : ''}</span>${setInput(i, 'r', s.r)}${e.step ? `<span class="by">×</span>${setInput(i, 'k', s.k)}` : `<span class="by">${repWord(e)}</span>`}<button type="button" class="ck" onclick="wk.tick(${i})" aria-pressed="${s.ok}" aria-label="Set ${i + 1} done"><i>${WK_ICON.tick}</i></button></div>`;
  return `<section class="ex${best ? ' best' : ''}"><div class="exh"><div class="n"><span class="gl2">${wkGlyph(e)}</span><div class="nt"><h2>${esc(e.name)}</h2>
      <p><b>${cur < 0 ? `All ${n} sets done` : `Set ${cur + 1} of ${e.sets.length}`}</b>${e.last.length ? ` · last ${describe(e.last, e.step, e.u)}` : ' · first time'}</p></div>${n ? '' : `<button type="button" class="rm" onclick="wk.drop()" aria-label="Remove ${esc(e.name)} from this workout">${WK_ICON.bin}</button>`}</div>
      ${best ? `<div class="bl"><span class="pr">New best</span>${wkBig(exTotal(e))} ${exUnit(e)} total, up ${wkBig(exTotal(e) - e.best)}</div>` : ''}
      <div class="dots" aria-hidden="true">${e.sets.map((s, i) => `<i class="${s.ok ? 'y' : i === cur ? 'cu' : ''}${i === justTicked ? ' just' : ''}"></i>`).join('')}</div></div>
    <div class="sets">${e.sets.map(row).join('')}</div>
    <div class="ab"><button type="button" onclick="wk.addSet()">+ Add set</button><button type="button" onclick="wk.removeSet()"${e.sets.length < 2 ? ' disabled' : ''}>Remove last</button><button type="button" class="f${cur < 0 ? ' all' : ''}" onclick="wk.finishExercise()">${n ? 'Finish' : 'Skip'}</button></div></section>`;
}
function nextTime(e) {
  const hit = hitAll(e);
  return `<span class="nx${hit ? ' u' : ''}"><small>Next time</small>${e.step ? `${wkNum(topKg(e) + (hit ? e.step : 0))} kg` : hit ? e.u ? '+5 sec' : '+1 rep' : 'Same'}</span>`;
}
function workoutPage() {
  const list = W.ex.map((e, i) => [e, i]), up = list.filter(([e, i]) => !e.done && i !== W.cur), done = list.filter(([e]) => e.done).reverse();
  const counted = W.ex.flatMap(e => e.done ? e.sets.filter(s => s.ok) : e.sets), n = doneSets(), f = counted.length ? n / counted.length : 0;
  const html = `<div class="wk"><div class="wh"><button type="button" class="back" onclick="wk.close()" aria-label="Back to Today">${WK_ICON.back}</button><div class="ti">${esc(W.name || 'Workout')}</div><div class="mini" aria-hidden="true">${wkRing(f)}<span class="wclock">${wkClock()}</span></div></div>
    <div class="hero"><div><span class="lab">${niceDate(W.day)}</span><div class="clock wclock">${wkClock()}</div></div><div class="rw" role="img" aria-label="${n} of ${counted.length} sets done">${wkRing(f)}<div>${n}<small>of ${counted.length} sets</small></div></div></div>
    <div class="wpad">${exerciseCard()}
    ${W.ex.length ? '' : '<section class="ex none"><h2>Pick your first exercise</h2><p>Next time you start, this list is already here with the numbers you lifted.</p><button type="button" class="did" onclick="wk.more()">Add an exercise</button></section>'}
    ${up.length ? `<h3 class="lh">Up next</h3><div class="box">${up.map(([e, i]) => `<button type="button" class="li" onclick="wk.pick(${i})"><span class="gl2">${wkGlyph(e)}</span><span class="t"><b>${esc(e.name)}</b><small>${okSets(e).length ? `${okSets(e).length} of ${e.sets.length} sets done` : e.last.length ? `Last ${describe(e.last, e.step, e.u)}` : 'First time'}</small></span><span class="chev">${WK_ICON.next}</span></button>`).join('')}</div>` : ''}
    ${W.ex.length ? '<button type="button" class="add" onclick="wk.more()">+ Add exercise</button>' : ''}
    ${done.length ? `<h3 class="lh">Done <small>${done.length} exercise${done.length === 1 ? '' : 's'}</small></h3><div class="box">${done.map(([e, i]) => `<button type="button" class="li${isBest(e) ? ' best' : ''}" onclick="wk.pick(${i})"><span class="gl2 d">${WK_ICON.tick}</span><span class="t"><b>${esc(e.name)}</b><small>${describe(okSets(e), e.step, e.u)}${isBest(e) ? ' · <em>New best</em>' : ''}</small></span>${nextTime(e)}</button>`).join('')}</div>` : ''}
    ${n ? '<button type="button" class="fin" onclick="wk.finish()">Finish workout</button>' : '<button type="button" class="add" onclick="wk.discard()">Discard workout</button>'}</div></div>`;
  ringWas = f;
  return html;
}
function afterWorkoutPaint() {
  justTicked = -1; wkBar();
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('.wk .p').forEach(p => { p.style.strokeDashoffset = p.dataset.to; })));
}
const wkBar = () => { const w = document.querySelector('.wk .wh'); if (w) w.classList.toggle('s', scrollY > 70); };
addEventListener('scroll', wkBar, { passive: true });
setInterval(() => { if (W && W.open) document.querySelectorAll('.wclock').forEach(c => { c.textContent = wkClock(); }); }, 1000);
function confetti() {
  const c = document.querySelector('.wk .ex'); if (!c) return;
  const f = document.createElement('div'); f.className = 'fx'; f.setAttribute('aria-hidden', 'true'); const at = c.getBoundingClientRect();
  f.style.left = `${at.left + at.width / 2}px`; f.style.top = `${at.top + scrollY + 60}px`;
  f.innerHTML = Array.from({ length: 30 }, (_, i) => { const a = i / 30 * 2 * Math.PI, d = 90 + i % 4 * 32; return `<i style="--x:${Math.round(Math.cos(a) * d * 1.4)}px;--y:${Math.round(Math.sin(a) * d * .8)}px"></i>`; }).join('');
  document.body.appendChild(f); // outside the card, so redrawing the card in place never swaps a button mid-tap
  setTimeout(() => f.remove(), 1300);
}
const wkTop = () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
const wkSheet = html => { openModal(html); $('#modal').classList.add('wks'); };

// A changed number carries to the later sets that still had the old one, so it is typed once.
function setValue(i, f, v) {
  const sets = W.ex[W.cur].sets, was = sets[i][f];
  if (Number.isFinite(v)) {
    v = f === 'r' ? clamp(Math.round(v), 0, 999) : clamp(Math.round(v * 100) / 100, 0, 999);
    sets.forEach((s, j) => { if (j === i || (j > i && !s.ok && s[f] === was)) s[f] = v; });
  }
  sets.forEach((s, j) => { for (const g of ['r', 'k']) { const el = document.getElementById(`w${g}${j}`); if (!el) continue; el.value = wkNum(s[g]); if (el.closest('.fld')) el.className = sizeOf(el.value); } });
  keepWork();
}
const wk = {
  start(rid, empty) { // a routine's exercises, or else the last workout's
    if (W) return wk.open();
    const rt = rid && D.routines.find(r => r.id === rid), prev = !rt && !empty && D.workouts[0];
    const ex = rt ? rt.exercises.map(e => newExercise(e, true)) : prev ? prev.exercises.map(e => newExercise(e)) : [];
    W = { id: crypto.randomUUID(), day: today(), t0: Date.now(), last: Date.now(), open: true, cur: ex.length ? 0 : null, rid: rt ? rt.id : null, name: rt ? rt.name : '', ex };
    V.rt = null; ringWas = 0; keepWork(); render(); scrollTo(0, 0);
  },
  open() { W.open = true; keepWork(); render(); scrollTo(0, 0); },
  close() { W.open = false; keepWork(); render(); scrollTo(0, 0); },
  type(i, f, raw) { // patch in place: a redraw here would swallow the tap that ended the typing
    setValue(i, f, parseFloat(String(raw).replace(',', '.')));
    const tpl = document.createElement('template'); tpl.innerHTML = workoutPage(); morphKids($('#app'), tpl.content.childNodes); afterWorkoutPaint();
  },
  step(i, f, d) { const e = W.ex[W.cur]; setValue(i, f, e.sets[i][f] + d * (f === 'k' ? e.step : e.u ? 5 : 1)); },
  tip() { const e = W.ex[W.cur]; e.sets.forEach(s => { if (!s.ok && s.k < e.tip) s.k = e.tip; }); keepWork(); render(); },
  tick(i) {
    const e = W.ex[W.cur], s = e.sets[i], had = isBest(e);
    if (!s.ok && !s.r) return toast(e.u ? 'Add your seconds first' : 'Add your reps first');
    s.ok = !s.ok; W.last = Date.now(); if (s.ok) justTicked = i;
    keepWork(); render(); if (!had && isBest(e)) confetti();
  },
  addSet() { const s = W.ex[W.cur].sets, p = s[s.length - 1]; s.push({ r: p.r, k: p.k, ok: false }); keepWork(); render(); },
  removeSet() { W.ex[W.cur].sets.pop(); keepWork(); render(); },
  finishExercise() { // sets that weren't ticked don't count; with none ticked it goes back to Up next
    const from = W.cur; W.ex[from].done = okSets(W.ex[from]).length > 0; wk.next(from); wkTop();
  },
  next(from) {
    const after = W.ex.findIndex((e, i) => !e.done && i > from), any = W.ex.findIndex((e, i) => !e.done && i !== from);
    W.cur = after >= 0 ? after : any >= 0 ? any : W.ex[from] && !W.ex[from].done ? from : null;
    keepWork(); render();
  },
  pick(i) {
    const c = W.ex[W.cur]; if (c && c.sets.every(s => s.ok)) c.done = true;
    W.ex[i].done = false; W.cur = i; keepWork(); render(); wkTop();
  },
  drop() { W.ex.splice(W.cur, 1); W.cur = null; wk.next(-1); },
  more() { openPicker({ has: n => W.ex.some(e => sameName(e.name, n)), add: wk.add, remove: wk.take }); },
  add(it) {
    if (W.ex.some(e => sameName(e.name, it.name))) return;
    W.ex.push(newExercise(it)); if (W.cur == null) W.cur = W.ex.length - 1;
    keepWork(); render();
  },
  take(name) { // un-picking in the picker; an exercise with ticked sets stays
    const i = W.ex.findIndex(e => sameName(e.name, name)); if (i < 0) return;
    if (okSets(W.ex[i]).length) return toast('That one has sets ticked, so it stays');
    const cur = W.ex[W.cur]; W.ex.splice(i, 1); W.cur = W.ex.indexOf(cur); if (W.cur < 0) { W.cur = null; return wk.next(-1); }
    keepWork(); render();
  },
  discard() { if (doneSets() && !confirm('Discard this workout? The sets you ticked will be lost.')) return; W = null; keepWork(); closeModal(); render(); scrollTo(0, 0); },
  finish() {
    const did = W.ex.filter(e => okSets(e).length), best = did.filter(isBest), kg = did.filter(e => e.step).reduce((a, e) => a + exTotal(e), 0), held = did.some(e => e.u), reps = did.reduce((a, e) => a + okSets(e).reduce((b, s) => b + s[0], 0), 0);
    let xp = 0;
    if (W.day === today()) { const t = draft(), was = t.status; t.status = 'trained'; xp = pendingXP().xp; t.status = was; }
    const tiles = [[doneSets(), 'sets'], [wkMins(W.t0, wkEnd()), 'minutes'], ...(xp ? [[`+${xp}`, 'XP']] : [])];
    wkSheet(`<h2>Great session</h2><div class="bigk">${wkBig(kg || (held ? doneSets() : reps))}<small>${kg ? 'kg lifted' : held ? 'sets done' : 'reps'}</small></div>
      <div class="tri">${tiles.map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('')}</div>
      ${best.length ? `<div class="bs">${best.map(e => `<p>${esc(e.name)}<span class="pr">+${wkBig(exTotal(e) - e.best)} ${exUnit(e)}</span></p>`).join('')}</div>` : ''}
      ${keepAsRoutine()}
      <button type="button" class="fin" id="wksave" onclick="wk.save()">Save workout</button><button type="button" class="add" onclick="closeModal()">Keep going</button>`);
    $('#modal').classList.add('wsum');
  },
  async save() {
    if (wk.saving) return; wk.saving = true;
    const b = $('#wksave'); b.disabled = true; b.textContent = 'Saving…';
    const w = W, row = {
      id: w.id, user_id: user.id, day: w.day, ...(w.rid ? { routine_id: w.rid } : {}), started_at: new Date(w.t0).toISOString(), ended_at: new Date(wkEnd()).toISOString(),
      // a skipped exercise is kept with no sets, so it is still on the list next time
      exercises: w.ex.map(e => ({ name: e.name, step: e.step, ...(e.u ? { u: e.u } : {}), ...(e.m && e.m.length ? { m: e.m } : {}), sets: okSets(e), next: e.step && okSets(e).length && hitAll(e) ? topKg(e) + e.step : null })),
    };
    const newRoutine = routineFromWorkout();
    try {
      await V.q; // let any tap on Today finish saving first
      if (newRoutine) row.routine_id = (await saveRoutine(newRoutine)).id;
      const r = await sb.from('workouts').upsert(row).select().single(); if (r.error) throw r.error; // same id on a retry, so never saved twice
      D.workouts = [r.data, ...D.workouts.filter(x => x.id !== r.data.id)].sort((a, c) => a.started_at < c.started_at ? 1 : -1);
      if (w.day === today()) {
        const t = draft(), was = { status: t.status, session: t.session };
        if (t.status !== 'trained') { t.status = 'trained'; t.session = 'Gym'; }
        try { await writeToday('done'); } catch (e) { Object.assign(t, was); throw e; }
      } else if (dayRow(w.day).status !== 'trained') { await saveCheckin(w.day, { status: 'trained', session_type: 'Gym' }); toast(`Workout saved for ${niceDate(w.day)}`); }
      W = null; keepWork(); closeModal(); render(); scrollTo(0, 0);
    } catch (e) {
      console.error(e); toast("Couldn't save yet. Your workout is safe on this device. Try again when you have signal.");
      if (b.isConnected) { b.disabled = false; b.textContent = 'Save workout'; }
    }
    wk.saving = false;
  },
};
window.wk = wk;
