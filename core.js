/* =====================================================================
   Fit Quest v4 – simple desktop core.
   The old tracker stays in app.js. This file draws the default page
   and only hides those features (S.showAdvanced, off unless opted in).
   Score maths is documented in DESIGN.md under "v4 simple core".
   ===================================================================== */

const SCORE_K = 0.10; // logistic width: +10% from baseline ≈ 73, 0% ≈ 50
const HABIT_XP = 5;

const CORE_EXTRAS = {
  weight: { id: 'weight', name: 'Body weight', group: 'Body', icon: '⚖️', lower: true, unit: 'kg', step: 0.1, time: false },
  rhr: { id: 'rhr', name: 'Resting heart rate', group: 'Body', icon: '❤️', lower: true, unit: 'bpm', step: 1, time: false },
  sleep: { id: 'sleep', name: 'Sleep', group: 'Body', icon: '😴', lower: false, unit: 'h', step: 0.1, time: false },
  ftp: { id: 'ftp', name: 'FTP', group: 'Cycling', icon: '🚴', lower: false, unit: 'W', step: 1, time: false, kind: 'watts' },
};
const GROUP_ORDER = ['Body', 'Running', 'Cycling', 'Swimming', 'Rowing', 'Strength', 'Bodyweight'];

function coreDef(id) {
  if (CORE_EXTRAS[id]) return CORE_EXTRAS[id];
  const L = GOALS.find(g => g.id === id);
  if (!L) return { id, name: id, group: 'Other', icon: '📌', lower: false, unit: '', step: 1, time: false };
  const time = L.kind === 'time' || L.kind === 'build' || L.kind === 'race';
  const lower = time || !!(KINDS[L.kind] && KINDS[L.kind].lower);
  const step = L.kind === 'rm' ? 2.5 : L.kind === 'far' ? 0.1 : 1;
  return {
    id, name: L.id === 'cyc_ftp' ? 'FTP' : L.name,
    group: SPORTS[L.sport] ? SPORTS[L.sport][1] : 'Other',
    icon: SPORTS[L.sport] ? SPORTS[L.sport][0] : '📌',
    lower, unit: time ? '' : (KINDS[L.kind].unit || ''), step, time, kind: L.kind, sport: L.sport,
  };
}
function coreCatalog() {
  const extras = ['weight', 'rhr', 'sleep'].map(id => coreDef(id));
  const goals = GOALS.filter(g => g.sport !== 'hyrox').map(g => coreDef(g.id));
  return [...extras, ...goals];
}
function habitChoices() { return HABITS.filter(h => h.id !== 'trained' && h.id !== 'skin'); }
function coreActiveHabits() {
  const active = ((S.habits && S.habits.active) || []).filter(id => id !== 'trained');
  const order = HABITS.map(h => h.id);
  return active.slice().sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)));
}

function fmtCore(id, v) {
  if (v == null || !Number.isFinite(+v)) return '–';
  const d = coreDef(id);
  if (d.time) return fmtTime(+v);
  const n = Math.round(+v * 10) / 10;
  return `${n % 1 === 0 ? n.toFixed(0) : n.toFixed(1)}${d.unit ? ' ' + d.unit : ''}`;
}
function parseCore(id, raw) {
  const d = coreDef(id);
  if (raw == null) return NaN;
  const s = String(raw).trim();
  if (!s) return NaN;
  if (d.time) { const t = parseTime(s); return Number.isFinite(t) && t > 0 ? Math.round(t) : NaN; }
  const n = parseFloat(s.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return NaN;
  if (d.step === 0.1) return Math.round(n * 10) / 10;
  if (d.step === 2.5) return Math.round(n / 2.5) * 2.5;
  return Math.round(n * 10) / 10;
}
function betterThan(def, a, b) {
  if (!Number.isFinite(+a) || !Number.isFinite(+b)) return false;
  const eps = def.time ? 0.5 : (def.step >= 1 ? 0.01 : 0.05);
  return def.lower ? a < b - eps : a > b + eps;
}
function defaultSpan(def) {
  if (def.id === 'weight' || def.id === 'rhr') return 10;
  if (def.id === 'sleep') return 2;
  if (def.kind === 'reps') return 8;
  if (def.kind === 'watts') return 40;
  if (def.kind === 'hold') return 30;
  if (def.kind === 'rm') return 20;
  return 1;
}

/* ---------- score: 50 at baseline, logistic on % change, target is display-only ---------- */
function improvementRatio(m) {
  const def = coreDef(m.id);
  const base = +m.baseline, cur = +m.current;
  if (!Number.isFinite(base) || !Number.isFinite(cur)) return 0;
  const delta = def.lower ? (base - cur) : (cur - base);
  let scale = Math.abs(base);
  if (!(scale > 0)) {
    const tgt = m.target == null || m.target === '' ? NaN : +m.target;
    const span = Number.isFinite(tgt) ? Math.abs(tgt - base) : defaultSpan(def);
    scale = span > 0 ? span : 1;
  }
  return delta / scale;
}
function metricScore(m) {
  const s = 100 / (1 + Math.exp(-improvementRatio(m) / SCORE_K));
  return Math.max(0, Math.min(100, s));
}
function targetPct(m) {
  if (m.target == null || m.target === '') return null;
  const tgt = +m.target, base = +m.baseline, cur = +m.current;
  if (![tgt, base, cur].every(Number.isFinite)) return null;
  const def = coreDef(m.id);
  const denom = def.lower ? (base - tgt) : (tgt - base);
  if (!(denom > 0)) return null;
  const num = def.lower ? (base - cur) : (cur - base);
  return num / denom;
}
function resultsOf(list) {
  const scored = (list || []).filter(m => m.scored && Number.isFinite(+m.baseline) && Number.isFinite(+m.current));
  if (!scored.length) return null;
  return scored.reduce((a, m) => a + metricScore(m), 0) / scored.length;
}

function weeklyGoal() {
  const n = S.core ? +S.core.weeklyGoal : 4;
  return Math.max(1, Math.min(7, Number.isFinite(n) ? Math.round(n) : 4));
}
function dayResolved(day) {
  const rec = S.core && S.core.checkins && S.core.checkins[day];
  return !!(rec && (rec.trained === true || rec.trained === false));
}
// Walk each Mon–Sun week in order. Trained is a hit. The first (7 − goal) non-training days are planned rest hits.
function classifyWeeksCovering(from, to) {
  const start = (S.core && S.core.started) || '0000';
  const budget = 7 - weeklyGoal();
  const map = {};
  let ws = weekStart(from);
  const lastW = weekStart(to);
  while (ws <= lastW) {
    let rests = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(ws, i);
      if (day > to) break;
      if (day < start) { map[day] = { before: true }; continue; }
      if (day === today() && !dayResolved(day)) { map[day] = { pending: true }; continue; }
      const rec = S.core.checkins[day];
      const trained = !!(rec && rec.trained === true);
      if (trained) map[day] = { hit: true, trained: true };
      else if (rests < budget) { map[day] = { hit: true, rest: true }; rests++; }
      else { map[day] = { hit: false, miss: true }; rests++; }
    }
    ws = addDays(ws, 7);
  }
  return map;
}
function consistencyBetween(from, to) {
  const start = (S.core && S.core.started) || today();
  const lo = from < start ? start : from;
  if (lo > to) return null;
  const cls = classifyWeeksCovering(lo, to);
  const habits = coreActiveHabits();
  let sessionHits = 0, sessionDays = 0, habitHits = 0, habitSlots = 0;
  for (let d = lo; d <= to; d = addDays(d, 1)) {
    const c = cls[d];
    if (!c || c.before) continue;
    const rec = S.core.checkins[d] || {};
    const done = new Set(rec.habits || []);
    // Session side waits until trained / rest is answered. Habit ticks count as soon as any are marked.
    if (!c.pending) {
      sessionDays++;
      if (c.hit) sessionHits++;
    }
    if (!c.pending || done.size > 0 || rec.submitted) {
      habitSlots += habits.length;
      for (const id of habits) if (done.has(id)) habitHits++;
    }
  }
  const den = sessionDays + habitSlots;
  if (!den) return null;
  return (sessionHits + habitHits) / den * 100;
}
function combineScores(res, con) {
  if (res == null && con == null) return null;
  if (res == null) return con;
  if (con == null) return res;
  return 0.7 * res + 0.3 * con;
}
function snapshotMetrics(asOf) {
  return S.core.metrics.map(m => {
    let current = +m.baseline, best = +m.baseline, scored = false;
    const def = coreDef(m.id);
    const dates = Object.keys(S.core.checkins).filter(d => d <= asOf && S.core.checkins[d].values && S.core.checkins[d].values[m.id] != null).sort();
    for (const d of dates) {
      const v = +S.core.checkins[d].values[m.id];
      if (!Number.isFinite(v)) continue;
      current = v; scored = true;
      if (betterThan(def, v, best)) best = v;
    }
    if (asOf >= today() && m.scored && !dates.length) { current = +m.current; best = +m.best; scored = true; }
    return { ...m, current, best, scored };
  });
}
function scoresAsOf(asOf) {
  const res = resultsOf(asOf >= today() ? S.core.metrics : snapshotMetrics(asOf));
  const con = consistencyBetween(addDays(asOf, -27), asOf);
  return { res, con, overall: combineScores(res, con) };
}
function liveScores() { return scoresAsOf(today()); }
function planStreak() {
  const start = S.core && S.core.started;
  if (!start) return 0;
  const anchor = dayResolved(today()) ? today() : addDays(today(), -1);
  if (anchor < start) return 0;
  const map = classifyWeeksCovering(start, anchor);
  let n = 0, d = anchor;
  while (d >= start) {
    if (!map[d] || !map[d].hit) break;
    n++; d = addDays(d, -1);
  }
  return n;
}
function weeklySeries() {
  const start = (S.core && S.core.started) || today();
  const pts = [];
  let ws = weekStart(start);
  const end = weekStart(today());
  while (ws <= end) {
    const asOf = addDays(ws, 6) > today() ? today() : addDays(ws, 6);
    const sc = scoresAsOf(asOf);
    if (sc.overall != null) pts.push({ d: asOf, y: Math.round(sc.overall) });
    ws = addDays(ws, 7);
  }
  return pts;
}

