/* Fit Quest v5: one Today page backed by Supabase.
   Data model: supabase/schema.sql. Design and score maths: DESIGN.md. */

const SUPABASE_URL = 'https://lqvsdfhahrjrzudhezmx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_4HvCAmnUhJwnSksFYLlO_Q_oy-S1S2d'; // publishable: row-level security protects the data
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const XP = { checkin: 20, session: 30, habit: 5, pb: 75, perfect: 15 };
const SCORE_K = 0.10; // no-target metrics: logistic width, +10% from baseline ≈ 73, 0% ≈ 50
const SESSIONS = ['Gym', 'Run', 'Walk', 'Ride', 'Swim', 'Class', 'Sport', 'Mobility', 'Other'];
const SESSION_ICON = { Gym: '🏋️', Run: '🏃', Walk: '🚶', Ride: '🚴', Swim: '🏊', Class: '🤸', Sport: '⚽', Mobility: '🧘', Other: '💪', Rest: '☾' };
const DOW = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const HABIT_IDEAS = [['7h+ sleep', '😴'], ['No alcohol', '🚫'], ['2L water', '💧'], ['8k steps', '👟'], ['Ate well', '🥗'], ['10 min mobility', '🧘'], ['Read 10 pages', '📖'], ['Protein target', '🍗'], ['No screens after 10pm', '📵']];
const METRIC_IDEAS = [
  { name: 'Body weight', unit: 'kg', better: 'down', icon: '⚖️' },
  { name: 'Resting heart rate', unit: 'bpm', better: 'down', icon: '❤️' },
  { name: '5 km time', unit: 'time', better: 'down', icon: '🏃' },
  { name: 'Push-ups', unit: 'reps', better: 'up', icon: '💪' },
  { name: 'Plank hold', unit: 's', better: 'up', icon: '🤸' },
  { name: 'Waist', unit: 'cm', better: 'down', icon: '📏' },
];

/* ---------- small helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const dateOf = s => new Date(s + 'T12:00:00');
const addDays = (s, n) => { const d = dateOf(s); d.setDate(d.getDate() + n); return iso(d); };
const weekStart = s => { const d = dateOf(s); return addDays(s, -((d.getDay() + 6) % 7)); };
const dowKey = s => DOW[(dateOf(s).getDay() + 6) % 7];
const niceDate = s => dateOf(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function toast(msg, xp) { const t = $('#toast'); t.innerHTML = (xp ? `<b>+${xp} XP</b>` : '') + esc(msg); t.classList.toggle('win', !!xp); t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); }
function fmtTime(sec) { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; }
function parseTime(s) {
  s = String(s).trim(); if (!s) return NaN;
  if (/^\d{3,6}$/.test(s)) { const p = s.padStart(6, '0'); return +p.slice(0, 2) * 3600 + +p.slice(2, 4) * 60 + +p.slice(4); }
  const parts = s.split(':').map(Number); if (parts.some(n => !Number.isFinite(n))) return NaN;
  return parts.reduce((a, n) => a * 60 + n, 0) * (parts.length === 1 ? 60 : 1);
}
const isTime = m => m.unit === 'time';
function fmtVal(m, v) {
  if (v == null || !Number.isFinite(+v)) return '–';
  if (isTime(m)) return fmtTime(+v);
  const n = Math.round(+v * 10) / 10;
  return `${n % 1 === 0 ? n.toFixed(0) : n.toFixed(1)}${m.unit ? ' ' + esc(m.unit) : ''}`;
}
function parseVal(m, raw) {
  if (isTime(m)) { const t = parseTime(raw); return t > 0 ? t : NaN; }
  const n = parseFloat(String(raw).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
function levelInfo(xp) {
  let L = 0; while (50 * (L + 1) * (L + 2) <= xp) L++;
  const lo = 50 * L * (L + 1), hi = 50 * (L + 1) * (L + 2);
  return { level: L + 1, pct: Math.round((xp - lo) / (hi - lo) * 100), toNext: hi - xp };
}
const STAGES = [[1, 'Couch starter'], [3, 'Getting going'], [5, 'Solid'], [8, 'Athlete'], [12, 'Elite machine']];
const stageName = lvl => STAGES.filter(([l]) => lvl >= l).pop()[1];

/* ---------- state ---------- */
let user = null;
let D = null;          // { profile, habits, checkins: {day: row}, metrics, entries, plans, notes }
const V = { month: null, draft: null, logging: null, busy: false, sentTo: null, editMetric: null };

async function loadAll() {
  const q = t => sb.from(t).select('*').retry(false); // fail fast: the error box offers a retry
  const slow = new Promise((_, no) => setTimeout(() => no(new Error('Took too long to reach the server')), 15000));
  const [p, h, c, m, e, pl, n, wo, ro] = await Promise.race([slow, Promise.all([
    q('profiles').maybeSingle(), q('habits').order('sort_order').order('created_at'), q('checkins'), q('metrics').order('created_at'),
    q('metric_entries').order('day').order('created_at'), q('plans').order('created_at', { ascending: false }),
    q('coach_notes').order('day', { ascending: false }).limit(30),
    q('workouts').order('started_at', { ascending: false }).limit(1000),
    q('routines').order('sort_order').order('created_at'),
  ])]);
  const err = [p, h, c, m, e, pl, n].find(r => r.error);
  if (err) throw err.error;
  const noTable = r => !!r.error && ['PGRST205', '42P01'].includes(r.error.code); // set logging stays hidden until the v5.7 SQL has run
  for (const r of [wo, ro]) if (r.error && !noTable(r)) throw r.error;
  let profile = p.data;
  if (!profile) { // trigger normally creates it; this covers accounts made before the schema ran
    const r = await sb.from('profiles').insert({ user_id: user.id }).select().single();
    if (r.error) throw r.error; profile = r.data;
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; // the coach writes in the person's own morning
  if (tz && profile.timezone !== tz) { const r = await sb.from('profiles').update({ timezone: tz }).eq('user_id', user.id); if (!r.error) profile.timezone = tz; }
  V.loadedAt = Date.now();
  D = { profile, habits: h.data, checkins: Object.fromEntries(c.data.map(r => [r.day, r])), metrics: m.data, entries: e.data, plans: pl.data, notes: n.data, workouts: noTable(wo) ? null : wo.data, routines: noTable(ro) ? null : ro.data };
  V.draft = null;
  if (D.workouts) loadWork();
}

/* ---------- derived data ---------- */
function started() {
  const days = Object.keys(D.checkins).sort();
  const made = D.profile.created_at ? iso(new Date(D.profile.created_at)) : today();
  return days.length && days[0] < made ? days[0] : made;
}
const weeklyGoal = () => clamp(+D.profile.weekly_goal || 4, 1, 7);
const habitActiveOn = (h, day) => h.active_from <= day && (!h.active_to || day < h.active_to);
const activeHabits = (day = today()) => D.habits.filter(h => habitActiveOn(h, day));
const answered = r => !!r && (r.status === 'trained' || r.status === 'rest');

function metricState(m, asOf = today()) {
  const list = D.entries.filter(e => e.metric_id === m.id && e.day <= asOf);
  let best = +m.baseline, current = +m.baseline;
  for (const e of list) { current = +e.value; if (better(m, +e.value, best)) best = +e.value; }
  return { ...m, current, best, scored: list.length > 0 };
}
function better(m, a, b) { const eps = isTime(m) ? 0.5 : 0.001; return m.better === 'down' ? a < b - eps : a > b + eps; }
function ratio(m) {
  const base = +m.baseline, cur = +m.current;
  const delta = m.better === 'down' ? base - cur : cur - base;
  let scale = Math.abs(base);
  if (!(scale > 0)) { const span = m.target != null ? Math.abs(+m.target - base) : 10; scale = span > 0 ? span : 1; }
  return delta / scale;
}
// With a target: 50 at the start, 90 at the target (straight line), up to 100 at 150% of the way, 0 at 125% backwards.
// Without one: the % change curve, capped at 90, so only a met target can score above 90.
function metricScore(m) {
  const p = targetPct(m);
  if (p != null) return clamp(p <= 1 ? 50 + 40 * p : 90 + 20 * (p - 1), 0, 100);
  return clamp(100 / (1 + Math.exp(-ratio(m) / SCORE_K)), 0, 90);
}
function targetPct(m) {
  if (m.target == null) return null;
  const denom = m.better === 'down' ? +m.baseline - +m.target : +m.target - +m.baseline;
  if (!(denom > 0)) return null;
  return (m.better === 'down' ? +m.baseline - +m.current : +m.current - +m.baseline) / denom;
}

// Mon–Sun weeks: trained is a hit; the first (7 − goal) other days are planned rest; any further day is a miss.
function classify(from, to) {
  const start = started(), budget = 7 - weeklyGoal(), map = {};
  for (let ws = weekStart(from); ws <= weekStart(to); ws = addDays(ws, 7)) {
    let rests = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(ws, i);
      if (day > to) break;
      if (day < start) { map[day] = { before: true }; continue; }
      const r = D.checkins[day];
      if (day === today() && !answered(r)) { map[day] = { pending: true }; continue; }
      if (r && r.status === 'trained') map[day] = { hit: true, trained: true };
      else if (rests < budget) { map[day] = { hit: true, rest: true }; rests++; }
      else { map[day] = { miss: true }; rests++; }
    }
  }
  return map;
}
function consistency(asOf = today()) {
  const lo = [addDays(asOf, -27), started()].sort()[1];
  if (lo > asOf) return null;
  const cls = classify(lo, asOf);
  let hit = 0, slots = 0;
  for (let d = lo; d <= asOf; d = addDays(d, 1)) {
    const c = cls[d]; if (!c || c.before) continue;
    const r = D.checkins[d], done = new Set((r && r.habit_ids) || []), hs = activeHabits(d);
    if (!c.pending) { slots++; if (c.hit) hit++; }
    if (!c.pending || done.size) { slots += hs.length; hit += hs.filter(h => done.has(h.id)).length; }
  }
  return slots ? hit / slots * 100 : null;
}
function scores(asOf = today()) {
  // A number not logged yet scores 0 until its first log (owner's call, 19 Dec 2026): logging it is the quickest win.
  const ms = D.metrics.filter(m => m.active && (m.created_at || '').slice(0, 10) <= asOf).map(m => metricState(m, asOf));
  const res = ms.length ? ms.reduce((a, m) => a + (m.scored ? metricScore(m) : 0), 0) / ms.length : null;
  const con = consistency(asOf);
  const overall = res == null ? con : con == null ? res : 0.7 * res + 0.3 * con;
  return { res, con, overall };
}
// Daily streak, forgiving: the first miss in each Mon–Sun week is covered by that week's shield and doesn't break it.
function streakInfo() {
  const start = started(), anchor = answered(D.checkins[today()]) ? today() : addDays(today(), -1), used = new Set();
  let n = 0;
  if (anchor >= start) {
    const map = classify(start, anchor);
    for (let d = anchor; d >= start && map[d]; d = addDays(d, -1)) {
      if (map[d].hit) { n++; continue; }
      if (used.has(weekStart(d))) break; used.add(weekStart(d));
    }
  }
  return { days: n, shield: used.has(weekStart(today())) ? 'used' : 'ready' };
}
const streak = () => streakInfo().days;
function sessionsIn(ws) { let n = 0; for (let i = 0; i < 7; i++) { const r = D.checkins[addDays(ws, i)]; if (r && r.status === 'trained') n++; } return n; }
function weekStreak() { // weeks in a row at the session goal; this week joins once it's hit
  let n = 0, ws = weekStart(today());
  if (sessionsIn(ws) >= weeklyGoal()) n++;
  for (ws = addDays(ws, -7); ws >= weekStart(started()) && sessionsIn(ws) >= weeklyGoal(); ws = addDays(ws, -7)) n++;
  return n;
}
/* ---------- challenge: 30, 60 or 75 days; a day counts when it's a hit (trained or planned rest) and every habit is ticked ---------- */
const CH_LENGTHS = [30, 60, 75];
function dayCounts(d, cls) {
  const c = cls[d] || {}, hs = activeHabits(d), ids = ((D.checkins[d] || {}).habit_ids) || [];
  return !!c.hit && hs.every(h => ids.includes(h.id));
}
function challengeState() {
  const ch = D.profile.challenge;
  if (!ch || !ch.start || ch.quit) return null;
  const T = today(), cls = classify(ch.start, T), marks = [];
  let n = 0, missed = 0, restarts = 0, todayOk = false, end = null;
  for (let d = ch.start; d <= T; d = addDays(d, 1)) {
    const ok = dayCounts(d, cls);
    if (d === T && !ok) break; // today is still open: it can't count against you yet
    if (ok) { n++; marks.push('y'); if (d === T) todayOk = true; }
    else if (ch.mode === 'hard') { n = 0; restarts++; marks.length = 0; }
    else { missed++; marks.push('n'); }
    if (n >= ch.days) { end = d; break; }
  }
  return { ...ch, n, missed, restarts, todayOk, done: n >= ch.days, end, marks };
}
window.startChallenge = ev => {
  ev.preventDefault();
  const f = new FormData(ev.target), ch = { start: today(), days: +f.get('days') || 30, mode: f.get('mode') === 'hard' ? 'hard' : 'steady', finished: (D.profile.challenge && D.profile.challenge.finished) || [] };
  run(async () => { await saveChallenge(ch); toast(`Day 1 of ${ch.days} starts today`); });
};
async function saveChallenge(ch) {
  const r = await sb.from('profiles').update({ challenge: ch, updated_at: new Date().toISOString() }).eq('user_id', user.id);
  if (r.error) throw r.error; D.profile.challenge = ch;
}
window.quitChallenge = () => { if (!confirm('Stop this challenge? Your days so far stay in your history.')) return; run(async () => saveChallenge({ ...D.profile.challenge, quit: true })); };
function checkChallenge() { // the finish gets its moment once, and is kept for the badge
  const cs = challengeState(); if (!cs || !cs.done) return;
  const finished = [...(cs.finished || []), { days: cs.days, mode: cs.mode, start: cs.start, end: cs.end }];
  saveChallenge({ days: cs.days, mode: cs.mode, finished, quit: true }).then(() => { winBurst(`${cs.days} days done`, 'Challenge complete. That one is yours for good.'); paint(); }).catch(console.error);
}
function challengeBlock() {
  if (!('challenge' in D.profile)) return ''; // hidden until the v5.6 SQL has added the column
  const cs = challengeState(), fin = ((D.profile.challenge || {}).finished || []).length;
  if (!cs) return `<section class="panel chal"><h3>Challenge${fin ? ` <small>${fin} finished</small>` : ''}</h3>
    <p class="muted">Pick a length. A day counts when you train or rest as planned and tick every habit.</p>
    <form onsubmit="startChallenge(event)"><div class="seg3">${CH_LENGTHS.map((n, i) => `<label class="chip check"><input type="radio" name="days" value="${n}"${i ? '' : ' checked'}><b>${n}</b>&nbsp;days</label>`).join('')}</div>
    <div class="seg3 two"><label class="chip check"><input type="radio" name="mode" value="steady" checked><span><b>Steady</b><small>A missed day just doesn't count</small></span></label><label class="chip check"><input type="radio" name="mode" value="hard"><span><b>Hard</b><small>A missed day starts you again</small></span></label></div>
    <button class="wide">Start today</button></form></section>`;
  const pct = Math.round(cs.n / cs.days * 100), left = cs.days - cs.n;
  const dots = [...Array(cs.days)].map((_, i) => `<i class="${i < cs.n ? 'y' : i === cs.n && !cs.todayOk ? 'now' : ''}"></i>`).join('');
  const need = activeHabits().length ? `train or rest as planned and tick all ${activeHabits().length} habits` : 'train or rest as planned';
  return `<section class="panel chal on"><h3>${cs.days}-day challenge <small>${cs.mode === 'hard' ? 'Hard' : 'Steady'}${cs.missed ? ` · ${cs.missed} missed` : ''}${cs.restarts ? ` · restarted ${cs.restarts}×` : ''}</small></h3>
    <div class="chead"><div class="cnum"><b>${cs.n}</b><small>of ${cs.days}</small></div><div class="cbar"><div class="bar"><i style="width:${pct}%"></i></div><small>${cs.todayOk ? '✓ Today counts. ' : `Today counts when you ${need}. `}${left} to go.</small></div></div>
    <div class="cdots" aria-hidden="true">${dots}</div>
    <button type="button" class="link" onclick="quitChallenge()">Stop challenge</button></section>`;
}

