/* Fit Quest v5.8: saved routines (Push, Pull, Legs) and the exercise picker. Loaded before app.js, after workout.js.
   A routine is one row in `routines`: { name, look: { c }, exercises: [{ name, step, sets, reps, kg, m, u }] }. */

const canRoutines = () => canLogSets() && !!D.routines;
const RT_COLOURS = ['Orange', 'Blue', 'Violet', 'Pink'];
const rtColour = r => 'c' + clamp(+(r.look && r.look.c) || 0, 0, RT_COLOURS.length - 1);
const rtArt = r => [WK_ICON.bell, WK_ICON.cable, WK_ICON.plate, WK_ICON.kettle][clamp(+(r.look && r.look.c) || 0, 0, 3)];
const ex4 = (name, sets, reps, kg, step, m) => ({ name, sets, reps, kg, step, m });
const COMMON = {
  bench: ex4('Bench press', 3, 8, 40, 2.5, ['Chest']), squat: ex4('Squat', 3, 8, 40, 2.5, ['Quads']), dead: ex4('Deadlift', 3, 5, 60, 5, ['Glutes', 'Hamstrings', 'Lower back']),
  press: ex4('Shoulder press', 3, 10, 12, 2, ['Shoulders']), pulldown: ex4('Lat pulldown', 3, 10, 40, 2.5, ['Back']), row: ex4('Seated cable row', 3, 10, 40, 2.5, ['Back']),
  legpress: ex4('Leg press', 3, 10, 80, 5, ['Glutes', 'Quads']), curl: ex4('Dumbbell curl', 3, 10, 10, 2, ['Biceps']), tri: ex4('Triceps extension', 3, 12, 15, 2.5, ['Triceps']),
  raise: ex4('Lateral raise', 3, 12, 6, 2, ['Shoulders']), pullup: ex4('Pull-ups', 3, 6, 0, 0, ['Back']), pushup: ex4('Push-ups', 3, 12, 0, 0, ['Chest']),
  incline: ex4('Incline dumbbell press', 3, 10, 14, 2, ['Chest']), rdl: ex4('Romanian deadlift', 3, 10, 40, 5, ['Hamstrings', 'Glutes']), calf: ex4('Calf raise', 3, 15, 30, 2.5, ['Calves']),
};
const SPLITS = [
  { name: 'Push', look: { c: 0 }, exercises: ['bench', 'press', 'incline', 'raise', 'tri'] },
  { name: 'Pull', look: { c: 1 }, exercises: ['pullup', 'row', 'pulldown', 'curl'] },
  { name: 'Legs', look: { c: 2 }, exercises: ['squat', 'legpress', 'rdl', 'calf'] },
  { name: 'Full body', look: { c: 3 }, exercises: ['squat', 'bench', 'row', 'press'] },
].map(s => ({ ...s, exercises: s.exercises.map(k => ({ ...COMMON[k] })) }));

const rtList = () => (D.routines || []).filter(r => !r.archived);
const rtNames = r => r.exercises.map(e => e.name).join(', ');
const rtMins = r => Math.max(5, Math.round(r.exercises.reduce((a, e) => a + e.sets, 0) * 3 / 5) * 5); // about 3 minutes a set, rest included
const rtSub = r => `${r.exercises.length} exercise${r.exercises.length === 1 ? '' : 's'}, about ${rtMins(r)} minutes`;
const rtLast = r => (D.workouts.find(w => w.routine_id === r.id) || {}).day || '';
const rtMuscles = r => [...new Set(r.exercises.flatMap(e => e.m || []))];
function nextRoutine() { // the one done longest ago; never done comes first, in list order
  return canRoutines() ? [...rtList()].filter(r => r.exercises.length).sort((a, b) => rtLast(a).localeCompare(rtLast(b)) || a.sort_order - b.sort_order)[0] : null;
}
function rtWhen(r) {
  const d = rtLast(r); if (!d) return 'Not done yet';
  const n = Math.round((dateOf(today()) - dateOf(d)) / 864e5);
  return n <= 0 ? 'Done today' : n === 1 ? 'Last done yesterday' : n < 7 ? `Last done ${DAYFULL[(dateOf(d).getDay() + 6) % 7]}` : `Last done ${n} days ago`;
}