/* ---------- migration: add S.core, never delete the v3 save ---------- */
function emptyCore() { return { v: 4, started: null, weeklyGoal: 4, metrics: [], checkins: {} }; }
function legacyToCore(out) {
  const metrics = [];
  const seen = new Set();
  const push = m => { if (!m || seen.has(m.id) || !Number.isFinite(+m.baseline)) return; seen.add(m.id); metrics.push(m); };
  const sessions = out.sessions || [];
  for (const g of out.goals || []) {
    if (!g || !g.id || String(g.id).startsWith('hx_')) continue;
    const L = GOALS.find(x => x.id === g.id);
    if (!L) continue;
    const ss = sessions.filter(x => x.exId === g.id && x.key != null && Number.isFinite(+x.key))
      .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || ((a.t || 0) - (b.t || 0)));
    if (!ss.length) continue; // unmeasured goals stay in the advanced list; no invented baseline
    const lower = coreDef(g.id).lower;
    const keys = ss.map(x => +x.key);
    const baseline = Number.isFinite(+g.base) ? +g.base : keys[0];
    const current = keys[keys.length - 1];
    const best = lower ? Math.min(baseline, ...keys) : Math.max(baseline, ...keys);
    push({ id: g.id, baseline, current, best, target: g.target == null ? null : +g.target, scored: true });
  }
  if (out.metrics && out.metrics.weight && Number.isFinite(+out.metrics.weight.base)) {
    const m = out.metrics.weight;
    const vals = (out.log || []).map(e => +e.weight).filter(v => Number.isFinite(v));
    const cur = Number.isFinite(+m.current) ? +m.current : +m.base;
    const best = Math.min(cur, ...(vals.length ? vals : [cur]));
    push({ id: 'weight', baseline: +m.base, current: cur, best, target: m.target == null ? null : +m.target, scored: vals.length > 0 || cur !== +m.base });
  }
  if (!seen.has('cyc_ftp') && out.metrics && out.metrics.ftp && Number.isFinite(+out.metrics.ftp.base)) {
    const m = out.metrics.ftp;
    const vals = (out.log || []).map(e => +e.ftp).filter(v => Number.isFinite(v));
    const cur = Number.isFinite(+m.current) ? +m.current : +m.base;
    const best = Math.max(cur, ...(vals.length ? vals : [cur]));
    push({ id: 'ftp', baseline: +m.base, current: cur, best, target: m.target == null ? null : +m.target, scored: vals.length > 0 || cur !== +m.base });
  }
  const dates = [...new Set(sessions.map(s => s.date).filter(Boolean))].sort();
  let weekly = 4;
  if (dates.length >= 4) {
    const span = Math.max(7, daysBetween(dates[0], dates[dates.length - 1]) + 1);
    weekly = Math.max(2, Math.min(6, Math.round(dates.length / (span / 7))));
  }
  const started = (out.habits && out.habits.start) || dates[0] || ((out.log || [])[0] && out.log[0].date) || today();
  const checkins = {};
  const days = new Set([
    ...Object.keys((out.habits && out.habits.days) || {}),
    ...dates,
    ...(out.log || []).map(e => e.date),
  ]);
  for (const d of [...days].filter(Boolean).sort()) {
    if (d > today()) continue;
    const h = out.habits && out.habits.days && out.habits.days[d];
    const trained = sessions.some(s => s.date === d) || !!(h && (h.done || []).includes('trained'));
    const habits = ((h && h.done) || []).filter(id => id && id !== 'trained');
    const values = {};
    for (const met of metrics) {
      if (met.id === 'weight') {
        const e = (out.log || []).filter(x => x.date === d && x.weight != null).at(-1);
        if (e) values.weight = +e.weight;
      } else if (met.id === 'ftp' || met.id === 'cyc_ftp') {
        const ss = sessions.filter(x => x.date === d && (x.exId === met.id || (met.id === 'cyc_ftp' && x.exId === 'cyc_ftp')) && x.key != null);
        const e = (out.log || []).filter(x => x.date === d && x.ftp != null).at(-1);
        if (ss.length) values[met.id] = +ss[ss.length - 1].key;
        else if (e && (met.id === 'ftp' || met.id === 'cyc_ftp')) values[met.id] = +e.ftp;
      } else {
        const ss = sessions.filter(x => x.date === d && x.exId === met.id && x.key != null);
        if (ss.length) values[met.id] = +ss[ss.length - 1].key;
      }
    }
    checkins[d] = { trained, habits, values, granted: { checkin: true, session: !!trained, habits: habits.slice() }, submitted: true, migrated: true };
  }
  // If the body FTP field is ahead of the last test, keep that number as the current value.
  const ftpRow = metrics.find(m => m.id === 'cyc_ftp');
  if (ftpRow && out.metrics && out.metrics.ftp && Number.isFinite(+out.metrics.ftp.current) && +out.metrics.ftp.current > ftpRow.current) {
    ftpRow.current = +out.metrics.ftp.current;
    ftpRow.best = Math.max(ftpRow.best, ftpRow.current);
    ftpRow.scored = true;
    const d = (out.log || []).filter(e => e.ftp != null).map(e => e.date).sort().at(-1);
    if (d && checkins[d]) checkins[d].values.cyc_ftp = ftpRow.current;
  }
  return { v: 4, started, weeklyGoal: weekly, metrics, checkins };
}
function ensureCore() {
  if (S.core && S.core.v === 4 && Array.isArray(S.core.metrics) && S.core.checkins && typeof S.core.checkins === 'object') return;
  S.core = S.onboarded ? legacyToCore(S) : emptyCore();
  save();
}
window.ensureCore = ensureCore;