/* ---------- badges: worked out from your history, nothing extra stored ---------- */
function badgeList() {
  const start = started(), T = today(), cls = classify(start, T), days = [];
  for (let d = start; d <= T; d = addDays(d, 1)) days.push(d);
  const perfect = d => { const r = D.checkins[d], hs = activeHabits(d), ids = (r && r.habit_ids) || []; return answered(r) && hs.length && hs.every(h => ids.includes(h.id)); };
  let run = 0, best = 0; for (const d of days) { const c = cls[d] || {}; if (c.hit && !c.pending) { run++; best = Math.max(best, run); } else if (!c.pending) run = 0; }
  const weeks = []; for (let ws = weekStart(start); ws <= weekStart(T); ws = addDays(ws, 7)) weeks.push(ws);
  let gw = 0, gwBest = 0; for (const ws of weeks) { if (sessionsIn(ws) >= weeklyGoal()) { gw++; gwBest = Math.max(gwBest, gw); } else if (ws < weekStart(T)) gw = 0; }
  let pbs = 0; for (const m of D.metrics) { let b = +m.baseline; for (const e of D.entries.filter(x => x.metric_id === m.id)) if (better(m, +e.value, b)) { pbs++; b = +e.value; } }
  const lvl = levelInfo(D.profile.xp).level, fin = ((D.profile.challenge || {}).finished || []).length;
  return [
    ['first', '👟', 'First check-in', 'Save your first day', days.some(d => answered(D.checkins[d]))],
    ['perfect', '⭐', 'Perfect day', 'Train or rest and tick every habit', days.some(perfect)],
    ['pweek', '🌟', 'Perfect week', '7 perfect days in one week', weeks.some(ws => [...Array(7)].every((_, i) => perfect(addDays(ws, i))))],
    ['goal', '🎯', 'Goal week', 'Hit your session goal in a week', gwBest >= 1],
    ['goal4', '🗓️', 'Four in a row', 'Hit your goal 4 weeks running', gwBest >= 4],
    ['streak7', '🔥', 'Week on fire', 'A 7-day streak', best >= 7],
    ['streak30', '☄️', 'Unbreakable', 'A 30-day streak', best >= 30],
    ['pb1', '🏆', 'New best', 'Beat a starting number', pbs >= 1],
    ['pb10', '🥇', 'Ten bests', '10 new bests', pbs >= 10],
    ['lv5', '⚡', 'Level 5', 'Reach level 5', lvl >= 5],
    ['slot', '🔓', 'Slot earned', 'Earn a 4th habit slot', slotInfo().slots > BASE_SLOTS],
    ['chal', '👑', 'Challenge done', 'Finish a challenge', fin >= 1],
  ].map(([id, icon, name, how, got]) => ({ id, icon, name, how, got }));
}
window.showBadges = () => { const bs = badgeList(); openModal(`<h2>Badges <small class="muted">${bs.filter(b => b.got).length} of ${bs.length}</small></h2><div class="bgrid">${bs.map(b => `<div class="badge${b.got ? ' got' : ''}"><span aria-hidden="true">${b.got ? b.icon : '🔒'}</span><b>${b.name}</b><small>${b.got ? 'Earned' : b.how}</small></div>`).join('')}</div>`); };
function checkBadges() { // a newly earned badge gets a moment; the first load only remembers
  const k = 'fq-badges:' + user.id, was = localStorage.getItem(k), got = badgeList().filter(b => b.got);
  localStorage.setItem(k, got.map(b => b.id).join(','));
  if (was == null) return;
  for (const b of got) if (!was.split(',').includes(b.id)) winBurst(`${b.icon} ${b.name}`, 'New badge');
}

/* ---------- weekly goal: after two full weeks under it, offer to aim one lower ---------- */
function goalAsk() {
  const g = weeklyGoal(), ws = weekStart(today()), w1 = addDays(ws, -7), w2 = addDays(ws, -14);
  if (g <= 1 || w2 < weekStart(started()) || localStorage.getItem('fq-goal-ask') === ws) return '';
  const a = sessionsIn(w2), b = sessionsIn(w1);
  if (a >= g || b >= g) return '';
  return `<div class="goalask"><p><b>Two weeks under your goal</b> (${a} and ${b} of ${g}). A goal you hit beats one you miss. Aim for ${g - 1} a week for now?</p><div class="row"><button type="button" class="sm" onclick="lowerGoal()">Aim for ${g - 1}</button><button type="button" class="sm ghost" onclick="keepGoal()">Keep ${g}</button></div></div>`;
}
window.lowerGoal = () => run(async () => {
  const g = weeklyGoal() - 1, r = await sb.from('profiles').update({ weekly_goal: g, updated_at: new Date().toISOString() }).eq('user_id', user.id);
  if (r.error) throw r.error; D.profile.weekly_goal = g; toast(`Goal set to ${g} a week. Raise it any time in Settings.`);
});
window.keepGoal = () => { localStorage.setItem('fq-goal-ask', weekStart(today())); paint(); };

/* ---------- habit slots: start with 3, earn one for each week with every habit done on 6+ days ---------- */
const BASE_SLOTS = 3, MAX_SLOTS = 8, SLOT_DAYS = 6;
function perfectDays(ws) {
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i); if (d > today() || d < started()) continue;
    const hs = activeHabits(d), ids = ((D.checkins[d] || {}).habit_ids) || [];
    if (hs.length && hs.every(h => ids.includes(h.id))) n++;
  }
  return n;
}
function slotInfo() {
  let earned = 0; const ws0 = weekStart(today());
  for (let ws = weekStart(started()); ws < ws0; ws = addDays(ws, 7)) if (perfectDays(ws) >= SLOT_DAYS) earned++;
  const slots = Math.min(MAX_SLOTS, BASE_SLOTS + earned), used = activeHabits().length;
  return { slots, used, free: Math.max(0, slots - used), week: perfectDays(ws0), max: slots >= MAX_SLOTS };
}
function planFor(ws, status = 'accepted') { return D.plans.find(p => p.week_start === ws && p.status === status); }
function plannedOn(day) { const p = planFor(weekStart(day)); return p ? p.days[dowKey(day)] || null : null; }
const sessionsThisWeek = () => sessionsIn(weekStart(today()));

/* ---------- writes ---------- */
async function addXP(n) {
  if (!n) return;
  const before = levelInfo(D.profile.xp).level;
  D.profile.xp += n;
  const r = await sb.from('profiles').update({ xp: D.profile.xp, updated_at: new Date().toISOString() }).eq('user_id', user.id);
  if (r.error) { D.profile.xp -= n; throw r.error; }
  const after = levelInfo(D.profile.xp).level;
  if (after > before) celebrate(`Level ${after}!`, `You're now ${stageName(after)}.`);
}
async function saveCheckin(day, patch) {
  const prev = D.checkins[day] || { status: 'skipped', session_type: null, habit_ids: [], xp_granted: {} };
  const row = { user_id: user.id, day, status: prev.status, session_type: prev.session_type, habit_ids: prev.habit_ids, xp_granted: prev.xp_granted, ...patch, updated_at: new Date().toISOString() };
  const r = await sb.from('checkins').upsert(row).select().single();
  if (r.error) throw r.error;
  if (!cityFloorOn(day)) { D.checkins[day] = r.data; if (cityFloorOn(day)) cityLand(day); }
  D.checkins[day] = r.data;
  return r.data;
}
async function run(fn) {
  if (V.busy) return; V.busy = true;
  try { await fn(); } catch (e) { console.error(e); toast('Could not save. Check your connection and try again.'); }
  V.busy = false; render();
}

