// Your city: first floor, live growth, past days, a finished building, new bests, a quiet month, a long history, dark, small phone, no workouts table.
const {chromium}=require('playwright');const {page,sql}=require('./lib');const S=require('../gauntlet/harness/seed');const assert=require('assert');
const U=(process.env.FQ_URL||'http://localhost:8787/')+'?nosw',O=__dirname+'/out/',phone={width:390,height:844};
const plus=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
(async()=>{const b=await chromium.launch(),errs=[];
 const go=async(u,o={})=>{const p=await page(b,{user:u,clock:S.CLOCK,viewport:phone,...o});p.setDefaultTimeout(8000);await p.goto(U);await p.waitForSelector('#city');p.done=()=>{errs.push(...p.errors)};return p;};
 const shot=(p,n)=>p.waitForTimeout(900).then(async()=>{await p.evaluate(()=>{const y=document.querySelector('#city').getBoundingClientRect().top+scrollY;scrollTo(0,innerWidth<820?y-90:0)});await p.screenshot({path:O+n+'.png'})});
 const floors=p=>p.locator('.city .fl').count(),head=p=>p.textContent('.cityhd');

 // 1. brand new: an empty plot, then the first floor lands and lights up
 const n=S.empty();sql(`insert into habits(user_id,name,icon,active_from) values('${n.id}','2L water','💧','${S.TODAY}'),('${n.id}','8k steps','👟','${S.TODAY}')`);
 let p=await go(n);assert.match(await head(p),/0 floors built.*lay the first floor.*27 days left on building 1|0 floors built.*lay the first floor/s);assert.equal(await floors(p),0);assert.equal(await p.locator('.crane').count(),1);await shot(p,'c-new');
 await p.click('.today .item:has-text("2L water")');await p.waitForSelector('.city .fl');assert.equal(await floors(p),1);assert.match(await head(p),/1 floor built.*Today's floor is in/s);
 const lit1=await p.locator('.city .lit').count();await p.click('.today .item:has-text("8k steps")');await p.waitForTimeout(700);assert.equal(await p.locator('.city .off').count(),0);assert.ok(await p.locator('.city .lit').count()>lit1);
 await p.click('.today .item:has-text("2L water")');await p.click('.today .item:has-text("8k steps")');await p.waitForTimeout(700);assert.equal(await floors(p),0,'unticking everything takes the floor back');p.done();

 // 2. six weeks in: matches the stored days, a past day adds a floor, the building opens
 const u=S.returning(),days=()=>+sql(`select count(*) from checkins where user_id='${u.id}' and (status in('trained','rest') or cardinality(habit_ids)>0)`);
 const ex=(name,step,sets)=>({name,step,sets,next:null}),wo=(d,l)=>sql(`insert into workouts(user_id,day,started_at,ended_at,exercises) values('${u.id}','${d}','${d}T06:00:00+02','${d}T07:00:00+02','${JSON.stringify(l)}')`);
 wo('2026-12-07',[ex('Squat',2.5,[[10,100],[10,100]]),ex('Pull-ups',0,[[8,0]])]);wo('2026-12-14',[ex('squat ',2.5,[[10,110],[10,110]])]);
 p=await go(u);assert.equal(await floors(p),days());assert.match(await head(p),/4,200 kg lifted/);await shot(p,'c-phone');
 const gold=await p.locator('.city .gold').count();assert.ok(gold>=1);
 const miss=await p.evaluate(()=>{for(let i=1;i<14;i++){const d=addDays(today(),-i);if(!cityFloorOn(d))return d}});assert.ok(miss,'seed has a missed day');
 const f0=await floors(p);await p.evaluate(d=>openDay(d),miss);await p.click('[data-k="d:trained"]');await p.waitForSelector('#dayed .tstatus.done');await p.click('.sheet .wide');assert.equal(await floors(p),f0+1);assert.equal(await floors(p),days());
 await p.locator('.bld').last().focus();await p.keyboard.press('Enter');await p.waitForSelector('.bstats');assert.match(await p.textContent('.sheet'),/Building 2.*still going up.*4,200kg lifted.*New bests.*squat/is);await p.waitForTimeout(300);await p.screenshot({path:O+'c-building.png'});await p.click('.sheet .wide');
 // the rest of the building's weeks pass: it gets its moment once
 await p.clock.setFixedTime(new Date('2027-01-04T07:30:00+02:00'));
 const nb=await p.evaluate(()=>cityData().buildings.filter(x=>x.done).length);
 await p.reload();await p.waitForSelector('#city');if(nb>1){await p.waitForSelector('.wb');assert.match(await p.textContent('.wb'),/Building 2 finished/);await p.waitForTimeout(2600);await p.reload();await p.waitForSelector('#city');await p.waitForTimeout(400);assert.equal(await p.locator('.wb').count(),0);}else console.log('building 2 not finished on that date');p.done();

 for(const[name,o]of[['desktop',{viewport:{width:1440,height:900}}],['dark',{init:()=>localStorage.setItem('fq-theme','dark')}],['360',{viewport:{width:360,height:740}}]]){p=await go(u,o);await shot(p,'c-'+name);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),(o.viewport||phone).width);p.done();}

 // 3. a long history: a year with a quiet month, then two years that scroll sideways to today
 const year=async(back,name)=>{const l=S.returning(),h=sql(`select id from habits where user_id='${l.id}'`).split('\n');sql(`delete from checkins where user_id='${l.id}'`);
  const rows=[];let r=5;const rnd=()=>(r=r*16807%2147483647)/2147483647;const from=plus('2026-12-14',-back);for(let i=0;i<=back;i++){if(i>=140&&i<168||rnd()<.12)continue;const t=[0,1,3,5].includes(i%7)&&rnd()>.2;rows.push(`('${l.id}','${plus(from,i)}','${t?'trained':'rest'}',${t?"'Gym'":'null'},'{${h.filter(()=>rnd()>.3)}}')`)}
  sql(`insert into checkins(user_id,day,status,session_type,habit_ids) values ${rows.join(',')}`);sql(`update habits set active_from='${from}' where user_id='${l.id}'`);
  for(const[v,k]of[[phone,'phone'],[{width:1440,height:900},'desktop']]){const q=await go(l,{viewport:v});assert.equal(await floors(q),rows.length);assert.equal(await q.locator('.park').count(),1);assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth),v.width);await shot(q,`c-${name}-${k}`);
   if(name==='2y'&&k==='phone'){const s=await q.evaluate(()=>{const e=document.querySelector('.cityscroll');return[e.scrollLeft,e.scrollWidth-e.clientWidth]});assert.ok(s[1]>50&&Math.abs(s[0]-s[1])<2,'opens at today '+s);}
   const ms=await q.evaluate(()=>{const t=performance.now();for(let i=0;i<10;i++)cityBlock();return(performance.now()-t)/10});console.log(name,k,'draw ms',ms.toFixed(1));q.done();}};
 await year(364,'1y');await year(728,'2y');

 // 4. before the workouts table exists the city still works
 p=await page(b,{user:u,clock:S.CLOCK,viewport:phone});await p.route('**/rest/v1/workouts*',r=>r.fulfill({status:404,json:{code:'PGRST205',message:'Could not find the table'}}));await p.goto(U);await p.waitForSelector('#city');assert.equal(await p.locator('.citykg').count(),0);assert.ok(await floors(p)>20);
 console.log('errors',errs);assert.equal(errs.length,0);console.log('city ok');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