function setup() {
  if (!S._setup || typeof S._setup !== 'object') S._setup = { picks: [], vals: {}, weekly: 4, habits: ['sleep7', 'noalc', 'mobility'] };
  S._setup.picks = Array.isArray(S._setup.picks) ? S._setup.picks : [];
  S._setup.vals = S._setup.vals && typeof S._setup.vals === 'object' ? S._setup.vals : {};
  S._setup.weekly = Math.max(1, Math.min(7, +S._setup.weekly || 4));
  const allowed = new Set(habitChoices().map(h => h.id));
  let habits = (Array.isArray(S._setup.habits) ? S._setup.habits : []).filter(id => allowed.has(id));
  if (!S._setup._habitTouched && habits.length < 3) habits = ['sleep7', 'noalc', 'mobility'].filter(id => allowed.has(id));
  S._setup.habits = habits.slice(0, 3);
  return S._setup;
}
function seedHint(id) {
  const d = coreDef(id);
  if (id === 'weight') return '80';
  if (id === 'rhr') return '60';
  if (id === 'sleep') return '7';
  const L = GOALS.find(g => g.id === id);
  if (!L) return '';
  return d.time ? fmtTime(L.base) : String(L.base);
}

function todayRec(create) {
  const d = today();
  if (!S.core.checkins[d] && create) S.core.checkins[d] = { trained: null, habits: [], values: {}, granted: { habits: [] }, submitted: false };
  return S.core.checkins[d] || null;
}
function mirrorHabitDay(date) {
  const rec = S.core.checkins[date];
  if (!rec || !S.habits) return;
  const active = S.habits.active || [];
  const done = (rec.habits || []).filter(id => active.includes(id));
  if (rec.trained && active.includes('trained')) done.push('trained');
  S.habits.days[date] = { done, n: active.length || done.length, ...(S.habits.days[date] && S.habits.days[date].xp ? { xp: S.habits.days[date].xp } : {}) };
}
function mirrorValue(id, v, date) {
  if (id === 'weight' && S.metrics && S.metrics.weight) S.metrics.weight.current = v;
  if ((id === 'ftp' || id === 'cyc_ftp') && S.metrics && S.metrics.ftp) S.metrics.ftp.current = Math.round(v);
  if (id === 'sleep' && S.metrics && S.metrics.sleep) S.metrics.sleep.current = v;
  const L = GOALS.find(g => g.id === id);
  if (!L) { if (id === 'weight' || id === 'ftp' || id === 'cyc_ftp') logPoint(); return; }
  const dup = (S.sessions || []).some(x => x.exId === id && x.date === date && Number(x.key) === Number(v));
  if (!dup) {
    let sets;
    if (L.kind === 'rm') sets = [{ reps: L.n || 1, kg: v }];
    else if (L.kind === 'reps') sets = [{ reps: Math.round(v) }];
    else if (L.kind === 'hold') sets = [{ sec: Math.round(v) }];
    else if (L.kind === 'watts') sets = [{ watts: L.factor ? Math.round(v / L.factor) : Math.round(v) }];
    else if (L.kind === 'far') sets = [{ km: v }];
    else sets = [{ time: Math.round(v) }];
    const cur = mkSession(id, date, sets);
    cur.key = v;
    S.sessions.push(cur);
    if (!S.goals.some(g => g.id === id)) S.goals.push({ id, base: v, target: v, status: 'active', since: date, baselineDate: date, targetEdited: true });
  }
  if (id === 'weight' || id === 'ftp' || id === 'cyc_ftp') logPoint();
}
function considerPB(m, v) {
  const def = coreDef(m.id);
  const was = +m.best;
  m.current = v;
  m.scored = true;
  if (betterThan(def, v, was)) { m.best = v; return true; }
  return false;
}

let metricDraft = {};
window.coreDraft = (id, raw) => { metricDraft[id] = raw; };