/* ---------- Today: every tap saves at once ---------- */
function draft() {
  if (V.draft && V.draft.day === today()) return V.draft;
  const r = D.checkins[today()], planned = plannedOn(today()) || suggestedOn(today());
  V.draft = {
    day: today(),
    status: answered(r) ? r.status : null,
    session: (r && r.session_type) || (planned && planned !== 'Rest' ? planned : null),
    habits: new Set((r && r.habit_ids) || []),
  };
  return V.draft;
}
function pendingXP() { // what saving the draft now would grant: { xp, g } with g the new xp_granted
  const t = draft(), was = (D.checkins[today()] || {}).xp_granted || {}, g = { ...was, habits: [...(was.habits || [])] };
  let xp = 0;
  const any = t.status || t.habits.size;
  if (any && !g.checkin) { g.checkin = true; xp += XP.checkin; }
  if (t.status === 'trained' && !g.session) { g.session = true; xp += XP.session; }
  for (const id of t.habits) if (!g.habits.includes(id)) { g.habits.push(id); xp += XP.habit; }
  const hs = activeHabits();
  if (t.status && hs.length && hs.every(h => t.habits.has(h.id)) && !g.perfect) { g.perfect = true; xp += XP.perfect; }
  return { xp, g };
}
const plannedSession = () => { const p = plannedOn(today()) || suggestedOn(today()); return p && p !== 'Rest' ? p : null; };
// Today repaints by patching the page in place, so a button never disappears under a finger mid-tap and focus stays put.
function morphKids(a, bk) {
  const ak = [...a.childNodes]; bk = [...bk];
  if (ak.length !== bk.length) return a.replaceChildren(...bk);
  ak.forEach((n, i) => morph(n, bk[i]));
}
function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return a.replaceWith(b);
  if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.nodeType !== 1 || a.isEqualNode(b)) return;
  for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of b.attributes) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  if (a.type === 'checkbox') a.checked = b.checked;
  morphKids(a, b.childNodes);
}
function paint() {
  paintDay();
  const app = $('#app');
  if (!user || !D || needsSetup() || !app.querySelector('.today')) return render();
  const tpl = document.createElement('template'); tpl.innerHTML = mainPage();
  morphKids(app, tpl.content.childNodes);
}
function xpFloat(k, xp) {
  const el = document.querySelector(`[data-k="${k}"] .tick`) || document.querySelector(`[data-k="${k}"]`) || $('#tstatus'); if (!el) return;
  const r = el.getBoundingClientRect(), f = document.createElement('span');
  f.className = 'xpfloat'; f.setAttribute('aria-hidden', 'true'); f.textContent = `+${xp} XP`;
  f.style.left = `${r.left + r.width / 2}px`; f.style.top = `${r.top - 6}px`;
  document.body.appendChild(f); setTimeout(() => f.remove(), 1000);
}
// Writes go one at a time, in tap order, and each one saves the latest state of Today, so quick taps are never dropped.
V.q = Promise.resolve(); V.pending = 0;
function saveSoon(k, undo, save = writeToday) {
  V.pending++; paint();
  V.q = V.q.then(async () => {
    try { await save(k); }
    catch (e) {
      console.error(e); undo();
      if (V.pending === 1) V.draft = null; // nothing else queued: show exactly what is stored
      toast("Couldn't save that. Check your connection and tap again.");
    }
    V.pending--; paint();
  });
}
async function writeToday(k) {
  const t = draft(), was = (D.checkins[today()] || {}).xp_granted || {}, { xp, g } = pendingXP();
  if (!D.checkins[today()] && !xp && !t.status && !t.habits.size && t.session === plannedSession()) return;
  const sess = t.status === 'trained' ? t.session || null : t.session !== plannedSession() ? t.session : null; // a swap is kept even before Done
  await saveCheckin(today(), { status: t.status || 'skipped', session_type: sess, habit_ids: [...t.habits], xp_granted: g });
  await addXP(xp);
  if (g.perfect && !was.perfect) winBurst('Perfect day', `🔥 ${streak()} day streak · +${XP.perfect} XP bonus`);
  else if (g.session && !was.session) toast(`${t.session || 'Training'} recorded`, xp);
  else if (g.checkin && !was.checkin) toast(t.status === 'rest' ? 'Rest day recorded' : 'Checked in for today', xp);
  else if (xp) xpFloat(k, xp);
  checkTier(); // after the perfect-day moment, so a tier-up shows next
  checkChallenge(); checkBadges(); checkCity();
}
window.setStatus = s => { const t = draft(), was = t.status; t.status = was === s ? null : s; saveSoon(s === 'trained' ? 'done' : 'rest', () => { if (t.status !== was) t.status = was; }); };
window.toggleHabit = id => { const t = draft(), on = !t.habits.has(id); on ? t.habits.add(id) : t.habits.delete(id); saveSoon('h:' + id, () => { if (t.habits.has(id) === on) on ? t.habits.delete(id) : t.habits.add(id); }); };
window.swapSession = () => openModal(`<h2>Swap today's session</h2><div class="chips big">${SESSIONS.map(s => `<button type="button" class="chip" onclick="pickSession('${s}')">${SESSION_ICON[s]} ${s}</button>`).join('')}</div>`);
window.pickSession = s => {
  const t = draft(), was = { session: t.session, status: t.status };
  t.session = s; if (t.status === 'rest') t.status = null; closeModal();
  saveSoon('swap', () => { if (t.session === s) Object.assign(t, was); });
};

/* ---------- fix a past day: trained, rest or not logged, its session and its habits. No XP for past days. ---------- */
const EDIT_BACK = 14; // two weeks back: enough to catch up after a few missed days
const editableDay = d => d < today() && d >= addDays(today(), -EDIT_BACK);
const dayRow = d => D.checkins[d] || { status: 'skipped', session_type: null, habit_ids: [], xp_granted: {} };
window.openDay = d => { if (!editableDay(d)) return; V.dayOpen = d; openModal(`<div id="dayed">${dayBody()}</div>`); };
function dayBody() {
  const d = V.dayOpen, r = dayRow(d), st = answered(r) ? r.status : null, on = new Set(r.habit_ids || []);
  const ago = Math.round((dateOf(today()) - dateOf(d)) / 864e5), when = ago === 1 ? 'Yesterday' : `${ago} days ago`;
  const plan = plannedOn(d), sess = r.session_type || (plan && plan !== 'Rest' ? plan : null);
  const opt = (k, label, pressed) => `<button type="button" class="pill${k === 'trained' ? ' do' : ''}${pressed ? ' on' : ''}" data-k="d:${k}" aria-pressed="${pressed}" onclick="dayStatus(${k ? `'${k}'` : 'null'})">${label}</button>`;
  const hs = D.habits.filter(h => habitActiveOn(h, d));
  const status = V.pending ? '<span class="spin" aria-hidden="true"></span><span>Saving…</span>' : D.checkins[d] ? '<span class="ok" aria-hidden="true">✓</span><span>Saved</span>' : '<span>Tap what happened. It saves as you go.</span>';
  return `<div class="dnav"><button type="button" class="ghost sm" onclick="stepDay(-1)" aria-label="Day before"${editableDay(addDays(d, -1)) ? '' : ' disabled'}>‹</button>
      <h2>${niceDate(d)}<small>${when}${plan ? ` · planned: ${esc(plan)}` : ''}</small></h2>
      <button type="button" class="ghost sm" onclick="stepDay(1)" aria-label="Day after"${editableDay(addDays(d, 1)) ? '' : ' disabled'}>›</button></div>
    <div class="dopts">${opt('trained', '<span class="tick' + (st === 'trained' ? ' on' : '') + '" aria-hidden="true">✓</span>Trained', st === 'trained')}${opt('rest', '☾ Rest', st === 'rest')}${opt('', 'Not logged', !st)}</div>
    ${st === 'trained' ? `<p class="dlbl">Session</p><div class="chips">${SESSIONS.map(s => `<button type="button" class="chip${s === sess ? ' on' : ''}" aria-pressed="${s === sess}" onclick="daySession('${s}')">${SESSION_ICON[s]} ${s}</button>`).join('')}</div>` : ''}
    ${hs.length ? `<p class="dlbl">Habits</p>${hs.map(h => `<button type="button" class="item" data-k="dh:${h.id}" onclick="dayHabit('${h.id}')" aria-pressed="${on.has(h.id)}"><div class="ic">${esc(h.icon)}</div><div class="t">${esc(h.name)}</div><span class="tick ${on.has(h.id) ? 'on' : ''}" aria-hidden="true">✓</span></button>`).join('')}` : ''}
    <p class="tstatus${D.checkins[d] && !V.pending ? ' done' : ''}" role="status">${status}</p>
    <p class="muted small">Past days count toward your streak, week and score. XP is only for logging on the day.</p>
    <button type="button" class="wide" onclick="closeModal()">Done</button>`;
}
function paintDay() {
  const box = $('#dayed'); if (!box) return;
  const t = document.createElement('template'); t.innerHTML = dayBody(); morphKids(box, t.content.childNodes);
}
window.stepDay = n => { const d = addDays(V.dayOpen, n); if (!editableDay(d)) return; V.dayOpen = d; const box = $('#dayed'); box.innerHTML = dayBody(); };
function dayEdit(patch) {
  const d = V.dayOpen, before = D.checkins[d];
  D.checkins[d] = { ...dayRow(d), day: d, ...patch };
  saveSoon(null, () => { if (before) D.checkins[d] = before; else delete D.checkins[d]; }, async () => {
    const r = D.checkins[d]; // the latest state of that day, so queued taps are never lost
    await saveCheckin(d, { status: r.status, session_type: r.session_type, habit_ids: r.habit_ids });
  });
}
window.dayStatus = s => {
  const d = V.dayOpen, r = dayRow(d), plan = plannedOn(d);
  if (s === 'trained') dayEdit({ status: 'trained', session_type: r.session_type || (plan && plan !== 'Rest' ? plan : 'Gym') });
  else dayEdit({ status: s || 'skipped', session_type: null });
};
window.daySession = s => dayEdit({ status: 'trained', session_type: s });
window.dayHabit = id => { const ids = new Set(dayRow(V.dayOpen).habit_ids || []); ids.has(id) ? ids.delete(id) : ids.add(id); dayEdit({ habit_ids: [...ids] }); };

/* ---------- habit grid ---------- */
window.gridTick = (day, id, on) => {
  if (day === today()) { const t = draft(); if (t.habits.has(id) !== on) toggleHabit(id); return; }
  saveSoon(null, () => {}, async () => { // past days: no XP
    const r = D.checkins[day], ids = new Set((r && r.habit_ids) || []);
    on ? ids.add(id) : ids.delete(id);
    await saveCheckin(day, { habit_ids: [...ids] });
  });
};
window.shiftMonth = n => { if (innerWidth < 820) { V.gEnd = addDays(V.gEnd < today() ? V.gEnd : today(), 7 * n); return render(); } const [y, m] = viewedMonth().split('-').map(Number); const d = new Date(y, m - 1 + n, 1); V.month = iso(d).slice(0, 7); render(); };
function viewedMonth() { const min = started().slice(0, 7), max = today().slice(0, 7); return clamp2(V.month || max, min, max); }
const clamp2 = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

/* ---------- metrics ---------- */
window.logMetric = id => { V.logging = V.logging === id ? null : id; render(); const i = $('#log-' + id); if (i) i.focus(); };
// Change in the metric's own units and direction: arrow for rows, words for messages, good/bad class.
function metricDelta(m, from, to) {
  const d = +to - +from, good = better(m, +to, +from);
  if (!good && !better(m, +from, +to)) return { arrow: 'no change', word: 'no change', cl: '' };
  const amt = isTime(m) ? fmtTime(Math.abs(d)) : fmtVal(m, Math.abs(d));
  const dir = isTime(m) ? (d < 0 ? 'faster' : 'slower') : '';
  return { arrow: dir ? `${amt} ${dir}` : `${d < 0 ? '↓' : '↑'} ${amt}`, word: dir ? `${amt} ${dir}` : `${d < 0 ? 'down' : 'up'} ${amt}`, cl: good ? 'up' : 'dn' };
}
function toGo(m, v) {
  if (m.target == null) return null;
  const t = +m.target;
  if (m.better === 'down' ? +v <= t : +v >= t) return `Target ${fmtVal(m, t)} met`;
  return `${isTime(m) ? fmtTime(Math.abs(t - v)) : fmtVal(m, Math.abs(t - v))} to go to ${fmtVal(m, t)}`;
}
const unitWord = m => isTime(m) ? 'time' : m.unit || '';
function spark(m) {
  const vs = [+m.baseline, ...D.entries.filter(e => e.metric_id === m.id).map(e => +e.value)].slice(-12);
  if (vs.length < 2) return '';
  const lo = Math.min(...vs), hi = Math.max(...vs), W = 56, H = 20, n = vs.length - 1;
  const xy = vs.map((v, i) => [i * (W - 4) / n + 2, hi === lo ? H / 2 : 3 + (hi - v) / (hi - lo) * (H - 6)].map(k => k.toFixed(1)));
  const [lx, ly] = xy[n];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xy.join(' ')}"/><circle cx="${lx}" cy="${ly}" r="2.2"/></svg>`;
}
window.previewMetric = id => {
  const m = metricState(D.metrics.find(x => x.id === id)), raw = $('#log-' + id).value, v = parseVal(m, raw), out = $('#prev-' + id);
  if (!out) return;
  if (!raw.trim() || !Number.isFinite(v)) { out.innerHTML = `For today, ${niceDate(today())} · now ${fmtVal(m, m.current)}`; return; }
  const d = metricDelta(m, m.current, v), g = toGo(m, v);
  out.innerHTML = `<span class="${d.cl}">${d.arrow}</span> on ${fmtVal(m, m.current)}${better(m, v, m.best) ? ' · new best' : ''}${g ? ' · ' + g : ''}`;
};
window.saveMetric = (id, ev) => {
  if (ev) ev.preventDefault();
  const m = D.metrics.find(x => x.id === id), raw = $('#log-' + id).value, v = parseVal(m, raw);
  if (!Number.isFinite(v) || v < 0) { toast(isTime(m) ? 'Type a time like 27:45' : 'Type a number'); return; }
  run(async () => {
    const was = metricState(m), prevBest = was.best;
    const r = await sb.from('metric_entries').insert({ user_id: user.id, metric_id: id, day: today(), value: v }).select().single();
    if (r.error) throw r.error;
    D.entries.push(r.data); V.logging = null;
    const g = toGo(m, v);
    checkTier(); checkBadges();
    if (better(m, v, prevBest)) { await addXP(XP.pb); celebrate('New best!', `${esc(m.name)}: ${fmtVal(m, v)}, ${metricDelta(m, prevBest, v).word} on your previous best of ${fmtVal(m, prevBest)}.${g ? `<br>${g}.` : ''}<br>+${XP.pb} XP`); }
    else toast(`${m.name} logged: ${fmtVal(m, v)}, ${metricDelta(m, was.current, v).word}${g ? ' · ' + g : ''}`);
  });
};