/* ---------- on Today ---------- */
const gymDay = (session, planned) => session === 'Gym' || (!session && planned !== 'Rest');
function routineOnCard(session, planned) { // whose name and colour the session card takes
  if (!canRoutines()) return null;
  if (W && W.day === today()) return W.rid ? D.routines.find(r => r.id === W.rid) : null;
  const t = draft();
  if (t.status === 'trained' && session === 'Gym') { const w = D.workouts.find(x => x.day === today() && x.routine_id); return w ? D.routines.find(r => r.id === w.routine_id) : null; }
  return !W && !t.status && gymDay(session, planned) ? nextRoutine() : null;
}
function routineTiles(session, planned) {
  if (!canRoutines() || W || draft().status || !gymDay(session, planned)) return '';
  const all = rtList(), nx = nextRoutine(), rest = all.filter(r => r !== nx);
  if (!all.length) return `<button type="button" class="rtset" onclick="rt.open('split')"><span><b>Set up Push, Pull and Legs</b><small>Saved workouts you start with one tap</small></span>${WK_ICON.next}</button>`;
  return `<div class="rthead"><b>${rest.length ? 'Or pick another' : 'Your routine'}</b><button type="button" onclick="rt.open('list')">${rest.length ? 'All routines' : 'Edit routines'}</button></div>
    ${rest.length ? `<div class="rttiles">${rest.map(r => `<div class="rttile ${rtColour(r)}"><div class="art" aria-hidden="true">${rtArt(r)}</div><b>${esc(r.name)}</b><small>${r.exercises.length} exercise${r.exercises.length === 1 ? '' : 's'}</small><button type="button" class="pl" onclick="wk.start('${r.id}')" aria-label="Start ${esc(r.name)}"${r.exercises.length ? '' : ' disabled'}>${WK_ICON.play}</button></div>`).join('')}</div>` : ''}`;
}

