// Challenge, badges, goal ask and phone tabs on a returning user (gauntlet seed, Tue 15 Dec 2026).
const {chromium}=require('playwright');const {page,sql}=require('./lib');const S=require('../gauntlet/harness/seed');const assert=require('assert');
const U=(process.env.FQ_URL||'http://localhost:8787/')+'?nosw',O=__dirname+'/out/';
(async()=>{const b=await chromium.launch();const u=S.returning();
 sql(`update profiles set weekly_goal=5 where user_id='${u.id}'`);
 const go=async vp=>{const p=await page(b,{user:u,clock:S.CLOCK,viewport:vp});await p.goto(U);await p.waitForSelector(vp.width<820?'section.today':'.pcard');await p.waitForTimeout(300);return p;};
 let p=await go({width:1440,height:900});
 // goal ask: last two weeks under 5
 assert.match(await p.textContent('.goalask'),/Two weeks under your goal/);await p.locator('#week').screenshot({path:O+'goal-ask.png'});
 // badges
 assert.match(await p.textContent('.badges'),/of 12 badges/);await p.click('.badges');await p.waitForSelector('.bgrid');await p.screenshot({path:O+'badges.png'});await p.click('.sheet .x');
 // start a challenge
 await p.locator('.chal').screenshot({path:O+'challenge-start.png'});
 await p.click('.chal label:has-text("30")');await p.click('.chal label:has-text("Steady")');await p.click('.chal button:has-text("Start today")');await p.waitForSelector('.chal.on');
 assert.equal(JSON.parse(sql(`select challenge::text from profiles where user_id='${u.id}'`)).days,30);
 assert.match(await p.textContent('.chal'),/0of 30/);
 // finish today perfectly: today counts
 await p.click('.item.plan button:has-text("Done")');for(const h of ['7h+ sleep','2L water','8k steps','10 min mobility'])await p.click(`section.today .item:has-text("${h}")`);
 await p.waitForFunction(()=>V.pending===0);await p.waitForSelector('.chal:has-text("Today counts")');assert.match(await p.textContent('.chal'),/1of 30/);
 // lower the goal
 await p.click('.goalask button:has-text("Aim for 4")');await p.waitForFunction(()=>!document.querySelector('.goalask'));assert.equal(sql(`select weekly_goal from profiles where user_id='${u.id}'`),'4');
 // mid-challenge view: pretend it started 12 days ago
 sql(`update profiles set challenge=jsonb_set(challenge,'{start}','"2026-12-10"') where user_id='${u.id}'`);
 p=await go({width:1440,height:900});await p.locator('.chal').screenshot({path:O+'challenge-on.png'});await p.screenshot({path:O+'game-desktop.png'});
 // phone tabs
 const ph=await go({width:390,height:844});assert.equal(await ph.locator('.pcard').count(),0);await ph.screenshot({path:O+'tab-today.png'});
 await ph.click('.tabs button:has-text("Progress")');await ph.waitForSelector('.pcard');await ph.screenshot({path:O+'tab-progress.png'});
 await ph.evaluate(()=>scrollTo(0,600));await ph.screenshot({path:O+'tab-progress-2.png'});
 await ph.click('.tabs button:has-text("History")');await ph.waitForSelector('.hgrid');await ph.screenshot({path:O+'tab-history.png'});
 console.log('errors',p.errors,ph.errors);assert.equal(p.errors.length+ph.errors.length,0);console.log('game ok');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
