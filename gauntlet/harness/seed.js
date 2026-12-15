// Deterministic seed data for the gauntlet harness. Synthetic people only.
// Clock: Tuesday 15 Dec 2026, 07:30 in Africa/Johannesburg.
const crypto = require('crypto');
const { sql } = require('../../tests/lib');

const CLOCK = '2026-12-15T07:30:00+02:00';
const TZ = 'Africa/Johannesburg';
const TODAY = '2026-12-15';

let seedN = 1;
const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };
const q = s => `'${String(s).replace(/'/g, "''")}'`;
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const uid = () => crypto.randomUUID();

function user(email) { const id = uid(); sql(`insert into auth.users values ('${id}', ${q(email)})`); return { id, email }; }
function profile(u, { name, goal = 4, xp = 0, created = TODAY }) {
  sql(`insert into profiles (user_id, display_name, weekly_goal, xp, timezone, created_at) values ('${u.id}', ${q(name)}, ${goal}, ${xp}, '${TZ}', '${created}T06:00:00+02:00')
       on conflict (user_id) do update set display_name=excluded.display_name, weekly_goal=excluded.weekly_goal, xp=excluded.xp, timezone=excluded.timezone, created_at=excluded.created_at`);
}
function habit(u, name, icon, from, order) { const id = uid(); sql(`insert into habits (id, user_id, name, icon, sort_order, active_from) values ('${id}', '${u.id}', ${q(name)}, ${q(icon)}, ${order}, '${from}')`); return id; }
function metric(u, m, created) { const id = uid(); sql(`insert into metrics (id, user_id, name, unit, better, baseline, target, created_at) values ('${id}', '${u.id}', ${q(m.name)}, ${q(m.unit)}, '${m.better}', ${m.baseline}, ${m.target == null ? 'null' : m.target}, '${created}T06:00:00+02:00')`); return id; }
function entry(u, mid, day, v) { sql(`insert into metric_entries (user_id, metric_id, day, value, created_at) values ('${u.id}', '${mid}', '${day}', ${v}, '${day}T08:00:00+02:00')`); }
function checkin(u, day, status, session, hids) {
  sql(`insert into checkins (user_id, day, status, session_type, habit_ids, xp_granted) values ('${u.id}', '${day}', '${status}', ${session ? q(session) : 'null'}, '{${hids.join(',')}}', '{"checkin":true,"session":${status === 'trained'},"habits":[${hids.map(h => `"${h}"`).join(',')}]}')`);
}
function plan(u, ws, days, status, source, changes = []) { sql(`insert into plans (user_id, week_start, days, status, source, habit_changes) values ('${u.id}', '${ws}', ${q(JSON.stringify(days))}, '${status}', '${source}', ${q(JSON.stringify(changes))})`); }
function note(u, day, kind, body) { sql(`insert into coach_notes (user_id, day, kind, body) values ('${u.id}', '${day}', '${kind}', ${q(body)})`); }