/* ---------- a simple front and back figure that lights up what a routine trains (our own drawing) ---------- */
const BODY = { // [x, y, w, h, corner radius, turn]; mirrored around x = 50 unless it sits on the middle
  front: { Neck: [[44.5, 20.5, 11, 9, 4]], Traps: [[32, 28, 16.5, 7, 3.5, -16]], Shoulders: [[16, 32, 16, 17, 8]], Chest: [[32.5, 35, 17, 17, 7]], Biceps: [[13.5, 49, 12.5, 21, 6, 7]], Forearms: [[8, 71, 11, 25, 5, 9]],
    Core: [[36, 53.5, 13.5, 9.5, 4], [36.5, 64.5, 13, 9.5, 4], [37.5, 75.5, 12, 12, 5]], Adductors: [[44, 90, 5.5, 22, 2.7, -3]], Quads: [[28.5, 86, 15, 42, 7.5, 3]], Shins: [[31, 131, 12, 35, 6, 1]] },
  back: { Neck: [[44.5, 20.5, 11, 8, 4]], Traps: [[36.5, 28.5, 13, 17, 6, 8]], Shoulders: [[16, 32, 16, 17, 8]], Back: [[29, 46.5, 20, 25, 9, -7]], Triceps: [[13.5, 49, 12.5, 21, 6, 7]], Forearms: [[8, 71, 11, 25, 5, 9]],
    'Lower back': [[37.5, 72.5, 12, 11.5, 5]], Glutes: [[31, 85, 18.5, 18, 9]], Hamstrings: [[29.5, 104.5, 15, 26, 7.5, 2]], Calves: [[30.5, 132, 13, 30, 6.5, 1]] },
};
function bodyMap(muscles) {
  const on = new Set(muscles);
  const side = (k, dx) => `<g transform="translate(${dx} 0)"><circle cx="50" cy="11" r="9.5"/>${Object.entries(BODY[k]).map(([m, shapes]) => shapes.map(([x, y, w, h, r, a = 0]) => {
    const one = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"${a ? ` transform="rotate(${a} ${x + w / 2} ${y + h / 2})"` : ''}/>`;
    return `<g${on.has(m) ? ' class="on"' : ''}>${one}${x + w / 2 === 50 ? '' : `<g transform="translate(100 0) scale(-1 1)">${one}</g>`}</g>`;
  }).join('')).join('')}</g>`;
  return `<svg class="body" viewBox="4 0 192 170" role="img" aria-label="Trains ${esc(muscles.join(', ') || 'nothing yet')}">${side('front', 0)}${side('back', 100)}</svg>`;
}

/* ---------- screens: list, editor, pick your split ---------- */
const rtBar = (title, back, extra = '') => `<div class="wh"><button type="button" class="back" onclick="${back}" aria-label="Back">${WK_ICON.back}</button><div class="ti">${title}</div>${extra}</div>`;
function routinesPage() {
  const v = V.rt, page = v.view === 'edit' ? editPage(v) : v.view === 'split' ? splitPage(v) : listPage();
  return `<div class="wk rtp">${page}</div>`;
}
function listPage() {
  const nx = nextRoutine(), all = rtList();
  return `${rtBar('', 'rt.close()', '<button type="button" class="lk" onclick="rt.open(\'split\')">+ New</button>')}<div class="wpad"><h1>Routines</h1>
    ${all.map(r => `<div class="rtrow ${rtColour(r)}"><div class="em" aria-hidden="true">${rtArt(r)}</div><div class="t"><b>${esc(r.name)}</b><p>${esc(rtNames(r) || 'No exercises yet')}</p><p class="w">${r === nx ? 'Next up · ' : ''}${r === nx ? rtWhen(r).replace(/^[LN]/, c => c.toLowerCase()) : rtWhen(r)}</p></div>
      <button type="button" class="ov" onclick="rt.edit('${r.id}')" aria-label="Edit ${esc(r.name)}"></button><button type="button" class="pl" onclick="wk.start('${r.id}')" aria-label="Start ${esc(r.name)}"${r.exercises.length ? '' : ' disabled'}>${WK_ICON.play}</button></div>`).join('') || '<p class="rtsub">No routines yet. Pick a split and the exercises come filled in.</p><button type="button" class="did" onclick="rt.open(\'split\')">Pick your split</button>'}
    <button type="button" class="dsh" onclick="wk.start(null, true)">Start without a routine</button></div>`;
}
function splitPage(v) {
  const n = v.on.size;
  return `${rtBar('', 'rt.open(rtList().length ? \'list\' : null)')}<div class="wpad"><h1>Pick your split</h1><p class="rtsub">Choose what you train. You can change every exercise later.</p>
    <div class="rtpick">${SPLITS.map((s, i) => `<button type="button" class="rtcard ${rtColour(s)}${v.on.has(i) ? ' on' : ''}" onclick="rt.pick(${i})" aria-pressed="${v.on.has(i)}"><div class="art" aria-hidden="true">${rtArt(s)}</div><b>${s.name}</b><small>${rtNames(s)}</small><span class="c" aria-hidden="true">${WK_ICON.tick}</span></button>`).join('')}</div>
    <button type="button" class="fin" onclick="rt.addSplits()"${n ? '' : ' disabled'}>Add ${n} routine${n === 1 ? '' : 's'}</button><button type="button" class="add" onclick="rt.blank()">Build my own</button></div>`;
}
const rtSpec = e => `${e.sets}×${e.reps}${e.step ? ` · ${wkNum(e.kg)} kg` : ` ${repWord(e)}`}`;
function editPage(v) {
  const r = v.r, ms = rtMuscles(r);
  const num = (i, f, label) => `<div class="stp"><button type="button" onclick="rt.step(${i},'${f}',-1)" aria-label="Less ${label}">−</button><div><b>${wkNum(r.exercises[i][f])}</b><small>${label}</small></div><button type="button" onclick="rt.step(${i},'${f}',1)" aria-label="More ${label}">+</button></div>`;
  return `${rtBar(v.isNew ? 'New routine' : 'Edit routine', 'rt.leave()')}<div class="wpad">
    <div class="rthd ${rtColour(r)}"><div class="art" aria-hidden="true">${rtArt(r)}</div><label>Name<input id="rtname" value="${esc(r.name)}" maxlength="16" placeholder="Name it" autocomplete="off" oninput="rt.name(this.value)"></label>
      <div class="sw">${RT_COLOURS.map((c, i) => `<button type="button" class="c${i}${rtColour(r) === 'c' + i ? ' on' : ''}" onclick="rt.colour(${i})" aria-label="${c}" aria-pressed="${rtColour(r) === 'c' + i}"><i></i></button>`).join('')}</div></div>
    ${r.exercises.length ? `<div class="box rtcover ${rtColour(r)}">${bodyMap(ms)}<div><b>What it trains</b><p>${ms.length ? esc(ms.join(', ')) : 'Pick exercises from the list to see the muscles here.'}</p></div></div>
    <div class="box ${rtColour(r)}">${r.exercises.map((e, i) => `<div class="er${v.sel === i ? ' sel' : ''}"><button type="button" class="t" onclick="rt.sel(${i})" aria-expanded="${v.sel === i}"><span class="g">${wkGlyph(e)}</span><span><b>${esc(e.name)}</b><small>${rtSpec(e)}</small></span></button><button type="button" class="q" onclick="rt.up(${i})" aria-label="Move ${esc(e.name)} up"${i ? '' : ' disabled'}>${WK_ICON.up}</button><button type="button" class="q" onclick="rt.cut(${i})" aria-label="Remove ${esc(e.name)}">${WK_ICON.bin}</button>
      ${v.sel === i ? `<div class="stps">${num(i, 'sets', 'sets')}${num(i, 'reps', repWord(e))}${e.step ? num(i, 'kg', 'kg') : ''}</div>` : ''}</div>`).join('')}</div>` : ''}
    <button type="button" class="${r.exercises.length ? 'add' : 'did'}" onclick="rt.more()">+ Add exercise</button>
    <button type="button" class="fin" onclick="rt.save()"${r.exercises.length ? '' : ' disabled'}>Save routine</button>${v.isNew ? '' : '<button type="button" class="add" onclick="rt.remove()">Delete routine</button>'}</div>`;
}

async function saveRoutine(r) {
  const row = { id: r.id, user_id: user.id, name: r.name.trim(), look: r.look || {}, exercises: r.exercises, sort_order: r.sort_order || 0, archived: !!r.archived, updated_at: new Date().toISOString() };
  const q = await sb.from('routines').upsert(row).select().single(); if (q.error) throw q.error;
  D.routines = [...D.routines.filter(x => x.id !== r.id), q.data].sort((a, b) => a.sort_order - b.sort_order || (a.created_at < b.created_at ? -1 : 1));
  return q.data;
}
const rtOrder = () => Math.max(-1, ...D.routines.map(r => r.sort_order)) + 1;
const rtKeepName = () => { const f = $('#rtname'); if (f && V.rt && V.rt.r) V.rt.r.name = f.value; };
const rt = {
  open(view) { V.rt = view ? { view, ...(view === 'split' ? { on: new Set(rtList().length ? [] : [0, 1, 2]) } : {}) } : null; render(); scrollTo(0, 0); },
  close() { rt.open(null); },
  pick(i) { const s = V.rt.on; s.has(i) ? s.delete(i) : s.add(i); render(); },
  addSplits() { run(async () => { let n = rtOrder(); for (const i of [...V.rt.on].sort()) { await saveRoutine({ ...SPLITS[i], id: crypto.randomUUID(), sort_order: n++ }); V.rt.on.delete(i); } V.rt = { view: 'list' }; scrollTo(0, 0); }); },
  blank() { V.rt = { view: 'edit', isNew: true, dirty: false, sel: null, r: { id: crypto.randomUUID(), name: '', look: { c: rtList().length % RT_COLOURS.length }, exercises: [], sort_order: rtOrder() } }; render(); scrollTo(0, 0); },
  edit(id) { V.rt = { view: 'edit', dirty: false, sel: null, r: structuredClone(D.routines.find(r => r.id === id)) }; render(); scrollTo(0, 0); },
  leave() { if (V.rt.dirty && !confirm('Leave without saving your changes?')) return; rt.open(rtList().length ? 'list' : 'split'); },
  touch() { rtKeepName(); V.rt.dirty = true; render(); },
  name(t) { V.rt.r.name = t; V.rt.dirty = true; },
  colour(i) { V.rt.r.look = { ...V.rt.r.look, c: i }; rt.touch(); },
  sel(i) { rtKeepName(); V.rt.sel = V.rt.sel === i ? null : i; render(); },
  step(i, f, d) {
    const e = V.rt.r.exercises[i], by = f === 'kg' ? e.step : f === 'reps' && e.u ? 5 : 1;
    e[f] = f === 'sets' ? clamp(e.sets + d, 1, 12) : f === 'reps' ? clamp(e.reps + d * by, 1, 999) : clamp(Math.round((e.kg + d * by) * 100) / 100, 0, 999); rt.touch();
  },
  up(i) { const x = V.rt.r.exercises; [x[i - 1], x[i]] = [x[i], x[i - 1]]; V.rt.sel = null; rt.touch(); },
  cut(i) { V.rt.r.exercises.splice(i, 1); V.rt.sel = null; rt.touch(); },
  more() {
    rtKeepName(); const x = () => V.rt.r.exercises;
    openPicker({ has: n => x().some(e => sameName(e.name, n)), add: it => { x().push({ name: it.name, step: it.step, sets: it.sets || 3, reps: it.reps, kg: it.kg, m: it.m || [], ...(it.u ? { u: it.u } : {}) }); rt.touch(); }, remove: n => { V.rt.r.exercises = x().filter(e => !sameName(e.name, n)); V.rt.sel = null; rt.touch(); } });
  },
  save() {
    rtKeepName(); if (!V.rt.r.name.trim()) { toast('Give it a name first'); const f = $('#rtname'); f.focus(); return; }
    run(async () => { await saveRoutine(V.rt.r); V.rt = { view: 'list' }; toast('Routine saved'); scrollTo(0, 0); });
  },
  remove() {
    const r = V.rt.r; if (!confirm(`Delete ${r.name}? Your past workouts stay.`)) return;
    run(async () => { await saveRoutine({ ...D.routines.find(x => x.id === r.id), archived: true }); V.rt = rtList().length ? { view: 'list' } : null; toast(`${r.name} deleted`); scrollTo(0, 0); });
  },
};
window.rt = rt;

/* ---------- keeping a finished workout as a routine ---------- */
function workoutAsExercises() {
  return W.ex.map(e => { const d = okSets(e), s = d.length ? d : e.sets.map(x => [x.r, x.k]), top = s[s.length - 1]; return { name: e.name, step: e.step, sets: s.length, reps: top[0], kg: top[1], m: e.m || [], ...(e.u ? { u: e.u } : {}) }; });
}
function keepAsRoutine() { // no routine: offer to save one. A changed routine: offer to update it. Both off until ticked.
  if (!canRoutines()) return '';
  const r = W.rid && D.routines.find(x => x.id === W.rid);
  if (r) {
    const now = W.ex.map(e => e.name.toLowerCase()).join('|'), was = r.exercises.map(e => e.name.toLowerCase()).join('|');
    return now === was ? '' : `<label class="optin"><input type="checkbox" id="rtkeep"><span>Use today's exercises for ${esc(r.name)} from now on</span></label>`;
  }
  return `<label class="optin"><input type="checkbox" id="rtkeep" onchange="$('#rtnew').hidden=!this.checked;if(this.checked)$('#rtnew').focus()"><span>Save as a routine</span></label><input id="rtnew" hidden maxlength="16" placeholder="Name it, e.g. Push" aria-label="Routine name" autocomplete="off">`;
}
function routineFromWorkout() { // read before saving; the id stays the same on a retry
  const box = $('#rtkeep'); if (!box || !box.checked) return null;
  const r = W.rid && D.routines.find(x => x.id === W.rid);
  if (r) return { ...r, exercises: W.ex.map(e => r.exercises.find(x => sameName(x.name, e.name)) || workoutAsExercises().find(x => x.name === e.name)) };
  W.newRid = W.newRid || crypto.randomUUID(); keepWork();
  return { id: W.newRid, name: $('#rtnew').value.trim() || 'My routine', look: { c: rtList().length % RT_COLOURS.length }, exercises: workoutAsExercises(), sort_order: rtOrder() };
}

