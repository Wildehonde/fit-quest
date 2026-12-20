// Edit a goal: set a target from Today, change name/start/target in Settings, bad targets are refused, clearing works
const {chromium}=require('playwright');const {newUser,page,sql}=require('./lib');const assert=require('assert');
(async()=>{const b=await chromium.launch();const U=process.env.FQ_URL||'http://localhost:8787/?nosw';
 const u=newUser('goal@example.com');const q=s=>sql(`select ${s} from metrics where user_id='${u.id}'`);
 for(const [vp,tag] of [[{width:1280,height:900},'desktop'],[{width:390,height:844,deviceScaleFactor:2},'phone']]){
  const p=await page(b,{user:u,viewport:vp});await p.goto(U);
  if(tag==='desktop'){
   await p.waitForSelector("text=Let's set you up");await p.fill('form input[name=name] >> nth=0','Matt');await p.click('.snav button:has-text("Next")');
   await p.click('.chip:has-text("Body weight")');await p.fill('#mfields [name=baseline]','92.5');await p.click('button:has-text("Start")');
  }
  if(tag==='phone'){await p.waitForSelector('.tabs');await p.click('.tabs button:has-text("Progress")');} // numbers live on the Progress tab on a phone
  await p.waitForSelector('.pcard');
  if(tag==='desktop'){
   assert.equal(q("coalesce(target::text,'none')"),'none');
   await p.locator('.m').scrollIntoViewIfNeeded();await p.screenshot({path:__dirname+`/out/goal-before-${tag}.png`});
   await p.click('.m button:has-text("Set a target")');await p.waitForSelector('form.medit');
   assert.equal(await p.evaluate(()=>document.activeElement.name),'target');
   assert.equal(await p.inputValue('.medit [name=baseline]'),'92.5');
   await p.fill('.medit [name=target]','95');await p.click('.medit button:has-text("Save")');await p.waitForSelector('text=target has to be below');
   assert.equal(q("coalesce(target::text,'none')"),'none');
   await p.fill('.medit [name=target]','85');await p.screenshot({path:__dirname+`/out/goal-edit-${tag}.png`});
   await p.click('.medit button:has-text("Save")');await p.waitForSelector('.sheet .srow:has-text("target 85")');
   assert.equal(q("name||' '||baseline||' '||target"),'Body weight 92.5 85');
   await p.screenshot({path:__dirname+`/out/goal-saved-settings-${tag}.png`});
   // edit everything else, then clear the target
   await p.click('.sheet .srow button:has-text("Edit")');await p.fill('.medit [name=name]','Weight');await p.fill('.medit [name=baseline]','93');await p.fill('.medit [name=target]','84');
   await p.click('.medit button:has-text("Save")');await p.waitForSelector('.sheet .srow:has-text("Weight")');assert.equal(q("name||' '||baseline||' '||target"),'Weight 93 84');
   await p.click('.sheet .srow button:has-text("Edit")');await p.fill('.medit [name=target]','');await p.click('.medit button:has-text("Save")');await p.waitForSelector('.sheet .srow:has-text("no target")');
   assert.equal(q("coalesce(target::text,'none')"),'none');
   await p.click('.sheet .srow button:has-text("Edit")');await p.fill('.medit [name=name]','Body weight');await p.fill('.medit [name=baseline]','92.5');await p.fill('.medit [name=target]','85');await p.click('.medit button:has-text("Save")');await p.waitForSelector('.sheet .srow:has-text("target 85")');
   await p.click('.sheet .x');
  }
  await p.locator('.m').scrollIntoViewIfNeeded();await p.screenshot({path:__dirname+`/out/goal-after-${tag}.png`});
  if(tag==='phone'){await p.click('.m button:has-text("Change")');await p.waitForSelector('form.medit');await p.locator('form.medit').scrollIntoViewIfNeeded();await p.screenshot({path:__dirname+`/out/goal-edit-${tag}.png`});}
  console.log(tag,'errors',p.errors);await p.close();
 }
 await b.close();console.log('ok')})().catch(e=>{console.error(e);process.exit(1)});