/* ---------- plans and coach ---------- */
window.usePlan = id => run(async () => {
  const p = D.plans.find(x => x.id === id), box = $('#ph-' + id), want = !!(box && box.checked);
  const old = D.plans.filter(x => x.week_start === p.week_start && x.status === 'accepted');
  for (const o of old) { const r = await sb.from('plans').update({ status: 'dismissed' }).eq('id', o.id); if (r.error) throw r.error; o.status = 'dismissed'; }
  const r = await sb.from('plans').update({ status: 'accepted' }).eq('id', id); if (r.error) throw r.error;
  p.status = 'accepted';
  const added = [];
  if (want) for (const hc of planAdds(p)) if (!D.habits.some(h => h.name === hc.add && !h.active_to)) { if (await insertHabit(hc.add, hc.icon || '✨', p.week_start) !== false) added.push(hc.add); }
  V.draft = null;
  const td = p.week_start === weekStart(today()) ? p.days[dowKey(today())] || 'Rest' : null;
  toast(`Plan set${td ? `. Today: ${td}` : ` for the week of ${niceDate(p.week_start)}`}${added.map(h => `. Habit added: ${h}`).join('')}`);
});
window.editPlan = (ws, fromId) => {
  const src = (fromId && D.plans.find(x => x.id === fromId)) || planFor(ws) || { days: {} };
  const opts = v => ['Rest', ...SESSIONS].map(s => `<option ${v === s ? 'selected' : ''}>${s}</option>`).join('');
  openModal(`<h2>Plan for the week of ${niceDate(ws)}</h2><p class="muted">Pick a session or Rest for each day. Aim for ${weeklyGoal()} sessions.</p>
    <form onsubmit="savePlan(event,'${ws}')" class="pform">${DOW.map((k, i) => { const d = addDays(ws, i); return `<label class="prow${d === today() ? ' ptoday' : ''}"><span><b>${DAYFULL[i]}</b>${+d.slice(8)} ${niceDate(d).slice(-3)}${d === today() ? ' · today' : ''}</span><select name="${k}">${opts(src.days[k] || (i < weeklyGoal() ? 'Gym' : 'Rest'))}</select></label>`; }).join('')}
    <button class="wide">Save plan</button></form>`);
};
window.savePlan = (ev, ws) => {
  ev.preventDefault();
  const f = new FormData(ev.target), days = Object.fromEntries(DOW.map(k => [k, f.get(k)]));
  closeModal();
  run(async () => {
    for (const o of D.plans.filter(x => x.week_start === ws && x.status !== 'dismissed')) { const r = await sb.from('plans').update({ status: 'dismissed' }).eq('id', o.id); if (r.error) throw r.error; o.status = 'dismissed'; }
    const r = await sb.from('plans').insert({ user_id: user.id, week_start: ws, days, status: 'accepted', source: 'person' }).select().single();
    if (r.error) throw r.error;
    D.plans.unshift(r.data); V.draft = null; toast('Plan saved');
  });
};

/* ---------- settings ---------- */
async function insertHabit(name, icon, from = today()) {
  if (!slotInfo().free) { toast(`All ${slotInfo().slots} habit slots are full. Earn the next: every habit on ${SLOT_DAYS} days in a week.`); return false; }
  const r = await sb.from('habits').insert({ user_id: user.id, name, icon, sort_order: D.habits.length, active_from: from }).select().single();
  if (r.error) throw r.error; D.habits.push(r.data);
  return true;
}
window.addHabit = ev => { ev.preventDefault(); const f = new FormData(ev.target), name = String(f.get('name')).trim(); if (!name) return; run(async () => { await insertHabit(name, f.get('icon') || '✅'); settings(); }); };
window.dropHabit = id => run(async () => {
  const r = await sb.from('habits').update({ active_to: today() }).eq('id', id); if (r.error) throw r.error;
  D.habits.find(h => h.id === id).active_to = today(); settings();
});
const addMetricRow = async (m, f) => {
  const base = parseVal(m, f.get('baseline')), tv = String(f.get('target')).trim(), tgt = tv ? parseVal(m, tv) : null;
  if (!Number.isFinite(base)) return;
  const r = await sb.from('metrics').insert({ user_id: user.id, ...m, baseline: base, target: Number.isFinite(tgt) ? tgt : null }).select().single();
  if (r.error) throw r.error; D.metrics.push(r.data);
};
window.addMetric = ev => {
  ev.preventDefault();
  const f = new FormData(ev.target), m = { name: String(f.get('name')).trim(), unit: String(f.get('unit')).trim(), better: f.get('better') };
  if (!m.name || !Number.isFinite(parseVal(m, f.get('baseline')))) { toast('Give it a name and a starting value'); return; }
  const bad = targetProblem(m, f); if (bad) { toast(bad); return; }
  run(async () => { await addMetricRow(m, f); settings(); });
};
// A target must be a valid number on the better side of the start, or it would never score.
function targetProblem(m, f) {
  const tv = String(f.get('target') || '').trim(); if (!tv) return null;
  const t = parseVal(m, tv), b = parseVal(m, f.get('baseline'));
  if (!Number.isFinite(t)) return isTime(m) ? 'Type the target like 27:45' : 'The target needs to be a number';
  if (m.better === 'down' ? !(t < b) : !(t > b)) return `With ${m.better === 'down' ? 'lower' : 'higher'} is better, the target has to be ${m.better === 'down' ? 'below' : 'above'} the starting value`;
  return null;
}
const rawVal = (m, v) => v == null || !Number.isFinite(+v) ? '' : isTime(m) ? fmtTime(+v) : String(Math.round(+v * 100) / 100);
window.editMetric = (id, focus) => {
  V.editMetric = id; settings();
  const f = id && $(`#medit-${id}`); if (!f) return;
  f.scrollIntoView({ block: 'center' }); (f[focus] || f.name).focus();
};
window.saveMetricEdit = (ev, id) => {
  ev.preventDefault();
  const f = new FormData(ev.target), m = { name: String(f.get('name')).trim(), unit: String(f.get('unit')).trim(), better: f.get('better') };
  const base = parseVal(m, f.get('baseline'));
  if (!m.name || !Number.isFinite(base)) { toast('Give it a name and a starting value'); return; }
  const bad = targetProblem(m, f); if (bad) { toast(bad); return; }
  const tv = String(f.get('target')).trim(), patch = { ...m, baseline: base, target: tv ? parseVal(m, tv) : null };
  run(async () => {
    const r = await sb.from('metrics').update(patch).eq('id', id); if (r.error) throw r.error;
    Object.assign(D.metrics.find(x => x.id === id), patch); V.editMetric = null; settings(); toast('Saved');
  });
};
window.dropMetric = id => run(async () => {
  const r = await sb.from('metrics').update({ active: false }).eq('id', id); if (r.error) throw r.error;
  D.metrics.find(m => m.id === id).active = false; settings();
});
window.saveProfile = ev => {
  ev.preventDefault();
  const f = new FormData(ev.target), patch = { display_name: String(f.get('name')).trim(), weekly_goal: clamp(+f.get('goal') || 4, 1, 7), updated_at: new Date().toISOString() };
  run(async () => { const r = await sb.from('profiles').update(patch).eq('user_id', user.id); if (r.error) throw r.error; Object.assign(D.profile, patch); closeModal(); toast('Saved'); });
};
window.signOut = async () => { await dropPushSub().catch(() => {}); await sb.auth.signOut(); location.reload(); };
const metricFields = (m = {}) => { const v = x => x == null || x === '' ? '' : ` value="${esc(x)}"`, lab = (t, html) => m.id ? `<label>${t}${html}</label>` : html; return `${lab('Name', `<input name="name" placeholder="Name, e.g. Body weight" required${v(m.name)}>`)}
  <div class="row">${lab('Unit', `<input name="unit" placeholder="Unit: kg, reps, time…"${v(m.unit)}>`)}${lab('Which way', `<select name="better" aria-label="Which way is better"><option value="up">Higher is better</option><option value="down"${m.better === 'down' ? ' selected' : ''}>Lower is better</option></select>`)}</div>
  <div class="row">${lab('Start', `<input name="baseline" placeholder="Starting value" required inputmode="decimal"${v(m.id ? rawVal(m, m.baseline) : '')}>`)}${lab('Target', `<input name="target" placeholder="Target (optional)" inputmode="decimal"${v(m.id ? rawVal(m, m.target) : '')}>`)}</div>`; };
window.settings = () => {
  if (V.editMetric && !D.metrics.some(m => m.id === V.editMetric && m.active)) V.editMetric = null;
  const hs = activeHabits(), ms = D.metrics.filter(m => m.active);
  openModal(`<h2>Settings</h2>
    <form class="panel" onsubmit="saveProfile(event)"><h3>You</h3>
      <label>Name<input name="name" value="${esc(D.profile.display_name)}" placeholder="Athlete"></label>
      <label>Training sessions per week<input name="goal" type="number" min="1" max="7" value="${weeklyGoal()}"></label>
      <button class="wide">Save</button></form>
    <div class="panel"><h3>Look</h3><div class="seg2">${['light', 'dark'].map(t => `<button type="button" class="ghost sm${theme() === t ? ' on' : ''}" aria-pressed="${theme() === t}" onclick="setTheme('${t}')">${t === 'light' ? '☀️ Light' : '🌙 Dark'}</button>`).join('')}</div></div>
    ${pushBox()}
    <div class="panel"><h3>Habits <small>${Math.min(hs.length, slotInfo().slots)} of ${slotInfo().slots} slots</small></h3>${hs.map(h => `<div class="srow"><span>${esc(h.icon)} ${esc(h.name)}</span><button type="button" class="link" onclick="dropHabit('${h.id}')">Stop tracking</button></div>`).join('') || '<p class="muted">No habits yet.</p>'}
      ${slotInfo().free ? `<form onsubmit="addHabit(event)" class="row"><input name="icon" placeholder="✅" maxlength="4" style="max-width:64px"><input name="name" placeholder="New habit" required><button class="sm">Add</button></form>
      <div class="chips">${HABIT_IDEAS.filter(([n]) => !hs.some(h => h.name === n)).map(([n, i]) => `<button type="button" class="chip" onclick="run(async()=>{await insertHabit('${n}','${i}');settings();})">${i} ${n}</button>`).join('')}</div>`
        : `<p class="muted">All slots full. Earn slot ${slotInfo().slots + 1} by doing every habit on ${SLOT_DAYS} days in a week${slotInfo().max ? '' : ''}. Or stop tracking one to swap it.</p>`}</div>
    <div class="panel"><h3>What you're improving</h3>${ms.map(m => V.editMetric === m.id ? `<form class="medit" id="medit-${m.id}" onsubmit="saveMetricEdit(event,'${m.id}')">${metricFields(m)}<p class="muted">Leave Target empty to have none. Your logged numbers stay as they are.</p><div class="row"><button class="sm">Save</button><button type="button" class="ghost sm" onclick="editMetric(null)">Cancel</button></div></form>`
      : `<div class="srow"><span>${esc(m.name)} <small class="muted">start ${fmtVal(m, m.baseline)}${m.target != null ? ' · target ' + fmtVal(m, m.target) : ' · no target'}</small></span><span class="sact2"><button type="button" class="link" onclick="editMetric('${m.id}')">Edit</button><button type="button" class="link" onclick="dropMetric('${m.id}')">Stop tracking</button></span></div>`).join('') || '<p class="muted">Nothing yet.</p>'}
      <form onsubmit="addMetric(event)">${metricFields()}<button class="wide ghost">Add</button></form><p class="muted">Times: type them like 27:45, with unit "time".</p></div>
    ${canRoutines() ? '<div class="panel"><h3>Routines</h3><p class="muted">Saved workouts you start with one tap.</p><button type="button" class="wide ghost" onclick="closeModal();rt.open(rtList().length?\'list\':\'split\')">Open routines</button></div>' : ''}
    <div class="panel"><h3>Bring over old data</h3><p class="muted">Copy your check-ins, habits, metrics and XP from the old version of Fit Quest.</p>
      ${v4Box()}</div>
    <p class="muted">Signed in as ${esc(user.email)}. <button type="button" class="link" onclick="signOut()">Sign out</button></p>
    <p class="muted small">Exercise data by <a href="https://movekit.com" target="_blank" rel="noopener">MoveKit</a>, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, adapted.</p>`);
};

