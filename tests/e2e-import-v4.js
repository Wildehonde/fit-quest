// v4 user: import from this browser, then main page renders with history
const {chromium}=require('playwright');const {newUser,page,sql}=require('./lib');const fs=require('fs');
(async()=>{const b=await chromium.launch();const U=process.env.FQ_URL||'http://localhost:8787/?nosw';const v4=fs.readFileSync(__dirname+'/v4-fixture.json','utf8');
 const u=newUser('v4@example.com');const vp=process.argv[2]==='phone'?{width:390,height:844}:{width:1440,height:900};
 const p=await page(b,{user:u,viewport:vp});
 await p.addInitScript(s=>{if(!localStorage.getItem('fitquest-v2'))localStorage.setItem('fitquest-v2',s)},v4);
 await p.goto(U);await p.waitForSelector('text=Bring over my data');await p.click('text=Bring over my data');
 await p.waitForSelector('text=Overall score');await p.waitForTimeout(400);
 console.log('toast',await p.textContent('#toast'));
 console.log(sql(`select (select count(*) from checkins where user_id='${u.id}')||' checkins, '||(select count(*) from habits where user_id='${u.id}')||' habits, '||(select count(*) from metrics where user_id='${u.id}')||' metrics, '||(select count(*) from metric_entries where user_id='${u.id}')||' entries, xp '||(select xp from profiles where user_id='${u.id}')`));
 console.log('score',(await p.textContent('.score')).replace(/\s+/g,' '));
 console.log('import offered again?',await p.evaluate(()=>v4Available()));
 console.log('errors',p.errors);await b.close()})().catch(e=>{console.error(e);process.exit(1)});
