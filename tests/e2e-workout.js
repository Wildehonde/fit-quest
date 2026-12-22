// Set-by-set workout logging: first workout, last time's numbers, new best, resume, failed save, yesterday's workout, table not there yet.
const {chromium}=require('playwright');const {page,sql}=require('./lib');const S=require('../gauntlet/harness/seed');const assert=require('assert');
const U=(process.env.FQ_URL||'http://localhost:8787/')+'?nosw',O=__dirname+'/out/';
const at=t=>new Date(`2026-12-15T${t}:00+02:00`);
(async()=>{const b=await chromium.launch();const vp={width:390,height:844};
 const go=async(u,o={})=>{const p=await page(b,{user:u,clock:S.CLOCK,viewport:vp,...o});p.setDefaultTimeout(8000);await p.goto(U);await p.waitForSelector('section.today');return p;};
 const shot=(p,n)=>p.waitForTimeout(900).then(()=>p.screenshot({path:O+n+'.png'}));
 const xp=u=>+sql(`select xp from profiles where user_id='${u.id}'`),row=u=>JSON.parse(sql(`select coalesce(json_agg(w order by started_at desc),'[]') from workouts w where user_id='${u.id}'`));

 // 1. someone's first workout
 const n=S.empty();let p=await go(n);await p.click('text=Start workout');await p.waitForSelector('.ex.none');await shot(p,'w-first');
 await p.click('.ex.none .did');await p.click('.px:has(b:text-is("Squat"))');await p.click('.pdone .fin');assert.match(await p.textContent('.exh'),/Squat.*Set 1 of 3.*first time/s);
 await p.click('.wk .add:has-text("Add exercise")');await p.fill('#pq','Dips <b>x');await p.click('.own button:has-text("Body weight")');await p.click('.pdone .fin');assert.match(await p.textContent('.li'),/Dips <b>x/);
 await p.click('.now .did');await p.clock.setFixedTime(at('07:50'));await p.click('.now .did');
 assert.equal(await p.locator('.pr').count(),0,'no best on a first time');await p.click('.ab .f'); // finish with 2 of 3 ticked
 assert.match(await p.textContent('.exh'),/Dips/);assert.equal(await p.locator('.fld').count(),1,'body weight has reps only');
 await p.click('.fin');assert.match(await p.textContent('.tri'),/2sets.*20minutes.*\+50XP/s);await p.click('#wksave');await p.waitForSelector('section.today');
 let w=row(n);assert.equal(w.length,1);assert.deepEqual(w[0].exercises,[{m:['Quads'],name:'Squat',next:null,sets:[[8,40],[8,40]],step:2.5},{name:'Dips <b>x',next:null,sets:[],step:0}]);
 assert.equal(sql(`select status||session_type from checkins where user_id='${n.id}' and day='${S.TODAY}'`),'trainedGym');assert.equal(xp(n),50);
 assert.match(await p.textContent('.item.plan'),/Gym done.*2 sets in 20 minutes/s);assert.equal(await p.locator('.start').count(),0);assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('fq-workout')).length),0);
 const errs=[...p.errors];

 // 2. a returning user with a past workout
 const u=S.returning();sql(`update plans set days=jsonb_set(days,'{tue}','"Gym"') where user_id='${u.id}'`);
 const same=(n,r,k)=>Array.from({length:n},()=>[r,k]),ex=(name,step,sets,next=null)=>({name,step,sets,next});
 const past=(day,list)=>sql(`insert into workouts(user_id,day,started_at,ended_at,exercises) values('${u.id}','${day}','${day}T06:00:00+02','${day}T07:00:00+02','${JSON.stringify(list)}')`);
 past('2026-12-08',[ex('Overhead cable triceps extension',2.5,same(5,12,17.5))]);
 past('2026-12-14',[ex('Pull-ups',0,same(3,8,0)),ex('Overhead cable triceps extension',2.5,same(5,12,20),22.5),ex('Lateral raise',1,same(3,12,8)),ex('Leg press',5,same(4,10,100),105)]);
 p=await go(u);const before=xp(u);await shot(p,'w-1-today');await p.click('.start');
 for(let i=0;i<3;i++)await p.click('.now .did');await p.click('.ab .f');
 assert.match(await p.textContent('.exh'),/triceps.*Set 1 of 5.*last 5×12 · 20 kg/s);assert.match(await p.textContent('.tip'),/Try 22.5 kg/);
 await p.fill('.now #wr0','15');await p.click('.now .did'); // typing then tapping Set done is one tap
 assert.equal(await p.locator('.sr.ok').count(),1);assert.equal(await p.inputValue('#wr4'),'15','carries to later sets');
 await p.click('.now .fld:nth-child(2) button:last-of-type');assert.equal(await p.inputValue('#wk1'),'22.5');assert.equal(await p.inputValue('#wk0'),'20');await p.click('.now .fld:nth-child(2) button:first-of-type');
 await p.click('.now .did');await p.clock.setFixedTime(at('07:58'));await shot(p,'w-2-logging');
 // closed mid-workout: it comes back where it was
 await p.reload();await p.waitForSelector('.wk .now');assert.match(await p.textContent('.now'),/Set 3/);
 await p.click('.back');await p.click('text=Resume workout');await p.click('.now .did');await p.click('.now .did');
 await p.evaluate(()=>scrollTo(0,330));await shot(p,'w-3-scrolled');
 const pin=await p.evaluate(()=>[document.querySelector('.exh').getBoundingClientRect().top,document.querySelector('.wh').getBoundingClientRect().bottom]);assert.ok(Math.abs(pin[0]-pin[1])<1,'header stays pinned');
 await p.click('.now .did');await p.waitForSelector('.fx',{state:'attached'});await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(400);await p.screenshot({path:O+'w-4-best.png'});assert.match(await p.textContent('.bl'),/1,500 kg total, up 300/);
 // edit a ticked set, untick and retick, add and remove a set
 await p.fill('#wr0','14');await p.click('.ab button:has-text("Add set")');assert.match(await p.textContent('.bl'),/up 280/);assert.equal(await p.locator('.sets>div').count(),6);await p.click('.ab button:has-text("Remove last")');
 await p.fill('#wr0','15');await p.press('#wr0','Tab');await p.click('.ab .f');
 await p.click('.rm');assert.match(await p.textContent('.exh'),/Leg press/); // lateral raise removed from today
 await p.click('.li:has-text("Pull-ups")');assert.match(await p.textContent('.exh'),/Pull-ups/);await p.click('.ab .f');
 await p.waitForTimeout(500);await p.evaluate(()=>scrollTo(0,9999));await shot(p,'w-5-done');
 await p.click('.wk .add:has-text("Add exercise")');await shot(p,'w-7-add');await p.click('.sheet .x');
 // the save fails, then works: one row, XP once
 await p.click('.fin');await p.waitForSelector('#wksave');await shot(p,'w-6-summary');
 let down=true;await p.route('**/rest/v1/checkins*',r=>down&&r.request().method()==='POST'?r.abort():r.fallback());
 await p.click('#wksave');await p.waitForSelector('#toast.on:has-text("safe on this device")');assert.equal(xp(u),before);
 down=false;await p.click('#wksave');await p.waitForSelector('section.today');w=row(u);assert.equal(w.length,3);assert.equal(xp(u),before+50);
 assert.deepEqual(w[0].exercises.map(e=>[e.name,e.sets.length,e.next]),[['Pull-ups',3,null],['Overhead cable triceps extension',5,22.5],['Leg press',0,null]]);
 await p.waitForTimeout(3300);await shot(p,'w-8-today-after');const netErr=p.errors.filter(e=>!/ERR_FAILED|Failed to fetch|FetchError|TypeError/.test(e));errs.push(...netErr);

 // 3. left open overnight: saved to the day it happened, no XP
 sql(`delete from checkins where user_id='${u.id}' and day='${S.TODAY}'`);sql(`delete from workouts where user_id='${u.id}' and day='${S.TODAY}'`);
 p=await go(u);await p.click('.start');await p.click('.now .did');await p.clock.setFixedTime(new Date('2026-12-16T08:00:00+02:00'));await p.reload();
 await p.click("text=Finish Tue 15 Dec's workout");await p.click('.fin');assert.match(await p.textContent('.tri'),/1sets.*1minutes/s);const x0=xp(u);await p.click('#wksave');await p.waitForSelector('section.today');
 assert.equal(row(u)[0].day,S.TODAY);assert.equal(xp(u),x0);assert.equal(sql(`select status from checkins where user_id='${u.id}' and day='${S.TODAY}'`),'trained');errs.push(...p.errors);
 // discard
 p.on('dialog',d=>d.accept());await p.click('text=Swap');await p.click('.chip:has-text("Gym")');await p.click('.start');await p.click('.add:has-text("Discard")');await p.waitForSelector('section.today');assert.equal(await p.locator('text=Resume workout').count(),0);

 // 4. small phone, desktop and dark
 for(const [name,v,dark] of [['360',{width:360,height:740}],['desktop',{width:1440,height:900}],['dark',vp,true]]){
  sql(`delete from checkins where user_id='${u.id}' and day='${S.TODAY}'`);sql(`delete from workouts where user_id='${u.id}' and day='${S.TODAY}'`);
  p=await go(u,{viewport:v,init:dark?()=>localStorage.setItem('fq-theme','dark'):undefined});await shot(p,`w-${name}-today`);await p.click('.start');await p.click('.li:has-text("Leg press")');await p.click('.tip');await p.click('.now .did');await shot(p,`w-${name}`);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),v.width);errs.push(...p.errors);
  if(name==='dark'){await p.click('.fin');await shot(p,'w-dark-summary');}
 }
 // 5. before the SQL has run: the app works and offers no Start
 p=await page(b,{user:u,clock:S.CLOCK,viewport:vp});await p.route('**/rest/v1/workouts*',r=>r.fulfill({status:404,json:{code:'PGRST205',message:'Could not find the table'}}));await p.goto(U);await p.waitForSelector('section.today');assert.equal(await p.locator('.start').count(),0);
 console.log('errors',errs);assert.equal(errs.length,0);console.log('workout ok');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