// A person six weeks in: mostly consistent, a wobble last week, a coach recap with a suggested plan for this week.
function returning(opts = {}) {
  seedN = 7;
  const u = user(`alex-${uid().slice(0, 6)}@example.com`), start = '2026-11-02';
  profile(u, { name: opts.name || 'Alex', goal: 4, xp: 2465, created: start });
  const H = (opts.habits || [['7h+ sleep', '😴'], ['2L water', '💧'], ['8k steps', '👟'], ['10 min mobility', '🧘']]).map(([n, i], k) => habit(u, n, i, start, k));
  const ms = opts.metrics || [
    { name: 'Body weight', unit: 'kg', better: 'down', baseline: 84.0, target: 78, path: [83.6, 83.1, 82.9, 82.4, 82.0, 81.6] },
    { name: '5 km time', unit: 'time', better: 'down', baseline: 1710, target: 1500, path: [1695, 1668, 1650, 1641, 1615] },
    { name: 'Push-ups', unit: 'reps', better: 'up', baseline: 20, target: 40, path: [22, 25, 24, 28, 31] },
  ];
  for (const m of ms) { const id = metric(u, m, start); m.path.forEach((v, i) => entry(u, id, addDays(start, 6 + i * 7), v)); }
  const types = ['Gym', 'Run', 'Gym', 'Ride'];
  for (let d = start; d < '2026-12-14'; d = addDays(d, 1)) {
    const dow = (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7, wobble = d >= '2026-12-07' && d <= '2026-12-13';
    const train = [0, 1, 3, 5].includes(dow) && rnd() > (wobble ? 0.55 : 0.12);
    const skipDay = rnd() < (wobble ? 0.3 : 0.08);
    if (skipDay && !train) continue;
    const hids = H.filter(() => rnd() > (wobble ? 0.45 : 0.2));
    checkin(u, d, train ? 'trained' : 'rest', train ? types[dow % 4] : null, hids);
  }
  checkin(u, '2026-12-14', 'trained', 'Gym', H.slice(0, 2));
  note(u, '2026-12-13', 'recap', opts.recap || 'Solid week on habits, but training slipped to 2 of 4 sessions. Your 5 km is still trending the right way: 26:55, down from 28:30.\n\nThis week, front-load it. Run Tuesday while the legs are fresh and keep Saturday as the long ride.');
  plan(u, '2026-12-14', { mon: 'Gym', tue: 'Run', wed: 'Rest', thu: 'Gym', fri: 'Rest', sat: 'Ride', sun: 'Rest' }, 'suggested', 'coach', [{ add: 'No screens after 10pm', icon: '📵' }]);
  note(u, TODAY, 'morning', opts.morning || 'Run day. Yesterday\'s gym session puts you at 1 of 4 already. Keep today easy: 30 minutes at a pace you could chat at.\n\nYou\'ve hit water five days running. Keep it going.');
  return u;
}
// Setup finished today with nothing tracked yet.
function empty() {
  const u = user(`new-${uid().slice(0, 6)}@example.com`);
  profile(u, { name: 'Sam', goal: 3, created: TODAY });
  checkin(u, TODAY, 'skipped', null, []);
  sql(`update checkins set xp_granted='{}' where user_id='${u.id}'`);
  return u;
}
function fresh() { const u = user(`fresh-${uid().slice(0, 6)}@example.com`); return u; }
function long() {
  return returning({
    name: 'Maximiliana Wolfeschlegelstein',
    habits: [['Seven or more hours of sleep every night', '😴'], ['Two litres of water', '💧'], ['8k steps', '👟'], ['10 min mobility', '🧘'], ['No alcohol on weeknights', '🚫'], ['Protein target', '🍗'], ['Read 10 pages', '📖'], ['No screens after 10pm', '📵']],
    metrics: [
      { name: 'Body weight', unit: 'kg', better: 'down', baseline: 84.0, target: 78, path: [83.6, 83.1, 82.9, 82.4, 82.0, 81.6] },
      { name: '5 km time', unit: 'time', better: 'down', baseline: 1710, target: 1500, path: [1695, 1668, 1650, 1641, 1615] },
      { name: 'Push-ups in one set without stopping', unit: 'reps', better: 'up', baseline: 20, target: 40, path: [22, 25, 24, 28, 31] },
      { name: 'Resting heart rate', unit: 'bpm', better: 'down', baseline: 64, target: 55, path: [63, 62, 62, 60] },
      { name: 'Plank hold', unit: 's', better: 'up', baseline: 60, target: null, path: [70, 75, 90] },
      { name: 'Waist', unit: 'cm', better: 'down', baseline: 92, target: 86, path: [] },
    ],
    morning: 'Run day, and a big one for the streak. Yesterday\'s gym session puts you at 1 of 4 already, which is a better start than last week, when Monday and Tuesday both slipped.\n\nKeep today easy: 30 to 40 minutes at a pace you could chat at. If the legs feel heavy from the squats, swap for a brisk walk and still tick it off.\n\nWater is at five days running, sleep at four. Mobility is the one that keeps dropping out; ten minutes after the run would close the loop.',
  });
}
module.exports = { CLOCK, TZ, TODAY, returning, empty, fresh, long };
