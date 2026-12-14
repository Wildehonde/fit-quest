/* Fit Quest v5: bring v4 data (localStorage key `fitquest-v2`, or its exported JSON) into Supabase.
   Runs once per account; days that already exist are left as they are. */

// v4 metric ids -> [name, unit ('time' = seconds shown as m:ss), better ('up'|'down'), icon]
const V4_DEFS = {"weight": ["Body weight", "kg", "down", "⚖️"], "rhr": ["Resting heart rate", "bpm", "down", "❤️"], "sleep": ["Sleep", "h", "up", "😴"], "ftp": ["FTP", "W", "up", "🚴"], "run_400": ["400 m", "time", "down", "🏃"], "run_1k": ["1 km", "time", "down", "🏃"], "run_mile": ["1 mile", "time", "down", "🏃"], "run_3k": ["3 km", "time", "down", "🏃"], "run_5k": ["5 km", "time", "down", "🏃"], "run_parkrun": ["parkrun 5 km", "time", "down", "🏃"], "run_10k": ["10 km", "time", "down", "🏃"], "run_15k": ["15 km", "time", "down", "🏃"], "run_21": ["Half marathon 21.1 km", "time", "down", "🏃"], "run_42": ["Marathon 42.2 km", "time", "down", "🏃"], "run_far30": ["Furthest in 30 min", "km", "up", "🏃"], "run_far60": ["Furthest in 60 min", "km", "up", "🏃"], "cyc_ftp": ["FTP", "W", "up", "🚴"], "cyc_5s": ["5s peak power", "W", "up", "🚴"], "cyc_1min": ["1-min power", "W", "up", "🚴"], "cyc_5min": ["5-min power", "W", "up", "🚴"], "cyc_20min": ["20-min power", "W", "up", "🚴"], "cyc_tt10": ["10 km TT", "time", "down", "🚴"], "cyc_tt20": ["20 km TT", "time", "down", "🚴"], "cyc_tt40": ["40 km TT", "time", "down", "🚴"], "cyc_100": ["100 km ride", "time", "down", "🚴"], "swim_50": ["50 m", "time", "down", "🏊"], "swim_100": ["100 m", "time", "down", "🏊"], "swim_200": ["200 m", "time", "down", "🏊"], "swim_400": ["400 m", "time", "down", "🏊"], "swim_750": ["750 m (sprint tri)", "time", "down", "🏊"], "swim_1500": ["1.5 km (Olympic tri)", "time", "down", "🏊"], "swim_1900": ["1.9 km (70.3)", "time", "down", "🏊"], "swim_3800": ["3.8 km (Ironman)", "time", "down", "🏊"], "swim_css": ["CSS pace / 100 m", "time", "down", "🏊"], "row_500": ["500 m erg", "time", "down", "🚣"], "row_2k": ["2 km erg", "time", "down", "🚣"], "row_5k": ["5 km erg", "time", "down", "🚣"], "row_10k": ["10 km erg", "time", "down", "🚣"], "bw_pushup": ["Max push-ups", "reps", "up", "🤸"], "bw_pullup": ["Max pull-ups", "reps", "up", "🤸"], "bw_chinup": ["Max chin-ups", "reps", "up", "🤸"], "bw_dips": ["Max dips", "reps", "up", "🤸"], "bw_plank": ["Plank hold", "s", "up", "🤸"], "bw_side": ["Side plank hold", "s", "up", "🤸"], "bw_wallsit": ["Wall sit hold", "s", "up", "🤸"], "str_squat_1": ["Back squat 1RM", "kg", "up", "🏋️"], "str_squat_5": ["Back squat 5RM", "kg", "up", "🏋️"], "str_deadlift_1": ["Deadlift 1RM", "kg", "up", "🏋️"], "str_deadlift_5": ["Deadlift 5RM", "kg", "up", "🏋️"], "str_trapdl_1": ["Trap-bar deadlift 1RM", "kg", "up", "🏋️"], "str_trapdl_5": ["Trap-bar deadlift 5RM", "kg", "up", "🏋️"], "str_bench_1": ["Bench press 1RM", "kg", "up", "🏋️"], "str_bench_5": ["Bench press 5RM", "kg", "up", "🏋️"], "str_ohp_1": ["Overhead press 1RM", "kg", "up", "🏋️"], "str_ohp_5": ["Overhead press 5RM", "kg", "up", "🏋️"], "str_row_1": ["Barbell row 1RM", "kg", "up", "🏋️"], "str_row_5": ["Barbell row 5RM", "kg", "up", "🏋️"], "str_legpress_1": ["Leg press 1RM", "kg", "up", "🏋️"], "str_legpress_5": ["Leg press 5RM", "kg", "up", "🏋️"], "str_rdl_1": ["Romanian deadlift 1RM", "kg", "up", "🏋️"], "str_rdl_5": ["Romanian deadlift 5RM", "kg", "up", "🏋️"], "str_hip_1": ["Hip thrust 1RM", "kg", "up", "🏋️"], "str_hip_5": ["Hip thrust 5RM", "kg", "up", "🏋️"]};
const V4_HABITS = { sleep7: ['7h+ sleep', '😴'], noalc: ['No alcohol', '🚫'], clean: ['Ate clean', '🥗'], steps: ['10k steps', '👟'], water: ['3L water', '💧'],
  protein: ['Protein target', '🍗'], mobility: ['10 min mobility', '🧘'], read: ['Read 10 pages', '📖'] };

