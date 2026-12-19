// Fix a past day (trained/rest/not logged, session, habits, no XP), unlogged numbers score 0, morning reminder prompts.
const {chromium}=require('playwright');const {newUser,page,sql}=require('./lib');const assert=require('assert');
const U=process.env.FQ_URL||'http://localhost:8787/';
(async()=>{const b=await chromium.launch();
 const u=newUser('past@example.com');const id=u.id;
 sql(`update profiles set display_name='Sam',weekly_goal=4,xp=500,created_at='2026-11-20' where user_id='${id}';
  insert into habits(user_id,name,icon,active_from,sort_order) values ('${id}','7h+ sleep','😴','2026-11-20',0),('${id}','2L water','💧','2026-11-20',1);
  insert into checkins(user_id,day,status,session_type) values ('${id}','2026-12-14','trained','Gym'),('${id}','2026-12-15','rest',null);
  insert into metrics(user_id,name,unit,better,baseline,target,created_at) values ('${id}','Deadlift','kg','up',100,140,'2026-11-20');`);
 const q=(d,c)=>sql(`select ${c} from checkins where user_id='${id}' and day='${d}'`),xp=()=>+sql(`select xp from profiles where user_id='${id}'`);
 const clock='2026-12-19T08:00:00+02:00'; // Saturday
 let p=await page(b,{user:u,clock});await p.goto(U+'?nosw');await p.waitForSelector('text=Overall score');
 // unlogged number: 0, counts in Results
 assert.match(await p.textContent('.m .s'),/^0log to score/);assert.match(await p.textContent('.parts'),/^0Results/);
 // past days in This week are buttons; today and future are not
 assert.equal(await p.locator('#week button.day').count(),5);
 await p.screenshot({path:__dirname+'/out/past-week-desktop.png'});
 await p.click('#week button.day:has-text("Thu")');await p.waitForSelector('#dayed h2:has-text("Thu 17 Dec")');
 await p.click('#dayed button:has-text("Trained")');await p.click('#dayed .chip:has-text("Run")');await p.click('#dayed .item:has-text("2L water")');
 await p.waitForFunction(()=>V.pending===0&&/Saved/.test(document.querySelector('#dayed .tstatus').textContent));
 await p.screenshot({path:__dirname+'/out/past-day-desktop.png'});
 const water=sql(`select id from habits where user_id='${id}' and name='2L water'`);
 assert.equal(q('2026-12-17',`status||' '||session_type||' '||array_to_string(habit_ids,',')`),`trained Run ${water}`);assert.equal(xp(),500);
 // step back a day: Wed → Rest, then Not logged
 await p.click('#dayed button[aria-label="Day before"]');await p.waitForSelector('#dayed h2:has-text("Wed 16 Dec")');
 await p.click('#dayed button:has-text("Rest")');await p.waitForFunction(()=>V.pending===0);assert.equal(q('2026-12-16','status'),'rest');
 await p.click('#dayed button:has-text("Not logged")');await p.waitForFunction(()=>V.pending===0);assert.equal(q('2026-12-16','status'),'skipped');
 await p.click('#dayed button:has-text("Rest")');await p.waitForFunction(()=>V.pending===0);
 await p.click('#dayed button:has-text("Done")');
 assert.match(await p.textContent('#week'),/Thu✓Run/);assert.match(await p.textContent('#week'),/Wed☾Rest/);
 // 14 days back is the limit
 await p.click('#week button.day:has-text("Mon")');for(let i=0;i<9;i++){const bt=p.locator('#dayed button[aria-label="Day before"]');if(await bt.isDisabled())break;await bt.click();}
 assert.match(await p.textContent('#dayed h2'),/Sat 5 Dec/);assert.ok(await p.locator('#dayed button[aria-label="Day before"]').isDisabled());
 await p.click('.sheet .x');
 // failed save: rolls back and says so
 await p.route('**/rest/v1/checkins**',r=>r.request().method()==='GET'?r.fallback():r.abort());
 await p.click('#week button.day:has-text("Fri")');await p.click('#dayed button:has-text("Trained")');await p.waitForSelector("text=Couldn't save that");
 assert.equal(await p.getAttribute('#dayed button:has-text("Trained")','aria-pressed'),'false');await p.unroute('**/rest/v1/checkins**');await p.click('.sheet .x');
 // phone
 const ph=await page(b,{user:u,clock,viewport:{width:390,height:844}});await ph.goto(U+'?nosw');await ph.waitForSelector('text=Overall score');
 await ph.locator('#week').scrollIntoViewIfNeeded();await ph.screenshot({path:__dirname+'/out/past-week-phone.png'});
 await ph.click('#week button.day:has-text("Thu")');await ph.waitForSelector('#dayed');await ph.waitForTimeout(300);await ph.screenshot({path:__dirname+'/out/past-day-phone.png'});
 // Monday: yesterday is last week, so a "fix yesterday" link
 const mo=await page(b,{user:u,clock:'2026-12-21T08:00:00+02:00'});await mo.goto(U+'?nosw');await mo.waitForSelector('text=Overall score');
 await mo.click('#week .fixnote button:has-text("fix yesterday")');await mo.waitForSelector('#dayed h2:has-text("Sun 20 Dec")');
 // morning reminder: offered under the coach note when the browser supports push (service worker on)
 sql(`insert into coach_notes(user_id,day,kind,body) values ('${id}','2026-12-19','morning','Morning Sam. Thursday''s run is in.\n\nGym today, or a 20-minute walk.')`);
 const pp=await page(b,{user:u,clock,init:()=>Object.defineProperty(Notification,'permission',{get:()=>'default'})});await pp.goto(U); // headless Chromium reports 'denied'; a real browser starts at 'default'
 await pp.waitForSelector('.pushask button:has-text("Turn on")');
 await pp.screenshot({path:__dirname+'/out/push-ask-desktop.png'});
 await pp.click('header button:has-text("Settings")');await pp.waitForSelector('.pushbox button:has-text("Turn on reminders")');await pp.locator('.pushbox').screenshot({path:__dirname+'/out/push-settings.png'});
 await pp.click('.sheet .x');await pp.click('.pushask button:has-text("Not now")');assert.equal(await pp.locator('.pushask').count(),0);
 const errs=[...p.errors,...ph.errors,...mo.errors,...pp.errors].filter(e=>!/Failed to load resource|net::ERR_FAILED|Failed to fetch/.test(e));
 console.log('errors',errs);assert.equal(errs.length,0);console.log('past-day ok');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