window.coreSetTrained = yes => {
  const rec = todayRec(true);
  rec.trained = !!yes;
  if (rec.submitted && rec.trained && rec.granted && !rec.granted.session) {
    rec.granted.session = true;
    addXP(XP.session, 'session', true);
  }
  mirrorHabitDay(today());
  const streak = planStreak(); if (streak > (S.bestStreak || 0)) S.bestStreak = streak;
  save(); render();
};
window.coreHabit = (date, id, on) => {
  if (!date || date > today()) return;
  if (!S.core.checkins[date]) {
    S.core.checkins[date] = { trained: date < today() ? false : null, habits: [], values: {}, granted: { habits: [] }, submitted: date < today() };
  }
  const rec = S.core.checkins[date];
  rec.habits = rec.habits || [];
  rec.granted = rec.granted || { habits: [] };
  rec.granted.habits = rec.granted.habits || [];
  const want = !!on;
  if (want && !rec.habits.includes(id)) rec.habits.push(id);
  if (!want) rec.habits = rec.habits.filter(x => x !== id);
  if (date === today() && rec.submitted && want && !rec.granted.habits.includes(id)) {
    rec.granted.habits.push(id);
    addXP(HABIT_XP, 'habit', true);
  }
  mirrorHabitDay(date);
  save(); render();
};
window.coreSubmit = () => {
  const rec = todayRec(true);
  if (rec.trained !== true && rec.trained !== false) return toast('Tick trained or a rest day first');
  const fields = [...document.querySelectorAll('[data-metric]')];
  for (const inp of fields) {
    if (!String(inp.value).trim()) continue;
    if (!Number.isFinite(parseCore(inp.dataset.metric, inp.value))) return toast(`Check the number for ${coreDef(inp.dataset.metric).name}`);
  }
  const before = liveScores();
  const beforeLevel = levelInfo(S.xp).level;
  const pbs = [];
  rec.values = rec.values || {};
  for (const inp of fields) {
    if (!String(inp.value).trim()) continue;
    const id = inp.dataset.metric;
    const v = parseCore(id, inp.value);
    const m = S.core.metrics.find(x => x.id === id);
    if (!m) continue;
    rec.values[id] = v;
    if (considerPB(m, v)) pbs.push({ id, current: m.current, name: coreDef(id).name });
    mirrorValue(id, v, today());
    metricDraft[id] = '';
  }
  rec.granted = rec.granted || { habits: [] };
  rec.granted.habits = rec.granted.habits || [];
  let xp = 0;
  if (!rec.granted.checkin) { rec.granted.checkin = true; xp += addXP(XP.checkin, 'check-in', true); track('checkin_saved'); }
  if (rec.trained && !rec.granted.session) { rec.granted.session = true; xp += addXP(XP.session, 'session', true); }
  for (const id of rec.habits || []) {
    if (!rec.granted.habits.includes(id)) { rec.granted.habits.push(id); xp += addXP(HABIT_XP, 'habit', true); }
  }
  for (const _p of pbs) xp += addXP(XP.pb, 'personal best', true);
  rec.submitted = true;
  mirrorHabitDay(today());
  const afterLevel = levelInfo(S.xp).level;
  if (afterLevel > beforeLevel || pbs.length) celebrate();
  const after = liveScores();
  const streak = planStreak(); if (streak > (S.bestStreak || 0)) S.bestStreak = streak;
  const delta = before.overall == null || after.overall == null ? null : Math.round(after.overall) - Math.round(before.overall);
  S._payoff = { xp, delta, overall: after.overall, pbs, level: afterLevel > beforeLevel ? afterLevel : null };
  evaluateHabitWeeks();
  save();
  render();
  const dtxt = delta == null ? '' : ` · score ${delta > 0 ? '+' : ''}${delta}`;
  toast((xp ? `+${xp} XP` : 'Check-in saved') + dtxt + (S._payoff.level ? ` · level ${S._payoff.level}` : ''));
  if (pbs.length) {
    const extra = pbs.length > 1 ? ` · +${pbs.length - 1} more` : '';
    pbMoment(fmtCore(pbs[0].id, pbs[0].current), `${pbs[0].name} personal best${extra}`);
  }
};

function thisMonth() { return today().slice(0, 7); }
function monthAdd(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); }
function monthLabel(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }
function viewedMonth() {
  const min = ((S.core && S.core.started) || today()).slice(0, 7);
  let ym = R.coreMonth || thisMonth();
  if (ym > thisMonth()) ym = thisMonth();
  if (ym < min) ym = min;
  return ym;
}
window.coreShiftMonth = dir => {
  const min = ((S.core && S.core.started) || today()).slice(0, 7);
  const next = monthAdd(viewedMonth(), dir);
  if (next > thisMonth() || next < min) return;
  R.coreMonth = next;
  render();
};

function habitSeries(ym) {
  const habits = coreActiveHabits();
  if (!habits.length) return [];
  const pts = [];
  for (let day = 1; day <= daysInMonth(ym); day++) {
    const key = `${ym}-${String(day).padStart(2, '0')}`;
    if (key > today()) break;
    const done = habits.filter(id => (((S.core.checkins[key] || {}).habits) || []).includes(id)).length;
    pts.push({ d: key, y: Math.round(done / habits.length * 100) });
  }
  return pts;
}
function habitGrid() {
  const habits = coreActiveHabits();
  const ym = viewedMonth();
  const min = ((S.core.started) || today()).slice(0, 7);
  const dim = daysInMonth(ym);
  const prev = ym > min, next = ym < thisMonth();
  if (!habits.length) return `<section class="panel" id="habit-grid"><h2>Habits</h2><p class="muted">Pick habits in Settings. They show up here as a month grid.</p></section>`;
  const head = [], prog = [];
  const rows = habits.map(id => ({ id, cells: [] }));
  for (let day = 1; day <= dim; day++) {
    const key = `${ym}-${String(day).padStart(2, '0')}`;
    const future = key > today();
    const isToday = key === today();
    const wd = 'SMTWTFS'[new Date(key + 'T12:00:00').getDay()];
    head.push(`<th class="${isToday ? 'is-today' : ''} ${future ? 'is-future' : ''}"><span class="dn">${day}</span><span class="dw">${wd}</span></th>`);
    let ticks = 0;
    for (const row of rows) {
      const on = (((S.core.checkins[key] || {}).habits) || []).includes(row.id);
      if (on) ticks++;
      row.cells.push(`<td class="${isToday ? 'is-today' : ''} ${future ? 'is-future' : ''}"><label class="cell"><input type="checkbox" aria-label="${esc(habit(row.id).label)} on ${key}" ${on ? 'checked' : ''} ${future ? 'disabled' : ''} onchange="coreHabit('${key}','${row.id}',this.checked)"></label></td>`);
    }
    const pct = future ? '' : Math.round(ticks / habits.length * 100) + '%';
    const tone = future ? '' : ticks === habits.length ? 'hi' : ticks === 0 ? 'lo' : 'mid';
    prog.push(`<td class="${tone} ${isToday ? 'is-today' : ''}">${pct}</td>`);
  }
  const body = rows.map(row => `<tr><th class="hlabel">${habit(row.id).icon} ${esc(habit(row.id).label)}</th>${row.cells.join('')}</tr>`).join('');
  const pts = habitSeries(ym);
  const free = (S.habits.slots || 0) - (S.habits.active || []).length;
  const choices = habitChoices().filter(h => !(S.habits.active || []).includes(h.id));
  const wishes = (S.habits.wishlist || []).filter(w => !(S.habits.active || []).includes(w.id));
  const slot = free > 0 ? `<div class="slotban"><b>${free} new habit slot${free > 1 ? 's' : ''}</b><span class="muted">You filled your week. Add one:</span><div class="chips">${[...choices, ...wishes.map(w => ({ ...w, icon: '✨' }))].map(h => `<button type="button" class="chip btn" onclick="activateHabit('${h.id}')">${h.icon} ${esc(h.label)}</button>`).join('') || '<span class="muted">Nothing left to add.</span>'}</div></div>` : '';
  return `<section class="panel habitpanel" id="habit-grid">
    <div class="hhead"><div><h2>Habits this month</h2><p class="muted">One row per habit, one column per day. Today’s ticks are the same ones as the check-in, so they count toward consistency. Future days wait.</p></div>
      <div class="hmonth"><button type="button" class="ghost sm" ${prev ? '' : 'disabled'} onclick="coreShiftMonth(-1)" aria-label="Previous month">‹</button><b>${monthLabel(ym)}</b><button type="button" class="ghost sm" ${next ? '' : 'disabled'} onclick="coreShiftMonth(1)" aria-label="Next month">›</button></div></div>
    ${slot}
    <div class="hscroll"><table class="hgrid"><thead><tr><th class="hlabel">Habit</th>${head.join('')}</tr></thead>
      <tbody>${body}<tr class="prog"><th class="hlabel">Done</th>${prog.join('')}</tr></tbody></table></div>
    <h3>Daily completion</h3>
    ${pts.length ? lineChart(pts, { color: '#2ee59d', ymin: 0, ymax: 100, label: 'Habit completion', unit: '%', fmt: v => Math.round(v) + '%' }) : '<p class="muted">Tick a day to start the line.</p>'}
  </section>`;
}