function readV4Local() { try { const s = JSON.parse(localStorage.getItem('fitquest-v2') || 'null'); return s && s.core && s.core.v >= 4 ? s : null; } catch { return null; } }
function v4Available() { return !!readV4Local() && !localStorage.getItem('fitquest-v5-imported'); }
window.importV4FromBrowser = () => { const s = readV4Local(); if (s) importV4(s); };
window.importV4FromFile = file => {
  if (!file) return;
  file.text().then(t => {
    let s; try { s = JSON.parse(t); } catch { toast('That file is not a Fit Quest export'); return; }
    if (!s || !s.core || !(s.core.v >= 4)) { toast('That file is from before v4. Open it in the old app once, export again, then try.'); return; }
    importV4(s);
  });
};

function importV4(S) {
  closeModal();
  run(async () => {
    const core = S.core, days = Object.keys(core.checkins || {}).sort();
    const first = [core.started, days[0], today()].filter(Boolean).sort()[0];
    // profile
    const patch = { weekly_goal: clamp(+core.weeklyGoal || 4, 1, 7), xp: Math.max(D.profile.xp, Math.round(+S.xp || 0)) };
    if (!D.profile.display_name && S.name) patch.display_name = String(S.name).slice(0, 40);
    let r = await sb.from('profiles').update(patch).eq('user_id', user.id); if (r.error) throw r.error; Object.assign(D.profile, patch);
    // habits
    const wish = Object.fromEntries(((S.habits && S.habits.wishlist) || []).map(w => [w.id, [w.label, '✨']]));
    const hmap = {};
    for (const id of ((S.habits && S.habits.active) || []).filter(id => id !== 'trained')) {
      const [name, icon] = V4_HABITS[id] || wish[id] || (id === 'skin' ? ['Daily care', '🧴'] : [id, '✅']);
      const have = D.habits.find(h => h.name === name && !h.active_to);
      if (have) { hmap[id] = have.id; continue; }
      await insertHabit(name, icon, first);
      hmap[id] = D.habits[D.habits.length - 1].id;
    }
    // metrics + entries
    const mmap = {};
    for (const m of core.metrics || []) {
      const def = V4_DEFS[m.id] || [m.id, '', 'up', '📌'];
      if (!Number.isFinite(+m.baseline)) continue;
      r = await sb.from('metrics').insert({ user_id: user.id, name: def[0], unit: def[1], better: def[2], baseline: +m.baseline, target: m.target == null || m.target === '' ? null : +m.target }).select().single();
      if (r.error) throw r.error; D.metrics.push(r.data); mmap[m.id] = r.data;
    }
    const entries = [];
    for (const d of days) for (const [id, v] of Object.entries(core.checkins[d].values || {})) if (mmap[id] && Number.isFinite(+v)) entries.push({ user_id: user.id, metric_id: mmap[id].id, day: d, value: +v });
    for (const m of core.metrics || []) if (mmap[m.id] && m.scored && !entries.some(e => e.metric_id === mmap[m.id].id) && Number.isFinite(+m.current)) entries.push({ user_id: user.id, metric_id: mmap[m.id].id, day: today(), value: +m.current });
    if (entries.length) { r = await sb.from('metric_entries').insert(entries).select(); if (r.error) throw r.error; D.entries.push(...r.data); D.entries.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0); }
    // check-ins (XP already counted in the imported total)
    const rows = days.filter(d => !D.checkins[d]).map(d => {
      const c = core.checkins[d], hab = (c.habits || []).map(id => hmap[id]).filter(Boolean);
      return { user_id: user.id, day: d, status: c.trained === true ? 'trained' : c.trained === false ? 'rest' : 'skipped', session_type: null, habit_ids: hab,
        xp_granted: { checkin: true, session: c.trained === true, habits: hab, imported: true } };
    });
    for (let i = 0; i < rows.length; i += 200) {
      r = await sb.from('checkins').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,day', ignoreDuplicates: true }).select(); if (r.error) throw r.error;
      for (const row of r.data) D.checkins[row.day] = row;
    }
    localStorage.setItem('fitquest-v5-imported', new Date().toISOString());
    V.draft = null;
    toast(`Brought over ${rows.length} days, ${Object.keys(hmap).length} habits and ${Object.keys(mmap).length} metrics`);
  });
}
