// New user: sign-in page, setup, check-in, metric log, settings
const {chromium}=require('playwright');const {newUser,page,sql}=require('./lib');const assert=require('assert');
(async()=>{const b=await chromium.launch();const U=process.env.FQ_URL||'http://localhost:8787/?nosw';
 let p=await page(b,{});await p.goto(U);await p.waitForSelector('text=Email me a sign-in code');
 await p.screenshot({path:__dirname+'/out/signin.png'});
 await p.fill('input[name=email]','test@example.com');await p.click('text=Email me a sign-in code');await p.waitForSelector('text=Check your email');
 assert.equal(p.otp.email,'test@example.com');console.log('otp ok',p.otp);
 await p.screenshot({path:__dirname+'/out/signin-code.png'});
 await p.fill('input[name=code]','111111');await p.click('button:has-text("Sign in")');await p.waitForSelector("text=That code didn't work");
 await p.fill('input[name=code]','123 456');await p.click('button:has-text("Sign in")');await p.waitForSelector("text=Let's set you up");
 assert.deepEqual([p.verify.email,p.verify.token,p.verify.type],['test@example.com','123456','email']);console.log('code sign-in ok');
 const u=newUser('new@example.com');p=await page(b,{user:u});await p.goto(U);await p.waitForSelector("text=Let's set you up");
 await p.screenshot({path:__dirname+'/out/setup.png',fullPage:true});
 await p.fill('form input[name=name] >> nth=0','Sam');
 for(const h of ['7h+ sleep','No alcohol','2L water'])await p.waitForSelector(`.chip:has(:checked):has-text("${h}")`);await p.waitForSelector('text=3 of 3 picked');
 await p.click('.chip:has-text("2L water")');await p.waitForSelector('text=2 of 3 picked');await p.click('.chip:has-text("2L water")');await p.waitForSelector('text=3 of 3 picked');await p.click('.snav button:has-text("Next")');
 await p.click('.chip:has-text("Body weight")');await p.fill('#mfields [name=baseline]','92.5');await p.fill('#mfields [name=target]','85');
 await p.click('button:has-text("Start")');await p.waitForSelector('.pcard');
 const ms=sql(`select name||' '||unit||' '||better||' '||baseline||' '||target from metrics where user_id='${u.id}'`);console.log('habits',sql(`select string_agg(name,',') from habits where user_id='${u.id}'`),'metrics',ms);assert.equal(ms,'Body weight kg down 92.5 85');
 // check-in saves on every tap: no Save button
 const saved=()=>p.waitForFunction(()=>window.V&&V.pending===0&&/Saved/.test((document.querySelector('#tstatus')||{}).textContent||''));
 const q1=s=>sql(`select ${s} from checkins where user_id='${u.id}'`),xpNow=()=>+sql(`select xp from profiles where user_id='${u.id}'`);
 await p.waitForSelector('#tstatus:has-text("Tap what you did today")');assert.equal(await p.locator('button:has-text("Save today")').count(),0);assert.equal(q1('count(*)'),'0');
 await p.click('.item.plan button:has-text("Done")');await p.click('.item:has-text("7h+ sleep")');await saved();
 const sleepId=sql(`select id from habits where user_id='${u.id}' and name='7h+ sleep'`);
 console.log('checkin',q1(`status||' '||coalesce(session_type,'-')||' '||array_to_string(habit_ids,',')||' '||xp_granted::text`),'xp',xpNow());
 assert.equal(q1('status'),'trained');assert.equal(q1(`array_to_string(habit_ids,',')`),sleepId);
 assert.deepEqual(JSON.parse(q1('xp_granted::text')),{checkin:true,session:true,habits:[sleepId]});assert.equal(xpNow(),55);
 assert.match(await p.textContent('#tstatus'),/Saved · \+55 XP today/);
 await p.click('.item.plan button:has-text("Swap")');await p.click('.sheet .chip:has-text("Run")');await saved();
 assert.equal(q1(`status||' '||session_type`),'trained Run');assert.equal(xpNow(),55);
 // rapid taps are queued, not dropped
 const slow=async r=>{if(r.request().method()!=='GET')await new Promise(f=>setTimeout(f,400));await r.fallback();};await p.route('**/rest/v1/checkins**',slow);
 await p.click('.item:has-text("No alcohol")');await p.click('.item:has-text("2L water")');assert.ok(await p.evaluate(()=>V.pending>0),'second tap landed while saving');
 assert.equal(await p.locator('.today .item[aria-pressed="true"]').count(),3);await saved();await p.unroute('**/rest/v1/checkins**',slow);
 assert.equal(q1('array_length(habit_ids,1)'),'3');assert.equal(xpNow(),80); // +15 perfect day
 await p.waitForSelector('.wb:has-text("Perfect day")');assert.equal(JSON.parse(q1('xp_granted::text')).perfect,true);
 // a reload keeps the ticks
 await p.reload();await p.waitForSelector('.pcard');
 assert.equal(await p.locator('.today .item[aria-pressed="true"]').count(),3);assert.equal(await p.getAttribute('.item.plan button:has-text("Done")','aria-pressed'),'true');
 assert.match(await p.textContent('.item.plan'),/Run done/);
 // unticking saves too, and never takes XP back
 await p.click('.item:has-text("2L water")');await saved();assert.equal(q1('array_length(habit_ids,1)'),'2');assert.equal(xpNow(),80);
 assert.equal(q1('status'),'trained');
 await p.click('.m button:has-text("Log")');await p.fill('.logrow input','91.8');await p.click('.logrow button');await p.waitForSelector('text=New best!');
 console.log('xp after pb',sql(`select xp from profiles where user_id='${u.id}'`));await p.click('text=Nice');
 await p.click('text=Plan this week');await p.click('form button:has-text("Save plan")');await p.waitForTimeout(500);
 console.log('plan',sql(`select status||' '||days::text from plans where user_id='${u.id}'`));
 await p.click('header button:has-text("Settings")');await p.waitForSelector('.sheet h2:has-text("Settings")');await p.screenshot({path:__dirname+'/out/settings.png'});
 await p.waitForSelector('.sheet h3:has-text("3 of 3 slots")');await p.waitForSelector('.sheet >> text=All slots full');assert.equal(await p.locator('.sheet .chip:has-text("8k steps")').count(),0);
 await p.click('.sheet .x');
 // grid tick on a past day is disabled (started today); reload shows saved state
 await p.reload();await p.waitForSelector('.pcard');console.log('header',(await p.textContent('header')).replace(/\s+/g,' '));
 console.log('errors',p.errors);await b.close()})().catch(e=>{console.error(e);process.exit(1)});