function metricRows() {
  const list = S.core.metrics || [];
  if (!list.length) return '<p class="muted">No metrics yet. Add one in Settings.</p>';
  return list.map(m => {
    const def = coreDef(m.id);
    const score = m.scored ? Math.round(metricScore(m)) : null;
    const tp = m.scored ? targetPct(m) : null;
    const pct = Math.round(improvementRatio(m) * 100);
    const barW = tp == null ? null : Math.max(0, Math.min(100, Math.round(tp * 100)));
    const tgt = m.target == null ? '–' : fmtCore(m.id, m.target);
    return `<div class="mrow ${m.scored ? '' : 'unscored'}">
      <div class="mname"><b>${def.icon} ${esc(def.name)}</b><small>${m.scored ? `${pct > 0 ? '+' : ''}${pct}% from start` : 'Baseline set · logs count once you update it'}</small></div>
      <div class="mstat"><b>${fmtCore(m.id, m.current)}</b><small>now</small></div>
      <div class="mstat"><b>${fmtCore(m.id, m.best)}</b><small>best</small></div>
      <div class="mstat"><b>${tgt}</b><small>target</small></div>
      <div class="mbar">${!m.scored ? '<small class="muted">Not scored yet</small>' : barW == null ? '<small class="muted">No target</small>' : `<div class="bar"><i style="width:${barW}%"></i></div><small>${tp >= 1 ? 'Target met' : Math.round(tp * 100) + '% to target'}</small>`}</div>
      <div class="mscore">${score == null ? '–' : score}</div>
    </div>`;
  }).join('');
}
function checkinBlock() {
  const rec = S.core.checkins[today()] || { trained: null, habits: [], submitted: false };
  const habits = coreActiveHabits();
  const trained = rec.trained;
  const rest = 7 - weeklyGoal();
  const inputs = (S.core.metrics || []).map(m => {
    const d = coreDef(m.id);
    const draft = metricDraft[m.id] || '';
    const field = d.time
      ? `<input data-metric="${m.id}" type="text" inputmode="numeric" pattern="[0-9:]*" autocomplete="off" enterkeyhint="done" placeholder="${esc(fmtCore(m.id, m.current))}" value="${esc(draft)}" oninput="tmask(this);coreDraft('${m.id}',this.value)" onfocus="this.select()">`
      : `<input data-metric="${m.id}" type="number" inputmode="decimal" step="${d.step}" min="0" placeholder="${esc(String(m.current))}" value="${esc(draft)}" oninput="coreDraft('${m.id}',this.value)">`;
    return `<label class="minp"><span>${esc(d.name)}</span>${field}</label>`;
  }).join('');
  const pay = S._payoff;
  const payLine = pay ? `<p class="payoff">${pay.level ? `Level ${pay.level}. ` : ''}${pay.xp ? `+${pay.xp} XP. ` : ''}${pay.delta == null ? '' : `Score ${pay.delta > 0 ? '+' : ''}${pay.delta}. `}${pay.pbs && pay.pbs.length ? `Personal best: ${pay.pbs.map(p => esc(p.name)).join(', ')}.` : ''}</p>` : '';
  return `<section class="panel checkin" id="checkin">
    <div class="ph"><h2>Today</h2><small class="muted">${fmtDate(today())}</small></div>
    <p class="muted">About ten seconds. ${rest} planned rest day${rest === 1 ? '' : 's'} this week count as hits.</p>
    <div class="seg trainseg">
      <button type="button" class="${trained === true ? 'on' : ''}" onclick="coreSetTrained(true)">Trained</button>
      <button type="button" class="${trained === false ? 'on' : ''}" onclick="coreSetTrained(false)">Rest day</button>
    </div>
    <div class="ticklist">${habits.map(id => {
      const on = (rec.habits || []).includes(id);
      return `<button type="button" class="hb ${on ? 'on' : ''}" onclick="coreHabit('${today()}','${id}',${!on})"><span>${habit(id).icon}</span>${esc(habit(id).label)}<i>${on ? '✓' : ''}</i></button>`;
    }).join('') || '<p class="muted">No habits yet.</p>'}</div>
    ${inputs ? `<details class="metricdrop" ${Object.values(metricDraft).some(v => String(v).trim()) ? 'open' : ''}><summary>Update a metric <span class="muted">optional</span></summary><div class="metricinputs">${inputs}</div></details>` : ''}
    <button type="button" class="wide" onclick="coreSubmit()">${rec.submitted ? 'Update check-in' : 'Check in'}</button>
    ${payLine}
  </section>`;
}
function scoreBlock() {
  const sc = liveScores();
  const o = sc.overall == null ? null : Math.round(sc.overall);
  const res = sc.res == null ? null : Math.round(sc.res);
  const con = sc.con == null ? null : Math.round(sc.con);
  const weekAgo = scoresAsOf(addDays(today(), -7));
  const delta = o == null || weekAgo.overall == null ? null : o - Math.round(weekAgo.overall);
  const bar = (v) => v == null ? '' : `<div class="bar"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></div>`;
  return `<section class="panel scorecard" id="scorecard">
    <div class="scoretop"><div class="scorenum">${o == null ? '—' : o}</div><div class="scoreword"><b>Overall</b><small>${o == null ? 'Check in to start the score' : '70% results · 30% consistency'}</small></div></div>
    ${delta == null ? '' : `<p class="weekdelta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}">${delta > 0 ? '▲' : delta < 0 ? '▼' : '■'} ${Math.abs(delta)} vs last week</p>`}
    <div class="split">
      <div><b>${res == null ? '—' : res}</b><small>Results</small>${bar(res)}</div>
      <div><b>${con == null ? '—' : con}</b><small>Consistency</small>${bar(con)}</div>
    </div>
    <details class="howscore"><summary>How the score works</summary>
      <p>Each metric scores its change from your own baseline. No change is 50. Better moves toward 100, worse toward 0, on a curve so a huge jump cannot run off the scale. A lower number is better for weight, heart rate and times. Results is the average of the metrics you have actually logged, so adding a new one does not change the score until you update it.</p>
      <p>A target, if you set one, is a progress bar only. It does not raise or lower the score.</p>
      <p>Consistency is how many of the last four weeks you hit: planned sessions, planned rest days, and habit ticks. Overall is 70% results and 30% consistency. The score can fall. XP and level never do.</p>
    </details>
  </section>`;
}
function chartBlock() {
  const pts = weeklySeries();
  return `<section class="panel" id="score-chart"><h2>Score over time</h2><p class="muted">Overall score at the end of each week. It can go down. XP does not.</p>
    ${pts.length ? lineChart(pts, { color: '#ffb020', ymin: 0, ymax: 100, label: 'Overall score', fmt: v => Math.round(v) }) : '<p class="muted">Your first check-in starts the line.</p>'}</section>`;
}

