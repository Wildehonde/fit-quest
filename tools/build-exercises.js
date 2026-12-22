// Builds exercises.json (what the exercise picker loads) from MoveKit's open exercise data, CC BY 4.0.
//   curl -O https://raw.githubusercontent.com/movekit-dev/exercise-database/<commit>/data/exercises.json
//   node tools/build-exercises.js exercises.json <commit>
// Only the text data is used. MoveKit's videos and pictures are not covered by that licence and never go in the app.
const fs = require('fs'), path = require('path');
const [, , src, commit] = process.argv, all = JSON.parse(fs.readFileSync(src, 'utf8')).exercises;
// Short names for the everyday ones; the full name stays searchable.
const SHORT = {
  'Barbell Bench Press': 'Bench press', 'Barbell Squat': 'Squat', 'Barbell Deadlift': 'Deadlift', 'Dumbbell Seated Overhead Press': 'Shoulder press', 'Lat Pulldown': 'Lat pulldown',
  'Machine Seated Cable Row': 'Seated cable row', 'Machine Leg Press': 'Leg press', 'Dumbbell Curl': 'Dumbbell curl', 'Dumbbell Lateral Raise': 'Lateral raise', 'Pull Ups': 'Pull-ups', 'Push Up': 'Push-ups',
  'Barbell Romanian Deadlift': 'Romanian deadlift', 'Dumbbell Incline Bench Press': 'Incline dumbbell press', 'Standing Calf Raise (Machine)': 'Calf raise', 'Cable Rope Overhead Tricep Extension': 'Triceps extension',
};
const PROPER = new Set('Romanian Bulgarian Smith Cossack Copenhagen Arnold Zottman Bayesian Jefferson Nordic Turkish Pendlay Russian Spanish Hindu Swiss Pallof Kroc Zercher Svend Superman Hammer Strength Meadows Tate Larsen Anderson Cuban Peterson Poliquin Sorenson Sissy'.split(' '));
const sentence = s => s.split(' ').map((w, i) => i === 0 || /\d|^[A-Z]{2,}|^[A-Z]-|^[A-Z]$|^EZ/.test(w) || (PROPER.has(w.replace(/[^A-Za-z]/g, '')) && (w !== 'Hammer' || / \(?Hammer Strength/.test(s))) ? (i ? w : w.replace(/-[A-Z](?=[a-z])/g, c => c.toLowerCase())) : w.toLowerCase()).join(' ');
const GEAR = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Kettlebell', 'Band', 'Body weight', 'Suspension', 'Other'];
const gear = q => { const m = { Barbell: 0, Dumbbell: 1, Machine: 2, 'Cable Machine': 3, Kettlebell: 4, Band: 5, 'Suspension Straps': 7, Bodyweight: 6 }; for (const k of Object.keys(m)) if (q.includes(k)) return m[k]; return 8; };
const PLAIN = { Trapezius: 'Traps', Quadriceps: 'Quads', Tibialis: 'Shins', 'Lower Back': 'Lower back' }; // plain words for the muscles
const source = [...new Set(all.flatMap(x => x.primaryMuscles))].sort(), muscles = source.map(m => PLAIN[m] || m);
const idx = l => (l || []).map(m => source.indexOf(m)).filter(i => i >= 0);
const keep = x => !x.movementPattern.every(p => p === 'Cardio' || p === 'Stretch') || /burpee|squat thrust|jefferson/i.test(x.name); // runs, rides and stretches aren't sets and reps
const rows = all.filter(keep).map(x => {
  const g = gear(x.equipment), timed = /plank|\bhold\b|hang$|isometric/i.test(x.name) && !/raise/i.test(x.name);
  const step = timed ? 0 : /weighted/i.test(x.name) ? 2.5 : /leg press|deadlift/i.test(x.name) && [0, 2].includes(g) ? 5 : [2.5, 2, 2.5, 2.5, 2, 0, 0, 0, x.equipment.includes('Weight Plate') ? 2.5 : 0][g];
  const name = SHORT[x.name] || sentence(x.name), also = [...new Set([...(SHORT[x.name] ? [x.name] : []), ...(x.aliases || [])])].filter(a => a.toLowerCase() !== name.toLowerCase());
  return [name, also.join('|'), idx(x.primaryMuscles), idx(x.secondaryMuscles), g, step, timed ? 1 : 0];
}).sort((a, b) => a[0].localeCompare(b[0]));
const missing = Object.keys(SHORT).filter(n => !all.some(x => x.name === n)); if (missing.length) throw new Error('Not in the source: ' + missing);
const names = rows.map(r => r[0].toLowerCase()); if (new Set(names).size !== names.length) throw new Error('Duplicate names: ' + names.filter((n, i) => names.indexOf(n) !== i));
fs.writeFileSync(path.join(__dirname, '..', 'exercises.json'), `{"credit":"Exercise data by MoveKit (https://movekit.com), licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Names shortened, equipment grouped, cardio and stretches left out.","source":"github.com/movekit-dev/exercise-database@${commit}",\n"muscles":${JSON.stringify(muscles)},\n"gear":${JSON.stringify(GEAR)},\n"list":[\n${rows.map(r => JSON.stringify(r)).join(',\n')}\n]}\n`);
console.log(rows.length, 'exercises');