/* ---------- morning reminder: web push from the coach, tapping it opens Today ---------- */
const VAPID_PUBLIC = 'BDcXSMAHwFC37BpN551DRAizYk5LXCDnSmIh_l7xdNdJNAclCsRXgfD9LeBcdeWUh4Wgn6pWVbGwH9jmCGpwqho'; // public half; the private half is a Supabase secret
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !location.search.includes('nosw');
async function checkPush() { // V.push: on | off | denied | install (iPhone, not opened from the Home Screen) | none
  let st = 'none';
  if (V.pushReady === undefined) { const r = await sb.from('push_subscriptions').select('endpoint').limit(1); V.pushReady = !r.error; } // hidden until the v5.4 SQL has run
  if (!V.pushReady) st = 'none';
  else if (pushSupported()) {
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null), sub = reg && await reg.pushManager.getSubscription().catch(() => null);
    st = sub ? 'on' : Notification.permission === 'denied' ? 'denied' : 'off';
  } else if (isIOS && !standalone()) st = 'install';
  if (st !== V.push) { V.push = st; if ($('#app .today')) paint(); }
}
const b64uBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
window.pushOn = () => run(async () => {
  const perm = await Notification.requestPermission(); // first await, so it still counts as the tap
  if (perm !== 'granted') { V.push = perm === 'denied' ? 'denied' : 'off'; toast(perm === 'denied' ? 'Notifications are blocked for Fit Quest. Allow them in your browser or phone settings.' : 'No problem. You can turn reminders on in Settings.'); return; }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(VAPID_PUBLIC) });
  const j = sub.toJSON();
  const r = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, user_id: user.id, p256dh: j.keys.p256dh, auth: j.keys.auth, device: navigator.userAgent.slice(0, 200) });
  if (r.error) { await sub.unsubscribe(); throw r.error; }
  V.push = 'on'; localStorage.setItem('fq-push-ask', 'done');
  toast("Reminders on. Your coach's note arrives here each morning.");
  if ($('.sheet .pushbox')) settings();
});
async function dropPushSub() {
  const reg = pushSupported() && await navigator.serviceWorker.getRegistration().catch(() => null), sub = reg && await reg.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}
window.pushOff = () => run(async () => { await dropPushSub(); V.push = 'off'; toast('Reminders off on this device'); settings(); });
window.pushLater = () => { localStorage.setItem('fq-push-ask', 'later:' + today()); paint(); };
function pushAsk() { // one line under the coach note until it is on, or put off for a week
  const later = (localStorage.getItem('fq-push-ask') || '').split(':');
  if (later[0] === 'done' || (later[0] === 'later' && later[1] > addDays(today(), -7))) return '';
  if (V.push === 'off') return `<div class="pushask"><span>🔔 Get this note as a notification each morning. Tap it and you're straight into today.</span><button type="button" class="sm" onclick="pushOn()">Turn on</button><button type="button" class="link" onclick="pushLater()">Not now</button></div>`;
  if (V.push === 'install') return `<div class="pushask"><span>🔔 Want this note as a morning notification? Add Fit Quest to your Home Screen: tap Share, then <b>Add to Home Screen</b>, and open it from there.</span><button type="button" class="link" onclick="pushLater()">Not now</button></div>`;
  return '';
}
function pushBox() {
  const body = {
    on: '<p>On for this device. Your coach\'s morning note arrives as a notification; tap it to open Today.</p><button type="button" class="wide ghost" onclick="pushOff()">Turn off on this device</button>',
    off: '<p class="muted">Get your coach\'s morning note as a notification on this device. Tap it to open Today.</p><button type="button" class="wide" onclick="pushOn()">Turn on reminders</button>',
    denied: '<p class="muted">Notifications are blocked for Fit Quest on this device. Allow them in your browser or phone settings, then come back here.</p>',
    install: '<p class="muted">On iPhone, reminders work once Fit Quest is on your Home Screen. In Safari tap Share, then <b>Add to Home Screen</b>. Open it from there and turn reminders on.</p>',
    none: V.pushReady === false ? '<p class="muted">Coming soon.</p>' : '<p class="muted">This browser can\'t show reminders.</p>',
  }[V.push || 'none'];
  return `<div class="panel pushbox"><h3>Morning reminder</h3>${body}</div>`;
}

