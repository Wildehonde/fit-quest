// New user: sign-in page, setup, check-in, metric log, settings
const {chromium}=require('playwright');const {newUser,page,sql}=require('./lib');const assert=require('assert');
(async()=>{const b=await chromium.launch();const U=process.env.FQ_URL||'http://localhost:8787/?nosw';
 let p=await page(b,{});await p.goto(U);await p.waitForSelector('text=Email me a sign-in link');
 await p.screenshot({path:__dirname+'/out/signin.png'});
 await p.fill('input[name=email]','test@example.com');await p.click('text=Email me a sign-in link');await p.waitForSelector('text=Check your email');
 assert.equal(p.otp.email,'test@example.com');console.log('otp ok',p.otp);
 const u=newUser('new@example.com');p=await page(b,{user:u});await p.goto(U);await p.waitForSelector("text=Let's set you up");
 await p.screenshot({path:__dirname+'/out/setup.png',fullPage:true});
 await p.fill('form input[name=name] >> nth=0','Sam');
 for(const h of ['7h+ sleep','No alcohol','2L water'])await p.waitForSelector(`.chip:has(:checked):has-text("${h}")`);await p.waitForSelector('text=3 picked');
 await p.click('.chip:has-text("2L water")');await p.waitForSelector('text=2 picked');await p.click('.chip:has-text("2L water")');await p.waitForSelector('text=3 picked');await p.click('.snav button:has-text("Next")');
 await p.click('.chip:has-text("Body weight")');await p.fill('#mfields [name=baseline]','92.5');await p.fill('#mfields [name=target]','85');
 await p.click('button:has-text("Start")');await p.waitForSelector('text=Overall score');
 const ms=sql(`select name||' '||unit||' '||better||' '||baseline||' '||target from metrics where user_id='${u.id}'`);console.log('habits',sql(`select string_agg(name,',') from habits where user_id='${u.id}'`),'metrics',ms);assert.equal(ms,'Body weight kg down 92.5 85');
 await p.click('.item.plan button:has-text("Done")');await p.click('.item:has-text("7h+ sleep")');
 const btn=await p.textContent('button:has-text("Save today")');console.log('btn',btn);
 await p.click('button:has-text("Save today")');await p.waitForSelector('button:has-text("Saved for today")');
 console.log('checkin',sql(`select status||' '||session_type||' '||array_length(habit_ids,1)||' '||xp_granted::text from checkins where user_id='${u.id}'`),'xp',sql(`select xp from profiles where user_id='${u.id}'`));
 await p.click('.m button:has-text("Log")');await p.fill('.logrow input','91.8');await p.click('.logrow button');await p.waitForSelector('text=New best!');
 console.log('xp after pb',sql(`select xp from profiles where user_id='${u.id}'`));await p.click('text=Nice');
 await p.click('text=Plan this week');await p.click('form button:has-text("Save plan")');await p.waitForTimeout(500);
 console.log('plan',sql(`select status||' '||days::text from plans where user_id='${u.id}'`));
 await p.click('header button:has-text("Settings")');await p.waitForSelector('.sheet h2:has-text("Settings")');await p.screenshot({path:__dirname+'/out/settings.png'});
 await p.click('.sheet .chip:has-text("8k steps")');await p.waitForTimeout(500);console.log('habits now',sql(`select count(*) from habits where user_id='${u.id}'`));
 await p.click('.sheet .x');
 // grid tick on a past day is disabled (started today); reload shows saved state
 await p.reload();await p.waitForSelector('text=Overall score');console.log('header',(await p.textContent('header')).replace(/\s+/g,' '));
 console.log('errors',p.errors);await b.close()})().catch(e=>{console.error(e);process.exit(1)});