function advancedToggle(on) {
  return `<div class="panel advtoggle" id="advanced-toggle"><label class="check"><input type="checkbox" ${on ? 'checked' : ''} onchange="setAdvanced(this.checked)"> Show advanced features</label>
    <p class="muted">Hyrox, photos, badges, the exercise library, kit, share cards, Iron 75 and the old layout. Off keeps this page. Nothing is deleted.</p></div>`;
}
function settingsPage() {
  const habits = coreActiveHabits();
  const metrics = (S.core.metrics || []).map(m => {
    const d = coreDef(m.id);
    const base = d.time ? fmtTime(m.baseline) : m.baseline;
    const tgt = m.target == null ? '' : (d.time ? fmtTime(m.target) : m.target);
    const field = (cls, val, field) => d.time
      ? `<input ${TIN} value="${esc(val)}" onchange="coreEditMetric('${m.id}','${field}',this.value)">`
      : `<input type="number" inputmode="decimal" step="${d.step}" value="${esc(val)}" onchange="coreEditMetric('${m.id}','${field}',this.value)">`;
    return `<div class="panel slim"><div class="ph"><b>${d.icon} ${esc(d.name)}</b><button type="button" class="x" onclick="coreRemoveMetric('${m.id}')">Remove</button></div>
      <div class="grid2"><label>Baseline${field('b', base, 'baseline')}</label><label>Target <span class="muted">optional</span>${field('t', tgt, 'target')}</label></div></div>`;
  }).join('');
  const tracked = new Set((S.core.metrics || []).map(m => m.id));
  const q = (R.q || '').trim().toLowerCase();
  const addable = coreCatalog().filter(d => !tracked.has(d.id) && (!q || (d.name + d.group).toLowerCase().includes(q)));
  const groups = GROUP_ORDER.map(g => {
    const items = addable.filter(d => d.group === g);
    if (!items.length) return '';
    return `<h3>${g}</h3><div class="chips">${items.map(d => `<button type="button" class="chip btn ${R.addMetric === d.id ? 'on' : ''}" onclick="coreStartAdd('${d.id}')">${d.icon} ${esc(d.name)}</button>`).join('')}</div>`;
  }).join('');
  const adding = R.addMetric && !tracked.has(R.addMetric) ? `<div class="panel"><b>Add ${esc(coreDef(R.addMetric).name)}</b>
      <div class="grid2"><label>Baseline<input id="add-base" ${coreDef(R.addMetric).time ? TIN : `type="number" inputmode="decimal" step="${coreDef(R.addMetric).step}"`} placeholder="${esc(seedHint(R.addMetric))}"></label>
      <label>Target <span class="muted">optional</span><input id="add-tgt" ${coreDef(R.addMetric).time ? TIN : `type="number" inputmode="decimal" step="${coreDef(R.addMetric).step}"`} placeholder="optional"></label></div>
      <button type="button" class="wide" onclick="coreConfirmAdd()">Add metric</button></div>` : '';
  const free = (S.habits.slots || 0) - (S.habits.active || []).length;
  return `<div class="settingspage" id="simple-settings">
    <h2>Settings</h2>
    ${advancedToggle(false)}
    <div class="panel"><label for="set-name">Name</label><input id="set-name" maxlength="24" value="${esc(S.name || '')}" onchange="S.name=this.value.trim().slice(0,24);save();render()"></div>
    <div class="panel"><div class="ph"><h2>Training days</h2><b>${weeklyGoal()} / week</b></div>
      <div class="stepper"><button type="button" class="ghost" onclick="coreWeekly(${weeklyGoal() - 1})">−</button><span>${weeklyGoal()}</span><button type="button" class="ghost" onclick="coreWeekly(${weeklyGoal() + 1})">+</button></div>
      <p class="muted">${7 - weeklyGoal()} rest day${7 - weeklyGoal() === 1 ? '' : 's'} a week count toward the streak and consistency.</p></div>
    <h2>Metrics</h2>${metrics || '<p class="muted">None yet.</p>'}
    <div class="panel"><h2>Add a metric</h2><input id="mq" placeholder="Search" value="${esc(R.q || '')}" oninput="coreSearch(this.value)">
      ${groups}${adding}</div>
    <div class="panel"><h2>Habits</h2><p class="muted">You started with three. A full week can earn another slot. Trained is the check-in toggle, not a row on the grid.</p>
      ${habits.map(id => `<div class="hb static"><span>${habit(id).icon}</span>${esc(habit(id).label)}<button type="button" class="x" onclick="coreDropHabit('${id}')">Remove</button></div>`).join('')}
      ${free > 0 ? `<p class="muted">${free} slot${free > 1 ? 's' : ''} open. Add from the home page.</p>` : ''}</div>
    <div class="panel" id="analytics-toggle"><label class="check"><input type="checkbox" ${S.analytics && S.analytics.opt ? 'checked' : ''} onchange="setAnalytics(this.checked)"> Help improve Fit Quest with anonymous usage data</label>
      <p class="muted">Off unless you turn it on. A random id only. Never your name, photos, weight, or anything you type.</p></div>
    <button type="button" class="ghost" onclick="exportData()">Export data (JSON)</button>
    <p class="muted center">Fit Quest v4.0 · this browser only</p>
  </div>`;
}