/* ---------- exercise picker: search, muscle and equipment ---------- */
let XD = null, P = null; // XD: exercises.json once loaded. P: { has, add, remove, q, m, g, n }
const GEAR_START = [20, 8, 20, 10, 8, 0, 0, 0, 5]; // a light first weight per kind of equipment, in kg
async function loadExercises() {
  if (XD) return XD;
  const r = await fetch('exercises.json'); if (!r.ok) throw new Error('exercises.json ' + r.status);
  const d = await r.json(), common = new Map(Object.values(COMMON).map(c => [c.name.toLowerCase(), c]));
  XD = { muscles: d.muscles, gear: d.gear, list: d.list.map(([name, also, m, m2, g, step, timed]) => ({
    ...(common.get(name.toLowerCase()) || { name, step, sets: 3, reps: timed ? 30 : 10, kg: step ? GEAR_START[g] : 0, m: m.map(i => d.muscles[i]) }), g: d.gear[g], m2: m2.map(i => d.muscles[i]), ...(timed ? { u: 'sec' } : {}),
    rank: common.has(name.toLowerCase()) ? 1 : 0, find: plain(`${name} ${also} ${d.gear[g]}`),
  })) };
  return XD;
}
const plain = s => s.toLowerCase().replace(/[-_/|(),']/g, ' ').replace(/\s+/g, ' ');
function usedBefore() { // your own names too, newest first
  const seen = new Map();
  for (const e of [...D.workouts.flatMap(w => w.exercises), ...(D.routines || []).flatMap(r => r.exercises)]) if (!seen.has(e.name.toLowerCase())) { const s = Array.isArray(e.sets) ? e.sets[0] : [e.reps, e.kg]; seen.set(e.name.toLowerCase(), { name: e.name, step: e.step, sets: 3, reps: s ? s[0] : 10, kg: s ? s[1] : 0, m: e.m || [], ...(e.u ? { u: e.u } : {}) }); }
  return [...seen.values()];
}
function pickerRows() {
  const used = usedBefore(), list = XD ? XD.list : Object.values(COMMON).map(c => ({ ...c, find: plain(c.name), rank: 1 }));
  const byName = new Map(list.map(x => [x.name.toLowerCase(), x])), mine = used.map((u, i) => ({ ...(byName.get(u.name.toLowerCase()) || { find: plain(u.name) }), ...u, m: u.m.length ? u.m : (byName.get(u.name.toLowerCase()) || u).m, rank: 3 - i / 1000 }));
  const names = new Set(used.map(u => u.name.toLowerCase())), words = plain(P.q).trim().split(' ').filter(Boolean).map(w => w.length > 3 ? w.replace(/s$/, '') : w);
  return [...mine, ...list.filter(x => !names.has(x.name.toLowerCase()))]
    .filter(x => words.every(w => (' ' + x.find).includes(' ' + w)) && (!P.m || x.m.includes(P.m)) && (!P.g || x.g === P.g))
    .map(x => ({ x, s: x.rank + (words.length && plain(x.name).startsWith(words.join(' ')) ? 1 : 0) })).sort((a, b) => b.s - a.s || a.x.name.length - b.x.name.length || a.x.name.localeCompare(b.x.name)).map(o => o.x);
}
function pickerList() {
  const rows = P.rows = pickerRows(), q = P.q.trim();
  const row = (x, i) => { const on = P.has(x.name); return `<button type="button" class="px${on ? ' on' : ''}" onclick="pk.tap(${i})" aria-pressed="${on}"><span><b>${esc(x.name)}</b><small>${esc([x.m.join(', '), x.g].filter(Boolean).join(' · ') || 'Your own')}</small></span><i aria-hidden="true">${on ? WK_ICON.tick : '+'}</i></button>`; };
  return `${rows.slice(0, P.n).map(row).join('')}${rows.length > P.n ? `<button type="button" class="add" onclick="pk.further()">Show more (${rows.length - P.n})</button>` : ''}
    ${q && !rows.some(x => sameName(x.name, q)) ? `<div class="own"><p>${rows.length ? 'Not the one?' : 'Nothing found.'} Add “${esc(q)}” as your own:</p><div class="row"><button type="button" class="ghost" onclick="pk.own(2.5)">With weights</button><button type="button" class="ghost" onclick="pk.own(0)">Body weight</button></div></div>` : !rows.length ? '<p class="muted">Nothing matches both filters.</p>' : ''}
    <p class="credit">Exercise data by <a href="https://movekit.com" target="_blank" rel="noopener">MoveKit</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, adapted.</p>`;
}
const pickerChips = (key, all, label) => `<div class="pchips" role="group" aria-label="${label}">${all.map(v => `<button type="button" class="chip${P[key] === v ? ' on' : ''}" aria-pressed="${P[key] === v}" onclick="pk.filter('${key}','${v}')">${v}</button>`).join('')}</div>`;
const pickerFilters = () => XD ? pickerChips('m', XD.muscles, 'Muscle') + pickerChips('g', XD.gear, 'Equipment') : '';
function openPicker(to) {
  P = { ...to, q: '', m: null, g: null, n: 30 };
  wkSheet(`<h2>Add exercises</h2><input type="search" id="pq" placeholder="Search ${XD ? XD.list.length : ''} exercises" aria-label="Search exercises" autocomplete="off" enterkeyhint="search" oninput="pk.search(this.value)"><div id="pf">${pickerFilters()}</div><div id="pl">${pickerList()}</div><div class="pdone"><button type="button" class="fin" onclick="closeModal()">Done</button></div>`);
  $('#modal').classList.add('wpick');
  if (!XD) loadExercises().then(() => { if (!$('#pf')) return; $('#pf').innerHTML = pickerFilters(); $('#pq').placeholder = `Search ${XD.list.length} exercises`; pk.draw(); }).catch(e => { console.error(e); if ($('#pf')) $('#pf').innerHTML = '<p class="muted">Couldn\'t load the full list. The common ones are here, and you can type your own.</p>'; });
}
const pk = {
  draw() { $('#pl').innerHTML = pickerList(); },
  search(q) { P.q = q; P.n = 30; pk.draw(); },
  filter(k, v) { P[k] = P[k] === v ? null : v; P.n = 30; const o = [...$('#pf').children].map(c => c.scrollLeft); $('#pf').innerHTML = pickerFilters(); [...$('#pf').children].forEach((c, i) => { c.scrollLeft = o[i]; }); pk.draw(); },
  further() { P.n += 60; pk.draw(); },
  tap(i) { const x = P.rows[i]; P.has(x.name) ? P.remove(x.name) : P.add(x); pk.draw(); },
  own(step) { const name = P.q.trim().slice(0, 40); if (!name) return; P.add({ name, step, sets: 3, reps: 10, kg: 0, m: [] }); P.q = ''; $('#pq').value = ''; pk.draw(); },
};
window.pk = pk;
