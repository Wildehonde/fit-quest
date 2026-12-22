// Saved routines and the exercise picker: set up a split, start in one tap, rotation, edit, save a workout as a routine, search and filters, failures.
const {chromium}=require('playwright');const {page,sql}=require('./lib');const S=require('../gauntlet/harness/seed');const assert=require('assert');
const U=(process.env.FQ_URL||'http://localhost:8787/')+'?nosw',O=__dirname+'/out/',vp={width:390,height:844};
(async()=>{const b=await chromium.launch();const errs=[];
 const go=async(u,o={})=>{const p=await page(b,{user:u,clock:S.CLOCK,viewport:vp,...o});p.setDefaultTimeout(7000);p.on('dialog',d=>d.accept());await p.goto(U);await p.waitForSelector('section.today');return p;};
 const shot=(p,n)=>p.evaluate(()=>document.getElementById('toast').classList.remove('on')).then(()=>p.waitForTimeout(500)).then(()=>p.screenshot({path:O+n+'.png'}));
 const rows=u=>JSON.parse(sql(`select coalesce(json_agg(r order by sort_order),'[]') from routines r where user_id='${u.id}'`));
 const u=S.returning();sql(`update plans set days=jsonb_set(days,'{tue}','"Gym"') where user_id='${u.id}'`);
 let p=await go(u);await p.click('.rtset');await shot(p,'r-4-split');assert.equal(await p.locator('.rtcard.on').count(),3);
 await p.click('.rtp .fin');await p.waitForSelector('.rtrow');assert.deepEqual(rows(u).map(r=>r.name),['Push','Pull','Legs']);
 // edit Pull: rename, colour, steppers, reorder, remove, add from the picker
 await p.click('.ov[aria-label="Edit Pull"]');await p.fill('#rtname','Pull A');await p.click('.sw button[aria-label=Pink]');await p.click('.sw button[aria-label=Blue]');assert.equal(await p.inputValue('#rtname'),'Pull A');
 await p.click('.er:nth-child(2) .t');await p.click('.stps [aria-label="More sets"]');await p.click('.stps [aria-label="More kg"]');await shot(p,'r-3-edit');
 await p.click('[aria-label="Move Lat pulldown up"]');await p.click('[aria-label="Remove Pull-ups"]');
 await p.click('.rtp button:has-text("+ Add exercise")');await p.waitForSelector('.pchips');await shot(p,'r-5-picker');
 await p.fill('#pq','face pull');assert.match(await p.textContent('.px'),/face pull/i);await p.click('.px');assert.equal(await p.locator('.px.on').count(),1);await p.click('.px.on');assert.equal(await p.locator('.px.on').count(),0);await p.click('.px');
 await p.fill('#pq','rdl');assert.match(await p.textContent('.px'),/Romanian deadlift/); // an alias finds it
 await p.fill('#pq','');await p.click('.chip:text-is("Biceps")');await p.click('.chip:text-is("Cable")');const only=await p.locator('.px small').allInnerTexts();assert.ok(only.length>=3&&only.every(t=>/Biceps.*Cable/.test(t)),only.join());await shot(p,'r-6-filter');
 await p.fill('#pq','zzz');assert.match(await p.textContent('#pl'),/Nothing found.*Exercise data by MoveKit/s);await p.click('.pdone .fin');
 await p.click('.rtp .fin');await p.waitForSelector('.rtrow');let r=rows(u)[1];assert.equal(r.name,'Pull A');assert.equal(r.look.c,1);assert.deepEqual(r.exercises.slice(0,3).map(e=>[e.name,e.sets,e.kg]),[['Lat pulldown',3,40],['Seated cable row',4,42.5],['Dumbbell curl',3,10]]);assert.equal(r.exercises.length,4);
 await shot(p,'r-2-list');
 // one tap from Today
 await p.click('.back');await shot(p,'r-1-today');assert.match(await p.textContent('.item.plan'),/Push.*Next up · 5 exercises, about 45 minutes.*Start Push/s);assert.equal(await p.locator('.rttile').count(),2);
 await p.click('.start');assert.match(await p.textContent('.wh'),/Push/);assert.match(await p.textContent('.exh'),/Bench press/);
 await p.click('.now .did');await p.click('.back');assert.match(await p.textContent('.item.plan'),/Push.*In progress.*Resume workout/s);assert.equal(await p.locator('.rttile').count(),0);await p.click('.start');
 // swap an exercise mid-workout, then keep that for next time
 await p.click('.wk .add:has-text("Add exercise")');await p.fill('#pq','dead hang');await p.click('.px:has-text("Dead hang")');await p.click('.pdone .fin');await p.click('.li:has-text("Dead hang")');assert.match(await p.textContent('.now'),/sec/);
 await p.click('.now [aria-label="More sec"]');assert.equal(await p.inputValue('.now input'),'35');await p.click('.now .did');await p.click('.fin');await p.check('#rtkeep');await shot(p,'r-7-finish');await p.click('#wksave');await p.waitForSelector('section.today');
 assert.equal(rows(u)[0].exercises.at(-1).name,'Dead hang');assert.equal(rows(u)[0].exercises.length,6);assert.equal(rows(u)[0].exercises[0].sets,3,'untouched exercises keep their plan');
 assert.equal(sql(`select r.name from workouts w join routines r on r.id=w.routine_id where w.user_id='${u.id}'`),'Push');assert.match(await p.textContent('.item.plan'),/Push done.*2 sets/s);errs.push(...p.errors);
 // next day the rotation moves on
 p=await go(u,{clock:'2026-12-17T07:30:00+02:00'});await p.click('[data-k=swap]');await p.click('.chip:has-text("Gym")');assert.match(await p.textContent('.start'),/Start Pull A/);
 // start without a routine, save it as one; a failed save is retried without a second copy
 await p.click('.rthead button');await p.click('.dsh');await p.click('.ex.none .did');await p.click('.px:has(b:text-is("Bench press"))');await p.click('.pdone .fin');await p.click('.now .did');await p.click('.fin');await p.check('#rtkeep');await p.fill('#rtnew','Chest <b>');
 let down=true;await p.route('**/rest/v1/workouts*',q=>down&&q.request().method()==='POST'?q.abort():q.fallback());const seen=p.errors.length;await p.click('#wksave');await p.waitForSelector('#toast.on:has-text("safe on this device")');down=false;await p.click('#wksave');await p.waitForSelector('section.today');
 assert.deepEqual(rows(u).map(r=>r.name),['Push','Pull A','Legs','Chest <b>']);errs.push(...p.errors.slice(0,seen));
 // delete keeps past workouts; a run day shows no routines, Settings still opens them
 p=await go(u,{clock:'2026-12-18T07:30:00+02:00'});await p.click('[data-k=swap]');await p.click('.chip:has-text("Run")');assert.equal(await p.locator('.rttiles').count(),0);await p.click('.set');await p.click('text=Open routines');
 await p.click('.ov[aria-label="Edit Push"]');await p.click('text=Delete routine');await p.waitForSelector('.rtrow');assert.equal(await p.locator('.rtrow').count(),3);assert.equal(sql(`select count(*) from workouts where user_id='${u.id}'`),'2');errs.push(...p.errors);
 // the list can't load: common ones still work
 p=await page(b,{user:u,clock:S.CLOCK,viewport:{width:360,height:740}});await p.route('**/exercises.json',q=>q.abort());await p.goto(U);await p.waitForSelector('section.today');await p.evaluate(()=>{rt.blank();rt.more();});await p.waitForSelector('#pf:has-text("Couldn\'t load")');assert.ok(await p.locator('.px').count()>10);await p.click('.px');await p.click('.pdone .fin');await p.click('.er .t');await shot(p,'r-360');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
 // dark and desktop
 for(const [n,v,dark] of [['dark',vp,1],['desktop',{width:1440,height:900}]]){sql(`delete from checkins where user_id='${u.id}' and day='${S.TODAY}'`);p=await go(u,{viewport:v,init:dark?()=>localStorage.setItem('fq-theme','dark'):undefined});await shot(p,`r-${n}-today`);await p.click('.rthead button');await p.click('.ov');await shot(p,`r-${n}-edit`);await p.click('.wk .add');await p.waitForSelector('.pchips');await shot(p,`r-${n}-picker`);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),v.width);errs.push(...p.errors);}
 console.log('errors',errs);assert.equal(errs.length,0);console.log('routines ok');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