function onboarding() {
  if (S.onboardStep > 4 || S.onboardStep < 0 || S.onboardStep == null) S.onboardStep = 0;
  const st = S.onboardStep;
  const dots = `<div class="steps">${[0, 1, 2, 3, 4].map(i => `<i class="${i <= st ? 'on' : ''}"></i>`).join('')}</div>`;
  const back = st > 0 ? `<button type="button" class="ghost" onclick="coreStep(${st - 1}, true)">Back</button>` : '<span></span>';
  if (st === 0) return `${dots}<div class="hero"><div class="hero-ic">🏁</div><h1>Welcome</h1><p class="muted">A desktop tracker for a few metrics, a weekly training goal, and three habits. About ten seconds a day.</p></div>
    <div class="panel"><label for="ob-name">What should we call you?</label><input id="ob-name" placeholder="Athlete" maxlength="24" autocomplete="nickname" value="${esc(S.name || '')}" oninput="S.name=this.value"></div>
    <button type="button" class="wide" onclick="coreStep(1)">Next</button>`;
  if (st === 1) {
    const su = setup();
    const q = (R.q || '').trim().toLowerCase();
    const groups = GROUP_ORDER.map(g => {
      const items = coreCatalog().filter(d => d.group === g && (!q || (d.name + d.group).toLowerCase().includes(q)));
      if (!items.length) return '';
      return `<section class="catgroup"><h3>${g}</h3><div class="chips">${items.map(d => `<button type="button" class="chip btn ${su.picks.includes(d.id) ? 'on' : ''}" onclick="coreToggleMetric('${d.id}')">${su.picks.includes(d.id) ? '✓ ' : ''}${d.icon} ${esc(d.name)}</button>`).join('')}</div></section>`;
    }).join('');
    return `${dots}<h1>What do you want to track?</h1><p class="muted">Pick one or many. Weight, times and heart rate score as lower-is-better. You can add more later.</p>
      <input id="mq" placeholder="Search metrics" value="${esc(R.q || '')}" oninput="coreSearch(this.value)">
      <div class="catalog">${groups}</div>
      <div class="row stickyactions">${back}<button type="button" onclick="coreStep(2)">Next · ${su.picks.length} selected</button></div>`;
  }
  if (st === 2) {
    const su = setup();
    const rows = su.picks.map(id => {
      const d = coreDef(id);
      const val = su.vals[id] || {};
      const base = val.base == null ? '' : (d.time ? fmtTime(val.base) : val.base);
      const tgt = val.target == null ? '' : (d.time ? fmtTime(val.target) : val.target);
      const box = (field, v, ph) => d.time
        ? `<input data-setup="${id}" data-field="${field}" ${TIN} placeholder="${esc(ph)}" value="${esc(v)}" onchange="coreVal('${id}','${field}',this.value)">`
        : `<input data-setup="${id}" data-field="${field}" type="number" inputmode="decimal" step="${d.step}" min="0" placeholder="${esc(ph)}" value="${esc(v)}" onchange="coreVal('${id}','${field}',this.value)">`;
      return `<div class="panel"><b>${d.icon} ${esc(d.name)}</b><p class="muted">${d.lower ? 'Lower is better.' : 'Higher is better.'} Target is optional.</p>
        <div class="grid2"><label>Starting value${box('base', base, seedHint(id))}</label><label>Target <span class="muted">optional</span>${box('target', tgt, 'optional')}</label></div></div>`;
    }).join('');
    return `${dots}<h1>Where are you starting?</h1><p class="muted">The baseline is your starting line. The score measures change from here.</p>${rows}
      <div class="row">${back}<button type="button" onclick="coreStep(3)">Next</button></div>`;
  }
  if (st === 3) {
    const n = setup().weekly;
    return `${dots}<h1>How many days a week will you train?</h1><p class="muted">The other days are planned rest. They count toward your streak and your consistency.</p>
      <div class="panel center weekpick"><div class="stepper bigstep"><button type="button" class="ghost" onclick="coreWeekly(${n - 1})">−</button><b>${n}</b><button type="button" class="ghost" onclick="coreWeekly(${n + 1})">+</button></div>
      <p>${n} training day${n === 1 ? '' : 's'} · ${7 - n} rest day${7 - n === 1 ? '' : 's'}</p></div>
      <div class="row">${back}<button type="button" onclick="coreStep(4)">Next</button></div>`;
  }
  const su = setup();
  return `${dots}<h1>Pick 3 habits</h1><p class="muted">Hit them on 6 days out of 7 and you earn a slot for another. Ideas can wait. Trained is already the check-in toggle.</p>
    <div class="habitpick">${habitChoices().map(h => `<button type="button" class="opt ${su.habits.includes(h.id) ? 'sel' : ''}" onclick="corePickHabit('${h.id}')"><span class="oi">${h.icon}</span><span><b>${esc(h.label)}</b><small>${su.habits.includes(h.id) ? 'Selected' : 'Tap to add'}</small></span></button>`).join('')}</div>
    <div class="row">${back}<button type="button" onclick="coreFinish()">Start · ${su.habits.length}/3</button></div>`;
}

function homePage() {
  const sc = liveScores();
  const o = sc.overall == null ? null : Math.round(sc.overall);
  return `<div class="desk">
    <div class="col-l">${scoreBlock()}${checkinBlock()}</div>
    <div class="col-r"><section class="panel metricpanel"><div class="ph"><h2>Metrics</h2><small class="muted">${o == null ? '' : 'Each one scored on its own'}</small></div>${metricRows()}</section>${chartBlock()}</div>
  </div>${habitGrid()}`;
}

function paintChrome(on) {
  const bar = document.getElementById('topbar');
  if (bar && !bar.querySelector('.barin')) {
    const wrap = document.createElement('div');
    wrap.className = 'barin';
    while (bar.firstChild) wrap.appendChild(bar.firstChild);
    bar.appendChild(wrap);
  }
  if (!on) {
    $('#headmid').innerHTML = '';
    $('#levelbox').innerHTML = '';
    return;
  }
  const li = levelInfo(S.xp);
  const streak = planStreak();
  const stage = AV_STAGES[avatarStageIndex()].name;
  $('#headmid').innerHTML = `<div class="who">${avatarSVG({ mood: avMood(), size: 78 })}<div class="whotxt"><b>${esc(displayName())}</b><small>${esc(stage)}</small></div><div class="streak" title="Consecutive days you hit the plan. Planned rest counts."><b>${streak}</b><small>day streak</small></div></div>`;
  const gear = R.corePage === 'settings' ? 'Home' : 'Settings';
  $('#levelbox').innerHTML = `<div class="lvl"><b>LV ${li.level}</b><span>${S.xp.toLocaleString()} XP</span></div><div class="xpbar"><i style="width:${li.pct}%"></i></div><small>${li.toNext} XP to level ${li.level + 1}</small><button type="button" class="ghost sm gear" onclick="coreGo('${R.corePage === 'settings' ? 'home' : 'settings'}')">${gear}</button>`;
}
function unwrapBar() {
  const bar = document.getElementById('topbar');
  const wrap = bar && bar.querySelector(':scope > .barin');
  if (!wrap) return;
  while (wrap.firstChild) bar.insertBefore(wrap.firstChild, wrap);
  wrap.remove();
}
function settleHabitScroll() {
  const sc = document.querySelector('.hscroll');
  const el = document.querySelector('.hgrid th.is-today');
  if (!sc || !el || sc.scrollWidth <= sc.clientWidth + 8) return;
  sc.scrollLeft = Math.max(0, el.offsetLeft - sc.clientWidth * 0.45);
}