const theme = () => document.documentElement.dataset.theme || 'light';
window.setTheme = t => { localStorage.setItem('fq-theme', t); document.documentElement.dataset.theme = t; document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#0b0d14' : '#f3f5fa'; settings(); };

/* ---------- modal + celebrate ---------- */
function openModal(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" tabindex="-1"><button type="button" class="x" onclick="closeModal()" aria-label="Close">✕</button>${html}</div>`; m.hidden = false; m.firstChild.focus(); m.onclick = e => { if (e.target === m) closeModal(); }; }
window.closeModal = () => { V.editMetric = null; $('#modal').hidden = true; $('#modal').innerHTML = ''; $('#modal').classList.remove('party', 'wks', 'wsum', 'wpick'); V.dayOpen = null; };
function celebrate(title, sub) { openModal(`<div class="center celebrate"><div class="burst" aria-hidden="true">🏆</div><h2 class="cel">${title}</h2><p>${sub}</p><button type="button" class="wide" onclick="closeModal()">Nice</button></div>`); $('#modal').classList.add('party'); }
// A short full-screen moment that clears itself. Taps pass through it, so quick ticking is never blocked. Screen readers get it as a status message.
function winBurst(title, sub, cls = '') {
  if (document.querySelector('.wb')) { (V.wins = V.wins || []).push([title, sub, cls]); return; } // one at a time
  const w = document.createElement('div'); w.className = `wb ${cls}`; w.setAttribute('role', 'status');
  w.innerHTML = `<div class="wb-in"><div class="wb-fx" aria-hidden="true">${'<i></i>'.repeat(14)}</div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>`;
  const done = () => { if (!w.isConnected) return; w.remove(); const nx = (V.wins || []).shift(); if (nx) winBurst(...nx); };
  document.body.appendChild(w); setTimeout(done, 2200);
}
window.winBurst = winBurst;

/* ---------- charts ---------- */
function lineChart(pts, { color = '#ffb020', max = 100, fmt = v => v, W = 1200 } = {}) {
  if (!pts.length) return '';
  const H = 170, pl = 34, pr = 10, pt = 12, pb = 20;
  const x = i => pl + (pts.length === 1 ? (W - pl - pr) / 2 : i * (W - pl - pr) / (pts.length - 1));
  const y = v => pt + (1 - v / max) * (H - pt - pb);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const grid = [0, 50, 100].map(v => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${pl - 6}" y="${y(v) + 4}" class="gt" text-anchor="end">${fmt(v)}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${grid}
    <polygon points="${x(0)},${y(0)} ${line} ${x(pts.length - 1)},${y(0)}" fill="${color}" opacity=".12"/>
    <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="3" fill="${color}"><title>${p.d}: ${fmt(p.y)}</title></circle>`).join('')}</svg>`;
}

/* ---------- views ---------- */
function header() {
  const L = levelInfo(D.profile.xp), name = D.profile.display_name || 'Athlete', si = streakInfo();
  return `<header class="top">
    <div class="brand">FIT<span>QUEST</span></div>
    <div class="av" aria-hidden="true">${esc(name[0].toUpperCase())}</div>
    <div class="who"><b>${esc(name)}</b><small>Level ${L.level} · ${stageName(L.level)}</small></div>
    <div class="hstat" title="${si.shield === 'ready' ? 'Shield ready: one missed day this week won\'t break your streak.' : 'Shield used this week: the next miss breaks your streak.'}"><b>🔥${si.days}</b><small>day streak <span class="shield ${si.shield}" aria-label="${si.shield === 'ready' ? 'shield ready' : 'shield used'}">🛡</span></small></div>
    <div class="hstat wide-only"><b>${weekStreak()}</b><small>week streak</small></div>
    <div class="hstat wide-only"><b>${sessionsThisWeek()}/${weeklyGoal()}</b><small>sessions this week</small></div>
    <div class="xp"><b>LV ${L.level}</b> · ${D.profile.xp.toLocaleString('en-GB')} XP<div class="bar"><i style="width:${L.pct}%"></i></div><small>${L.toNext} XP to level ${L.level + 1}</small></div>
    <button type="button" class="ghost sm set" onclick="settings()" aria-label="Settings">⚙<span> Settings</span></button>
  </header>`;
}
function coachNote() {
  const n = D.notes.find(x => x.kind === 'morning' && x.day >= addDays(today(), -1));
  if (!n) return `<section class="panel coach"><h3>From your coach</h3><p class="muted">Your coach starts soon. Each morning a short note about your day will land here.</p>${pushAsk()}</section>`;
  return `<section class="panel coach"><h3>From your coach <small>${niceDate(n.day)}</small></h3>${n.body.split(/\n{2,}/).map(p => `<p>${esc(p)}</p>`).join('')}<div class="tag">Written by Claude from your last 7 days</div>${coachPlanLink()}${pushAsk()}</section>`;
}
function coachPlanLink() { // the coach's plan sits in Weekly recap, often below the fold: point to it from the note
  const ws = weekStart(today()), sug = !planFor(ws) && D.plans.find(p => p.status === 'suggested' && p.week_start === ws);
  return sug ? `<button type="button" class="link" onclick="seePlan('${sug.id}')">See this week's plan from your coach</button>` : '';
}
window.seePlan = id => { const b = $('#use-' + id); if (!b) return; b.closest('section').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); b.focus({ preventScroll: true }); };
const DAY3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function suggestedOn(day) { const ws = weekStart(day), p = !planFor(ws) && planFor(ws, 'suggested'); return p ? p.days[dowKey(day)] || 'Rest' : null; }
function todayBlock() {
  const t = draft(), acc = plannedOn(today()), sug = acc ? null : suggestedOn(today()), planned = acc || sug, saved = D.checkins[today()], g = (saved && saved.xp_granted) || {};
  const pl = planned && planned !== 'Rest' ? planned : null, sess = t.session || pl, done = t.status === 'trained', rest = t.status === 'rest';
  const rout = routineOnCard(sess, planned);
  const title = rout ? done ? `${rout.name} done` : rout.name : rest ? 'Rest day' : done ? `${sess || 'Training'} done` : sess || (planned === 'Rest' ? (sug ? 'Rest day' : 'Planned rest day') : 'Train today?');
  const sub = t.status ? (done && workoutSummary(today())) || 'Counts toward your week' : rout ? `${W ? 'In progress' : 'Next up'} · ${rtSub(rout)}` : t.session && t.session !== pl ? 'Swapped · tap Done when trained' : `${acc ? 'Planned' : sug ? 'Coach suggests' : 'No plan yet'} · aim for ${weeklyGoal()} a week`;
  const hs = activeHabits(), on = id => t.habits.has(id);
  const xpToday = (g.checkin ? XP.checkin : 0) + (g.session ? XP.session : 0) + (g.habits || []).length * XP.habit;
  const status = V.pending ? '<span class="spin" aria-hidden="true"></span><span>Saving…</span>' : g.checkin ? `<span class="ok" aria-hidden="true">✓</span><span>Saved${xpToday ? ` · <b>+${xpToday} XP</b> today` : ''}</span>` : '<span>Tap what you did today. It saves as you go.</span>';
  return `<section class="panel today"><h3>Today <small>${niceDate(today())}</small></h3>
    <div class="item plan${rest ? ' resting' : ''}${rout ? ` rt ${rtColour(rout)}` : ''}"><div class="mark" aria-hidden="true">${rest ? '☾' : rout ? rtArt(rout) : sess === 'Gym' || !sess ? WK_ICON.bell : SESSION_ICON[sess]}</div><div class="t"><b>${esc(title)}</b><small>${sub}</small></div>
      ${workoutButton(sess, planned)}
      <div class="acts"><button type="button" class="pill" data-k="swap" onclick="swapSession()">Swap</button><button type="button" class="pill ${rest ? 'on' : ''}" data-k="rest" onclick="setStatus('rest')" aria-pressed="${rest}"${done ? ' disabled' : ''}>Rest day</button><button type="button" class="pill do ${done ? 'on' : ''}" data-k="done" onclick="setStatus('trained')" aria-pressed="${done}"${rest ? ' disabled' : ''}>${done ? '✓ Done' : 'Mark done'}</button></div></div>
    ${routineTiles(sess, planned)}
    <div class="hbox">
    ${hs.map(h => `<button type="button" class="item" data-k="h:${h.id}" onclick="toggleHabit('${h.id}')" aria-pressed="${on(h.id)}"><div class="ic">${esc(h.icon)}</div><div class="t">${esc(h.name)}</div><span class="tick ${on(h.id) ? 'on' : ''}" aria-hidden="true">✓</span></button>`).join('')}
    ${hs.length ? '' : `<div class="empty"><p><b>Add a daily habit</b>Tap one to start ticking it off here. <button type="button" class="link" onclick="openSettingsAt('habit')">Write your own</button></p><div class="chips">${HABIT_IDEAS.slice(0, 4).map(([n, i]) => `<button type="button" class="chip" onclick="quickHabit('${n}','${i}')">+ ${i} ${n}</button>`).join('')}</div></div>`}
    ${hs.length ? slotLine() : ''}
    <p class="tstatus${g.checkin && !V.pending ? ' done' : ''}" id="tstatus" role="status">${status}</p></div></section>`;
}
function slotLine() {
  const si = slotInfo();
  if (si.max) return '';
  const pct = Math.round(Math.min(si.week, SLOT_DAYS) / SLOT_DAYS * 100);
  const msg = si.week >= SLOT_DAYS ? `<b>Slot ${si.slots + 1} unlocks Monday.</b> You hit every habit on ${si.week} days this week.`
    : si.free ? `${si.free} free habit slot${si.free > 1 ? 's' : ''}. <button type="button" class="link" onclick="openSettingsAt('habit')">Add a habit</button>`
    : `<b>Slot ${si.slots + 1}:</b> every habit on ${SLOT_DAYS} days this week · ${si.week}/${SLOT_DAYS}`;
  return `<div class="slots"><span class="lock" aria-hidden="true">${si.week >= SLOT_DAYS ? '🔓' : '🔒'}</span><span>${msg}</span>${si.free && si.week < SLOT_DAYS ? '' : `<div class="bar gbar"><i style="width:${pct}%"></i></div>`}</div>`;
}
const DAYFULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const planAdds = pl => (pl.habit_changes || []).filter(h => h.add && !D.habits.some(x => x.name === h.add && !x.active_to));
function planActions(pl) { // accept a suggested plan: any habit it adds is opt-in, off by default
  return `${planAdds(pl).map(h => `<label class="optin"><input type="checkbox" id="ph-${pl.id}"><span>Also add a daily habit: ${esc(h.icon || '✨')} ${esc(h.add)}</span></label>`).slice(0, 1).join('')}
    <div class="row"><button type="button" id="use-${pl.id}" onclick="usePlan('${pl.id}')">Use this plan</button><button type="button" class="ghost" onclick="editPlan('${pl.week_start}','${pl.id}')">Change plan</button></div>`;
}
function weekPace(plan) { // headline answer to "how is my week going"
  const ws = weekStart(today()), goal = weeklyGoal(), done = sessionsThisWeek(), need = goal - done;
  const from = answered(D.checkins[today()]) ? addDays(today(), 1) : today();
  let left = 0, planned = 0;
  for (let i = 0; i < 7; i++) { const d = addDays(ws, i); if (d < from) continue; left++; const s = plan && plan.days[DOW[i]]; if (s && s !== 'Rest') planned++; }
  const pace = need <= 0 ? 'goal hit' : need > left ? `behind · ${left} day${left === 1 ? '' : 's'} left` : plan ? (planned >= need ? 'on track' : `plan is ${need - planned} short`) : `${need} to go in ${left} day${left === 1 ? '' : 's'}`;
  return `<p class="pace"><b>${done} of ${goal} sessions</b> · ${pace}</p>`;
}
function weekBlock() {
  const ws = weekStart(today()), cls = classify(ws, today()), p = planFor(ws), sp = !p && planFor(ws, 'suggested');
  const days = DOW.map((k, i) => { // days so far, then the accepted plan or the coach's pending suggestion (dashed)
    const d = addDays(ws, i), c = cls[d] || {}, r = D.checkins[d], plan = p ? p.days[k] || 'Rest' : sp ? sp.days[k] || 'Rest' : null;
    let cl = '', mark = '·', label = plan || '';
    if (d < today() || (d === today() && answered(r))) {
      if (c.trained) { cl = 'done'; mark = '✓'; label = (r && r.session_type) || 'Trained'; }
      else if (c.rest) { cl = 'rest'; mark = '☾'; label = 'Rest'; }
      else if (c.miss) { cl = 'miss'; mark = '✕'; label = 'Missed'; }
      else if (c.before) { cl = 'before'; mark = ''; label = ''; }
    } else { if (plan === 'Rest') { cl = 'rest planned'; mark = '☾'; } else if (plan) mark = SESSION_ICON[plan] || '•'; if (sp) cl += ' sug'; }
    if (d === today()) cl += ' today';
    const inner = `${d === today() ? 'Today' : DAY3[i]}<b>${mark}</b><span>${esc(label)}</span>`;
    return editableDay(d) ? `<button type="button" class="day fix ${cl}" onclick="openDay('${d}')" aria-label="${DAYFULL[i]}: ${esc(label || 'not logged')}. Change">${inner}</button>` : `<div class="day ${cl}">${inner}</div>`;
  }).join('');
  const foot = sp ? '<p class="muted sugnote">Dashed days are your coach\'s suggestion. Use or change it in Weekly recap.</p>'
    : `<button type="button" class="link" onclick="editPlan('${ws}')">${p ? 'Change plan' : 'Plan this week'}</button>`;
  const fix = `<p class="muted fixnote">Forgot a day? Tap it to change it${today() === ws ? ', or <button type="button" class="link" onclick="openDay(\'' + addDays(today(), -1) + '\')">fix yesterday</button>' : ''}.</p>`;
  return `<section class="panel" id="week"><h3>This week <small>goal: ${weeklyGoal()} sessions · rest days count</small></h3>${goalAsk()}${weekPace(p)}<div class="week">${days}</div>${foot}${fix}</section>`;
}
const SESS_WORD = { Gym: 'gym session', Sport: 'sport session', Mobility: 'mobility session', Other: 'session' };
// What moved the score since 7 days ago: the part that moved most, with the facts behind it.
function scoreWhy(s, last) {
  const T = today(), parts = [];
  if (s.con != null && last.con != null) parts.push(['con', s.con, last.con, s.res == null ? 1 : 0.3]);
  if (s.res != null && last.res != null) parts.push(['res', s.res, last.res, s.con == null ? 1 : 0.7]);
  const [k, now, was] = parts.sort((a, b) => Math.abs((b[1] - b[2]) * b[3]) - Math.abs((a[1] - a[2]) * a[3]))[0] || [];
  if (!k || Math.round(now) === Math.round(was)) return s.res != null && last.res == null ? 'Results started: first number logged this week' : '';
  const head = `${k === 'con' ? 'Consistency' : 'Results'} ${Math.round(was)} → ${Math.round(now)}`;
  if (k === 'con') {
    const ws = addDays(weekStart(T), -7); let n = 0, hit = 0, slots = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i), r = D.checkins[d]; if (d < started()) continue;
      if (r && r.status === 'trained') n++;
      const done = (r && r.habit_ids) || [], hs = activeHabits(d); slots += hs.length; hit += hs.filter(h => done.includes(h.id)).length;
    }
    return `${head}: last week ${n} of ${weeklyGoal()} sessions${slots ? `, ${Math.round(hit / slots * 100)}% of habits ticked` : ''}`;
  }
  const ago = addDays(T, -7), ms = D.metrics.filter(m => m.active).map(m => [metricState(m), metricState(m, ago)]).filter(([a]) => a.scored);
  const ch = ([a, b]) => Math.abs(metricScore(a) - (b.scored ? metricScore(b) : 0)), [a, b] = ms.sort((x, y) => ch(y) - ch(x))[0] || [];
  if (!a) return head;
  return `${head}: ${esc(a.name)} ${b.scored ? `${fmtVal(a, b.current)} → ${fmtVal(a, a.current)}` : 'scored for the first time'}`;
}
// The single best next step. Only claims a points effect it has computed by re-scoring with that change.
function nextAction(s) {
  const T = today(), r = D.checkins[T], ids = (r && r.habit_ids) || [], plan = plannedOn(T) || suggestedOn(T);
  const sim = rec => { const had = T in D.checkins, old = D.checkins[T]; D.checkins[T] = { ...(r || {}), ...rec }; const v = scores(); if (had) D.checkins[T] = old; else delete D.checkins[T]; return v; };
  const gain = v => Math.round(v.con) - Math.round(s.con), opts = [];
  if (s.con != null) {
    const todo = activeHabits(T).filter(h => !ids.includes(h.id)).map(h => h.id), all = [...ids, ...todo];
    if (!answered(r) && plan && plan !== 'Rest') opts.push([`Do today's ${SESS_WORD[plan] || plan.toLowerCase()}${todo.length ? ', tick your habits' : ''} and save`, gain(sim({ status: 'trained', habit_ids: all }))]);
    else if (todo.length) opts.push([`Tick today's ${todo.length} habit${todo.length > 1 ? 's' : ''} and save`, gain(sim({ habit_ids: all }))]);
  }
  const best = opts.filter(o => o[1] >= 1)[0];
  if (best) return `${best[0]}: +${best[1]} consistency`;
  const ms = D.metrics.filter(m => m.active), last = m => D.entries.filter(e => e.metric_id === m.id).map(e => e.day).sort().pop();
  const fresh = ms.find(m => !last(m));
  if (fresh) return `Log your ${esc(fresh.name.toLowerCase())} to start scoring it`;
  const stale = ms.map(m => [m, last(m)]).filter(([, d]) => d < addDays(T, -7)).sort((a, b) => a[1] < b[1] ? -1 : 1)[0];
  if (stale) return `Log your ${esc(stale[0].name.toLowerCase())}: last logged ${Math.round((dateOf(T) - dateOf(stale[1])) / 864e5)} days ago`;
  return '';
}
function badgeRow() {
  const bs = badgeList(), got = bs.filter(b => b.got);
  return `<button type="button" class="badges" onclick="showBadges()" aria-label="Badges: ${got.length} of ${bs.length}. Show all"><span class="bicons" aria-hidden="true">${got.slice(-6).map(b => `<i title="${b.name}">${b.icon}</i>`).join('') || '<i>🔒</i>'}</span><small>${got.length} of ${bs.length} badges</small></button>`;
}
const TIERS = [[0, 'Bronze'], [50, 'Silver'], [70, 'Gold'], [85, 'Elite']];
const tierOf = v => TIERS.filter(([t]) => v >= t).pop();
function checkTier() { // a new, higher tier gets its own moment; the first time only remembers it
  const s = scores(); if (s.overall == null) return;
  const t = tierOf(Math.round(s.overall)), was = localStorage.getItem('fq-tier:' + user.id);
  localStorage.setItem('fq-tier:' + user.id, t[1]);
  if (was && TIERS.findIndex(x => x[1] === was) < TIERS.indexOf(t)) winBurst(`${t[1]} tier`, `Your rating hit ${Math.round(s.overall)}. Keep it there.`, 't-' + t[1].toLowerCase());
}
function scoreBlock() {
  const s = scores(), last = scores(addDays(today(), -7)), L = levelInfo(D.profile.xp), name = D.profile.display_name || 'Athlete';
  const dv = s.overall != null && last.overall != null ? Math.round(s.overall) - Math.round(last.overall) : null;
  const how = `<details class="how"><summary>How the rating works</summary><p class="muted">Your rating (OVR) is 70% Results and 30% Consistency. Tiers: Bronze under 50, Silver 50+, Gold 70+, Elite 85+.</p><p class="muted"><b>Results</b> scores each number you log. With a target: 50 where you started, 90 when you reach the target, up to 100 beyond it. Without a target it follows your % change (10% better is 73) and stops at 90. A number you haven't logged yet scores 0 until its first log.</p><p class="muted"><b>Consistency</b> is the last 4 weeks of training days, planned rest days and habit ticks. The rating can go down; XP never does.</p></details>`;
  const ovr = s.overall == null ? null : Math.round(s.overall), t = ovr == null ? null : tierOf(ovr), nx = ovr == null ? null : TIERS.find(([v]) => v > ovr);
  const ms = D.metrics.filter(m => m.active).map(m => metricState(m));
  const stats = [{ v: s.con, l: 'Consistency' }, ...ms.map(m => ({ v: m.scored ? metricScore(m) : 0, l: m.name, un: !m.scored }))].slice(0, 6);
  const why = dv ? scoreWhy(s, last) : '', next = ovr == null ? '' : nextAction(s);
  return `<section class="panel pcard ${t ? 't-' + t[1].toLowerCase() : 't-none'}">
    <div class="pc-head"><div class="ovr"><b>${ovr == null ? '–' : ovr}</b><small>OVR</small></div>
      <div class="pc-id">${t ? `<span class="tier">${t[1]}</span>` : '<span class="tier">Unrated</span>'}<b>${esc(name)}</b><small>Level ${L.level} · ${stageName(L.level)}</small></div>
      <div class="pc-dv">${dv == null ? '' : dv === 0 ? 'same as last week' : `${dv > 0 ? '▲' : '▼'} ${Math.abs(dv)} vs last week`}</div></div>
    ${ovr == null ? '<p class="pc-empty">Save today or log a number to get your rating.</p>' : nx ? `<div class="pc-next"><div class="bar"><i style="width:${Math.round((ovr - t[0]) / (nx[0] - t[0]) * 100)}%"></i></div><small><b>${nx[0] - ovr}</b> to ${nx[1]}</small></div>` : '<div class="pc-next"><small>Top tier</small></div>'}
    ${badgeRow()}
    <div class="pc-stats">${stats.map(st => `<div${st.un ? ' class="un"' : ''}><b>${st.v == null ? '–' : Math.round(st.v)}</b><small>${esc(st.l)}</small></div>`).join('')}</div>
    ${why || next ? `<ul class="sact">${why ? `<li><span>Why</span>${why}</li>` : ''}${next ? `<li class="nx"><span>Next</span>${next}</li>` : ''}</ul>` : ''}
    ${how}</section>`;
}
function metricsBlock() {
  const ms = D.metrics.filter(m => m.active).map(m => metricState(m));
  const rows = ms.map(m => {
    const tp = m.scored ? targetPct(m) : null, open = V.logging === m.id, d = metricDelta(m, m.baseline, m.current);
    const aim = m.better === 'down' ? 'lower is better' : 'higher is better', u = unitWord(m), g = toGo(m, m.current);
    return `<div class="m"><div><b>${esc(m.name)}</b><small${m.scored ? ` class="${d.cl}"` : ''}>${m.scored ? `${d.arrow} since start` : `Started at ${fmtVal(m, m.baseline)}`}</small></div>
      <div><b>${fmtVal(m, m.scored ? m.current : m.baseline)}</b><small>${!m.scored ? aim : better(m, m.best, m.current) ? `best ${fmtVal(m, m.best)}` : 'best so far'}</small></div>
      <div class="hb">${spark(m)}<div class="tg">${m.target == null ? `<small><button type="button" class="link" onclick="editMetric('${m.id}','target')">Set a target</button> · ${m.scored && metricScore(m) >= 89.5 ? 'needed to score above 90' : aim}</small>` : `${tp == null ? '' : `<div class="bar gbar"><i style="width:${clamp(Math.round(tp * 100), 0, 100)}%"></i></div>`}<small>${g} · <button type="button" class="link" onclick="editMetric('${m.id}','target')">Change</button></small>`}</div></div>
      <div class="s${m.scored ? '' : ' un'}" title="${m.scored ? `Score out of 100. ${tp != null ? '50 where you started, 90 at your target, up to 100 beyond it.' : 'Follows your % change from the start and stops at 90 until you set a target.'}` : 'Scores 0 until you log it for the first time.'}">${m.scored ? Math.round(metricScore(m)) : '0'}<small>${m.scored ? 'score' : 'log to score'}</small></div>
      <button type="button" class="pill"${open ? '' : ` title="Log a new ${esc(m.name.toLowerCase())}"`} onclick="logMetric('${m.id}')">${open ? 'Cancel' : `Log${u ? ' ' + esc(u) : ''}`}</button>
      ${open ? `<form class="logrow" onsubmit="saveMetric('${m.id}',event)"><label class="lin"><input id="log-${m.id}" aria-label="New ${esc(m.name.toLowerCase())}${u && !isTime(m) ? ' in ' + esc(u) : ''}" placeholder="${isTime(m) ? 'e.g. 27:45' : 'New value'}" inputmode="${isTime(m) ? 'numeric' : 'decimal'}" autocomplete="off" oninput="previewMetric('${m.id}')">${u && !isTime(m) ? `<span>${esc(u)}</span>` : ''}</label><button class="sm">Save</button><small class="prev" id="prev-${m.id}" aria-live="polite">For today, ${niceDate(today())} · now ${fmtVal(m, m.current)}</small></form>` : ''}</div>`;
  }).join('');
  return `<section class="panel"><h3>What you're improving <small>log a new number anytime</small></h3>${rows || `<div class="empty"><p><b>Pick one number to improve</b>It drives 70% of your score. You set the starting value next.</p><div class="chips">${METRIC_IDEAS.slice(0, 4).map((m, k) => `<button type="button" class="chip" onclick="openSettingsAt('metric',${k})">+ ${m.icon} ${m.name}</button>`).join('')}</div></div>`}</section>`;
}
function planWeek(pl) {
  return `<div class="week pweek">${DOW.map((k, i) => { const s = pl.days[k] || 'Rest', d = addDays(pl.week_start, i); return `<div class="day${s === 'Rest' ? ' rest planned' : ''}${d < today() ? ' past' : d === today() ? ' today' : ''}">${d === today() ? 'Today' : DAY3[i]}<b>${s === 'Rest' ? '☾' : SESSION_ICON[s] || '•'}</b><span>${esc(s)}</span></div>`; }).join('')}</div>`;
}
const pendingPlan = () => D.plans.find(p => p.status === 'suggested' && p.week_start >= weekStart(today()) && !(p.week_start === weekStart(today()) && planFor(p.week_start)));
function recapBlock() {
  const n = D.notes.find(x => x.kind === 'recap' && x.day >= addDays(today(), -7)), ws = weekStart(today());
  const sug = pendingPlan();
  const pl = sug || D.plans.find(p => p.status === 'accepted' && p.source === 'coach' && p.week_start >= ws);
  if (!n && !pl) return '';
  const planLine = !pl ? '' : sug ? `<h4 class="ph">Coach's plan for ${pl.week_start === ws ? 'this week' : 'the week of ' + niceDate(pl.week_start)}</h4>${planWeek(pl)}<p class="ptr">Nothing changes until you use it.</p>${planActions(sug)}`
    : `<h4 class="ph">Plan for ${pl.week_start === ws ? 'this week' : 'the week of ' + niceDate(pl.week_start)}</h4>${planWeek(pl)}
      ${(pl.habit_changes || []).filter(h => h.add && D.habits.some(x => x.name === h.add && !x.active_to)).map(h => `<p class="muted">Habit added: ${esc(h.icon || '✨')} ${esc(h.add)}</p>`).join('')}
      <div class="inuse"><b>✓ Plan in use.</b> It now drives Today and This week. <button type="button" class="link" onclick="editPlan('${pl.week_start}')">Change plan</button></div>`;
  return `<section class="panel recap"><h3>Weekly recap <small>${n ? niceDate(n.day) + ' · by your coach' : ''}</small></h3>${n ? n.body.split(/\n{2,}/).map(p => `<p>${esc(p)}</p>`).join('') : ''}${planLine}</section>`;
}
function habitGrid() {
  const T = today(), ph = innerWidth < 820, ym = viewedMonth(), [y, mo] = ym.split('-').map(Number), n = ph ? 7 : new Date(y, mo, 0).getDate();
  const days = [...Array(n)].map((_, i) => addDays(ph ? (V.gEnd < T ? V.gEnd : T) : ym + '-01', ph ? i - 6 : i)), first = days[0], last = days[n - 1];
  const hs = D.habits.filter(h => h.active_from <= last && (!h.active_to || h.active_to > first)), has = (d, h) => ((D.checkins[d] || {}).habit_ids || []).includes(h.id), tc = d => d === T ? 'is-today' : '';
  const label = ph ? `${+first.slice(8)} to ${niceDate(last).slice(4)}` : new Date(y, mo - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const top = `<section class="panel"><div class="hhead"><h3>Habits${ph ? '' : ' this month'}</h3><div class="hmonth"><button type="button" class="ghost sm" ${first > started() ? '' : 'disabled'} onclick="shiftMonth(-1)" aria-label="Earlier">‹</button><b>${label}</b><button type="button" class="ghost sm" ${last < T ? '' : 'disabled'} onclick="shiftMonth(1)" aria-label="Later">›</button></div></div>`;
  if (!hs.length) return `${top}<div class="empty"><p><b>Your month of habits shows up here</b>Each habit gets a row and every tick fills a day.</p><button type="button" class="ghost sm" onclick="openSettingsAt('habit')">+ Add a habit</button></div></section>`;
  const head = days.map(d => `<th class="${tc(d)} ${d > T ? 'is-future' : ''}"><span>${+d.slice(8)}</span><small>${'SMTWTFS'[dateOf(d).getDay()]}</small></th>`).join('');
  const rows = hs.map(h => `<tr><th class="hlabel" title="${esc(h.name)}"><span>${esc(h.icon)} ${esc(h.name)}</span></th>${days.map(d => `<td class="${tc(d)}"><input type="checkbox" aria-label="${esc(h.name)} on ${d}" ${has(d, h) ? 'checked' : ''} ${d > T || !habitActiveOn(h, d) || d < started() ? 'disabled' : ''} onchange="gridTick('${d}','${h.id}',this.checked)"></td>`).join('')}</tr>`).join('');
  const pts = [];
  const prog = days.map(d => {
    const act = hs.filter(h => habitActiveOn(h, d));
    if (d > T || d < started() || !act.length) return `<td></td>`;
    const pct = Math.round(act.filter(h => has(d, h)).length / act.length * 100);
    pts.push({ d, y: pct });
    return `<td class="${pct === 100 ? 'hi' : pct === 0 ? 'lo' : 'mid'} ${tc(d)}">${pct}%</td>`;
  }).join('');
  return `${top}<div class="hscroll"><table class="hgrid"><thead><tr><th class="hlabel">Habit</th>${head}</tr></thead><tbody>${rows}<tr class="prog"><th class="hlabel">Done</th>${prog}</tr></tbody></table></div>
    ${pts.length > 1 ? `<h3 class="sub">Daily completion</h3>${lineChart(pts, { color: '#2ee59d', fmt: v => v + '%', W: ph ? 420 : 1200 })}` : ''}</section>`;
}
const PHONE = 820, TABS = [['today', '✓', 'Today'], ['progress', '★', 'Progress'], ['history', '▦', 'History']];
function mainPage() {
  if (innerWidth >= PHONE) return `${header()}<main class="grid"><section>${todayBlock()}${coachNote()}${weekBlock()}</section><section>${cityBlock()}${scoreBlock()}${challengeBlock()}${metricsBlock()}${recapBlock()}</section></main><main class="full">${habitGrid()}</main>`;
  const tab = V.tab || 'today'; // phone: three tabs, so the 10-second check-in is all of the first screen
  const body = tab === 'progress' ? `${scoreBlock()}${challengeBlock()}${metricsBlock()}${recapBlock()}` : tab === 'history' ? habitGrid() : `${todayBlock()}${cityBlock()}${coachNote()}${weekBlock()}`;
  return `${header()}<main class="tabbed">${body}</main><nav class="tabs" aria-label="Sections">${TABS.map(([k, ic, l]) => `<button type="button" class="${k === tab ? 'on' : ''}" aria-current="${k === tab ? 'page' : 'false'}" onclick="setTab('${k}')"><span aria-hidden="true">${ic}</span>${l}</button>`).join('')}</nav>`;
}
window.setTab = t => { V.tab = t; render(); scrollTo(0, 0); };
let lastWide = innerWidth >= PHONE;
addEventListener('resize', () => { const w = innerWidth >= PHONE; if (w !== lastWide) { lastWide = w; if (D && user) render(); } });

/* ---------- sign-in and first setup ---------- */
function signInPage() {
  if (V.sentTo) return `<div class="auth panel"><div class="brand">FIT<span>QUEST</span></div><h2>Check your email</h2><p>We sent a sign-in code to <b>${esc(V.sentTo)}</b>. Type it here.</p>
    <form onsubmit="verifyCode(event)"><label>Code from the email<input name="code" class="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,12}" maxlength="12" required autofocus placeholder="123456"></label><button class="wide">Sign in</button></form>
    <p class="muted small">Or open the link in the email on this device.</p>
    <p><button type="button" class="link" onclick="V.sentTo=null;render()">Use a different email</button> · <button type="button" class="link" onclick="resendCode()">Send a new code</button></p></div>`;
  return `<div class="auth panel"><div class="brand">FIT<span>QUEST</span></div><h2>Get a little better every week</h2>
    <p class="muted">Track a few habits, the training days you plan, and the numbers you want to improve. Takes about ten seconds a day.</p>
    <form onsubmit="sendLink(event)"><label>Email<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label><button class="wide">Email me a sign-in code</button></form>
    <p class="muted small">No password. Your data is private to you.</p></div>`;
}
const sendCode = email => sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
window.sendLink = ev => {
  ev.preventDefault();
  const email = String(new FormData(ev.target).get('email')).trim();
  run(async () => { const r = await sendCode(email); if (r.error) throw r.error; V.sentTo = email; });
};
window.resendCode = () => run(async () => { const r = await sendCode(V.sentTo); if (r.error) throw r.error; toast('New code sent. Use the newest email.'); });
// The code works inside a home-screen app, where an emailed link would open in the browser instead.
window.verifyCode = async ev => {
  ev.preventDefault();
  if (V.busy) return; V.busy = true;
  const token = String(new FormData(ev.target).get('code')).replace(/\D/g, ''), btn = ev.target.querySelector('button');
  btn.disabled = true; btn.textContent = 'Checking…';
  const r = await sb.auth.verifyOtp({ email: V.sentTo, token, type: 'email' }).catch(e => ({ error: e }));
  V.busy = false;
  if (r.error) { btn.disabled = false; btn.textContent = 'Sign in'; toast(/expired|invalid/i.test(r.error.message || '') ? "That code didn't work. Check it, or send a new one." : 'Could not sign in. Check your connection and try again.'); return; }
  V.sentTo = null; // onAuthStateChange loads the data
};
const v4Box = () => `${v4Available() ? '<button type="button" class="wide ghost" onclick="importV4FromBrowser()">Bring over my data from this browser</button>' : ''}<label class="filebtn">Choose an exported file (.json)<input type="file" accept="application/json,.json" onchange="importV4FromFile(this.files[0])"></label>`;
const needsSetup = () => !D.habits.length && !D.metrics.length && !Object.keys(D.checkins).length;
let setupStep = 0;
const pick = (n, v, body, on) => `<label class="chip check"><input type="${n == 'habit' ? 'checkbox' : 'radio'}" name="${n}" value="${v}"${on ? ' checked' : ''}>${body}</label>`;
function setupPage() {
  setupStep = 0;
  const step = (k, h, body) => `<div data-step${k ? ' hidden' : ''}><h1 tabindex="-1">${h}</h1>${body}</div>`;
  return `<div class="setup"><div class="brand">FIT<span>QUEST</span></div>
<form onsubmit="finishSetup(event)" onchange="setupSync(event)">
<p class="steps"><i></i><i></i><span>Step 1 of 2</span></p>
${step(0, "Let's set you up", `<details class="how"${v4Available() ? ' open' : ''}><summary>Used Fit Quest before?</summary>${v4Box()}</details>
<label>Your name<input name="name" autocomplete="given-name" placeholder="Optional"></label>
<fieldset><legend>Training sessions per week<small>Days you plan to train. 4 suits most people.</small></legend><div class="seg">${[...'1234567'].map(n => pick('goal', n, n, n == 4)).join('')}</div></fieldset>
<fieldset><legend>Daily habits<small><b id="hcount">3 of 3 picked</b>. Start with up to three. You earn more slots by keeping them up.</small></legend><div class="chips">${HABIT_IDEAS.map(([n, i], k) => pick('habit', k, `${i} ${n}`, k < 3)).join('')}</div></fieldset>`)}
${step(1, 'Pick one number to improve', `<p class="muted">Your score is 70% progress on this number and 30% turning up.</p>
<div class="chips">${METRIC_IDEAS.map((m, k) => pick('mpick', k, `${m.icon} ${m.name}`)).join('')}${pick('mpick', '', '✏️ Something else')}</div>
<div id="mfields" hidden><div><label>What is it?<input name="mname"></label>
<div class="row"><label>Unit<input name="munit" placeholder="kg, reps, time"></label><label>Better is<select name="mbetter"><option value="up">Higher</option><option value="down">Lower</option></select></label></div></div>
<div class="row"><label>Where are you now? <b></b><input name="baseline" inputmode="decimal"></label><label><span id="gl"></span><input name="target" inputmode="decimal" placeholder="Optional"></label></div></div>
<button class="link" value="skip" formnovalidate>Skip, add one later</button>`)}
<div class="snav"><button type="button" class="ghost" onclick="setupGo(-1)" hidden>Back</button><button>Next</button></div>
</form></div>`;
}
window.setupGo = d => {
  const f = $('.setup form'), s = setupStep = clamp(setupStep + d, 0, 1);
  f.querySelectorAll('[data-step]').forEach((e, i) => e.hidden = i != s);
  f.className = 's' + s; f.querySelector('.steps span').textContent = `Step ${s + 1} of 2`; f.querySelector('.ghost').hidden = !s;
  setupSync(); scrollTo(0, 0); f.querySelector(`[data-step]:not([hidden]) [tabindex]`).focus();
};
window.setupSync = e => {
  const f = $('.setup form'), mf = $('#mfields'), c = f.querySelector(':checked[name=mpick]'), b = f.baseline, u = f.munit, go = f.querySelector('.snav :last-child'), pk = e && e.target == c;
  if (pk) { const m = METRIC_IDEAS[c.value] || { name: '', unit: '', better: 'up' }; f.mname.value = m.name; u.value = m.unit; f.mbetter.value = m.better; }
  const nh = f.querySelectorAll(':checked[name=habit]').length;
  $('#hcount').textContent = `${nh} of ${BASE_SLOTS} picked`;
  f.querySelectorAll('[name=habit]').forEach(x => { x.disabled = !x.checked && nh >= BASE_SLOTS; x.parentNode.classList.toggle('off', x.disabled); });
  go.textContent = setupStep ? 'Start' : 'Next'; go.disabled = setupStep && !c;
  mf.hidden = !(b.required = !!c); mf.firstChild.hidden = c && c.value;
  const un = u.value && ` (${u.value})`; mf.querySelector('b').textContent = un; $('#gl').textContent = `Goal: ${f.mbetter.value} to${un}`;
  b.placeholder = u.value == 'time' ? 'e.g. 27:45' : '';
  if (pk) (c.value ? b : f.mname).focus();
};
window.finishSetup = ev => {
  ev.preventDefault();
  if (!setupStep) return setupGo(1);
  const f = new FormData(ev.target), mname = !(ev.submitter && ev.submitter.value) && String(f.get('mname')).trim();
  run(async () => {
    const patch = { display_name: String(f.get('name')).trim(), weekly_goal: clamp(+f.get('goal') || 4, 1, 7) };
    const r = await sb.from('profiles').update(patch).eq('user_id', user.id); if (r.error) throw r.error; Object.assign(D.profile, patch);
    for (const k of f.getAll('habit')) { const [n, i] = HABIT_IDEAS[+k]; await insertHabit(n, i); }
    if (mname) await addMetricRow({ name: mname, unit: String(f.get('munit')).trim(), better: f.get('mbetter') }, f);
    if (!D.habits.length && !D.metrics.length) await saveCheckin(today(), { status: 'skipped' }); // marks setup as done
  });
};

/* ---------- render + boot ---------- */
const LOADING = document.querySelector('#app .boot') ? document.querySelector('#app').innerHTML : '<div class="boot" role="status"><p>Loading your week…</p></div>';
window.quickHabit = (n, i) => run(async () => { if (await insertHabit(n, i)) toast(`Added ${n}`); });
window.openSettingsAt = (what, k) => {
  settings();
  const f = $(`.sheet form[onsubmit^="add${what === 'habit' ? 'Habit' : 'Metric'}"]`); if (!f) return;
  if (k != null) { const m = METRIC_IDEAS[k]; f.name.value = m.name; f.unit.value = m.unit; f.better.value = m.better; }
  f.scrollIntoView({ block: 'center' }); (k != null ? f.baseline : f.name).focus();
};
window.retryLoad = () => { $('#app').innerHTML = LOADING; refresh(); };
function render() {
  const app = $('#app');
  if (!user) { app.innerHTML = signInPage(); return; }
  if (!D) { app.innerHTML = LOADING; return; }
  if (W && W.open && canLogSets()) { app.innerHTML = workoutPage(); return afterWorkoutPaint(); }
  if (V.rt && canRoutines()) { const y = scrollY; app.innerHTML = routinesPage(); scrollTo(0, y); return wkBar(); }
  const y = scrollY, old = $('.hscroll'), sx = old ? old.scrollLeft : null, oc = $('.cityscroll'), cx = oc ? oc.scrollLeft : null;
  app.innerHTML = needsSetup() ? setupPage() : mainPage();
  scrollTo(0, y);
  const s = $('.hscroll'), td = s && s.querySelector('th.is-today');
  if (s) s.scrollLeft = sx != null ? sx : td ? Math.max(0, td.offsetLeft - s.clientWidth / 2) : 0;
  if (cx != null && $('.cityscroll')) $('.cityscroll').scrollLeft = cx; else cityToNow();
}
window.render = render; window.run = run; window.insertHabit = insertHabit; window.V = V;

async function boot() {
  const { data } = await sb.auth.getSession();
  user = data.session ? data.session.user : null;
  sb.auth.onAuthStateChange((_e, session) => {
    const u = session ? session.user : null;
    if ((u && u.id) === (user && user.id)) return;
    user = u; D = null; render(); if (user) refresh();
  });
  render();
  if (user) await refresh();
  if (location.hash.includes('access_token')) history.replaceState(null, '', location.pathname);
}
async function refresh(quiet) {
  try { await loadAll(); } catch (e) {
    console.error(e);
    if (quiet) return; // a background reload keeps what is on screen
    const detail = [e && e.code, e && e.message].filter(Boolean).join(': ');
    $('#app').innerHTML = `<div class="auth panel err" role="alert"><div class="brand">FIT<span>QUEST</span></div><div class="eic" aria-hidden="true">📡</div><h2>Couldn't load your data</h2><p class="muted">${navigator.onLine === false ? 'You look to be offline.' : 'We couldn\'t reach the server.'} Check your connection and try again. Nothing you saved is lost.</p><button type="button" class="wide" onclick="retryLoad()">Try again</button>${detail ? `<p class="small muted">Still stuck? Send us this: <code>${esc(detail)}</code></p>` : ''}<button type="button" class="link" onclick="signOut()">Sign out</button></div>`;
    return;
  }
  render(); checkPush(); checkBadges(); checkCity(); checkChallenge(); try { const s = scores(); if (s.overall != null) localStorage.setItem('fq-tier:' + user.id, tierOf(Math.round(s.overall))[1]); } catch (_) { /* rating not ready */ }
}
// Coming back to an app left open (a phone keeps it for days): reload so a new day and the new coach note show.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !D) return;
  if (V.draft && V.draft.day !== today()) { V.draft = null; render(); }
  if (Date.now() - (V.loadedAt || 0) > 5 * 60e3 && !V.pending && !V.busy && !V.logging && !(W && W.open) && !V.rt && $('#modal').hidden) refresh(true);
});
if ('serviceWorker' in navigator && !location.search.includes('nosw')) navigator.serviceWorker.register('sw.js');
boot();