function renderSimple() {
  ensureCore();
  const on = !!S.onboarded;
  document.body.classList.add('simple');
  document.body.classList.toggle('onboard', !on);
  const nav = $('#nav'); if (nav) nav.style.display = 'none';
  paintChrome(on);
  $('#view').innerHTML = on ? (R.corePage === 'settings' ? settingsPage() : homePage()) : onboarding();
  settleAvatars();
  settleHabitScroll();
  if (on) maybeAnalyticsAsk();
}

window.coreGo = page => { R.corePage = page; render(); window.scrollTo(0, 0); };
function harvestSetupInputs() {
  document.querySelectorAll('[data-setup]').forEach(inp => coreVal(inp.dataset.setup, inp.dataset.field, inp.value));
}
window.coreStep = (n, back) => {
  if (!back) harvestSetupInputs();
  const su = setup();
  if (!back && n === 1) { S.name = (S.name || '').trim().slice(0, 24); }
  if (!back && n === 2 && su.picks.length < 1) return toast('Pick at least one metric');
  if (!back && n === 3) {
    for (const id of su.picks) {
      const b = su.vals[id] && su.vals[id].base;
      if (b == null || !Number.isFinite(+b)) return toast(`Enter a starting value for ${coreDef(id).name}`);
    }
  }
  S.onboardStep = n;
  save(); render(); window.scrollTo(0, 0);
};
window.coreToggleMetric = id => {
  const su = setup();
  su.picks = su.picks.includes(id) ? su.picks.filter(x => x !== id) : [...su.picks, id];
  save(); render();
};
window.coreSearch = v => {
  R.q = v;
  render();
  const n = document.getElementById('mq');
  if (n) { n.focus(); const p = v.length; n.selectionStart = n.selectionEnd = p; }
};
window.coreVal = (id, field, raw) => {
  const su = setup();
  su.vals[id] = su.vals[id] || {};
  if (!String(raw).trim()) { su.vals[id][field] = null; save(); return; }
  const v = parseCore(id, raw);
  if (!Number.isFinite(v)) return;
  su.vals[id][field] = v;
  save();
};
window.coreWeekly = n => {
  const v = Math.max(1, Math.min(7, n));
  if (!S.onboarded) { setup().weekly = v; save(); render(); return; }
  S.core.weeklyGoal = v; save(); render();
};
window.corePickHabit = id => {
  const su = setup();
  su._habitTouched = true;
  if (su.habits.includes(id)) su.habits = su.habits.filter(x => x !== id);
  else if (su.habits.length >= 3) return toast('Start with 3. You can earn another slot later.');
  else su.habits = [...su.habits, id];
  save(); render();
};
window.coreFinish = () => {
  harvestSetupInputs();
  const su = setup();
  if (su.picks.length < 1) return toast('Pick at least one metric');
  for (const id of su.picks) {
    const b = su.vals[id] && su.vals[id].base;
    if (b == null || !Number.isFinite(+b)) return toast(`Enter a starting value for ${coreDef(id).name}`);
  }
  if (su.habits.length !== 3) return toast('Pick 3 habits');
  S.name = (S.name || '').trim().slice(0, 24);
  S.onboarded = true;
  S.showAdvanced = false;
  if (!S.persona) S.persona = 'athlete';
  if (!S.depth) S.depth = 'detailed';
  if (!S.prostheticSet) { S.prosthetic = 'none'; S.prostheticSet = true; }
  S.core = {
    v: 4, started: today(), weeklyGoal: su.weekly, checkins: {},
    metrics: su.picks.map(id => {
      const base = +su.vals[id].base;
      const tgt = su.vals[id].target;
      return { id, baseline: base, current: base, best: base, target: tgt == null || tgt === '' || !Number.isFinite(+tgt) ? null : +tgt, scored: false };
    }),
  };
  S.habits.active = su.habits.slice();
  S.habits.slots = Math.max(3, S.habits.slots || 3);
  S.habits.start = today();
  S.habits.earnedSlots = S.habits.earnedSlots || 0;
  if (!Array.isArray(S.modeHistory)) S.modeHistory = [];
  S._setup = null;
  R.corePage = 'home';
  if (!track('onboarding_complete')) sessionFlags.onboarded = true;
  save();
  render();
  toast('You are set. A check-in takes about ten seconds.');
};
window.coreEditMetric = (id, field, raw) => {
  const m = (S.core.metrics || []).find(x => x.id === id);
  if (!m) return;
  if (field === 'target' && !String(raw).trim()) { m.target = null; save(); render(); return; }
  const v = parseCore(id, raw);
  if (!Number.isFinite(v)) return toast('Enter a number');
  if (field === 'baseline') {
    m.baseline = v;
    if (!m.scored) { m.current = v; m.best = v; }
  } else m.target = v;
  save(); render();
};
window.coreRemoveMetric = id => {
  S.core.metrics = (S.core.metrics || []).filter(m => m.id !== id);
  save(); render();
};
window.coreStartAdd = id => { R.addMetric = id; render(); };
window.coreConfirmAdd = () => {
  const id = R.addMetric;
  if (!id) return;
  const base = parseCore(id, ($('#add-base') || {}).value);
  if (!Number.isFinite(base)) return toast('Enter a starting value');
  const tgtRaw = ($('#add-tgt') || {}).value;
  const tgt = String(tgtRaw || '').trim() ? parseCore(id, tgtRaw) : null;
  if (tgt != null && !Number.isFinite(tgt)) return toast('Check the target');
  S.core.metrics.push({ id, baseline: base, current: base, best: base, target: tgt, scored: false });
  R.addMetric = null; R.q = '';
  save(); render();
  toast(`${coreDef(id).name} added. It joins the score after you log a value.`);
};
window.coreDropHabit = id => {
  if ((S.habits.active || []).filter(x => x !== 'trained').length <= 1 && id !== 'trained') return toast('Keep at least one habit');
  S.habits.active = (S.habits.active || []).filter(x => x !== id);
  save(); render();
};
window.setAdvanced = on => {
  S.showAdvanced = !!on;
  if (S.showAdvanced) {
    if (!S.persona) S.persona = 'athlete';
    unwrapBar();
    document.body.classList.remove('simple', 'onboard');
    R.tab = 'more'; R.more = 'settings';
    save();
    checkBadges();
    render();
    return;
  }
  R.corePage = 'settings';
  save();
  render();
};

if (typeof MORE !== 'undefined' && MORE.settings && !MORE.settings._v4) {
  const prevSettings = MORE.settings;
  MORE.settings = function () {
    return advancedToggle(true) + prevSettings.call(MORE);
  };
  MORE.settings._v4 = true;
}

window.coreApi = {
  metricScore, improvementRatio, targetPct, resultsOf, consistencyBetween, combineScores,
  scoresAsOf, liveScores, planStreak, classifyWeeksCovering, weeklyGoal, legacyToCore, coreDef, betterThan,
};
