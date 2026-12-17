// Friends: invite link, join after sign-in, board, sharing switch, remove, and what friends can't see.
const {chromium}=require('playwright');const {newUser,page,sql,jwt}=require('./lib');const assert=require('assert');
const U=process.env.FQ_URL||'http://localhost:8787/?nosw',O=__dirname+'/out/';
const PH={width:390,height:844};
function seed(u,name,{xp,goal=4,days=[]}){ // a set-up account with some training this week
  sql(`update profiles set display_name='${name}',weekly_goal=${goal},xp=${xp},created_at=now()-interval '20 days' where user_id='${u.id}';
    insert into habits(user_id,name,icon,active_from) values ('${u.id}','7h+ sleep','😴',current_date-20),('${u.id}','2L water','💧',current_date-20);
    ${days.map(d=>`insert into checkins(user_id,day,status,session_type) values ('${u.id}',current_date-${d},'trained','Gym');`).join('')}`);
}
const rest=async(u,path,opt={})=>{const r=await fetch('http://localhost:3001'+path,{...opt,headers:{Authorization:'Bearer '+jwt({sub:u.id,role:'authenticated'}),'Content-Type':'application/json',...(opt.headers||{})}});return {status:r.status,body:await r.json().catch(()=>null)};};
(async()=>{const b=await chromium.launch();
 const sam=newUser('sam@example.com'),jo=newUser('jo@example.com'),priya=newUser('priya@example.com');
 seed(sam,'Sam',{xp:1400,days:[1,2,3,4,5,6,7,8,9,10]});seed(priya,'Priya',{xp:3100,goal:5,days:[1,2]});
 // Sam: empty friends panel, then invite (turns sharing on)
 let a=await page(b,{user:sam});await a.goto(U);await a.waitForSelector('.friends');
 assert.match(await a.textContent('.friends'),/Invite a friend/);assert.equal(sql(`select share_with_friends from profiles where user_id='${sam.id}'`),'f');
 await a.locator('.friends').screenshot({path:O+'friends-empty.png'});
 await a.click('.friends button:has-text("Invite a friend")');await a.waitForSelector('#invlink');
 const link=await a.inputValue('#invlink');console.log('link',link);assert.match(link,/\?invite=[0-9a-f]{10}$/);
 assert.equal(sql(`select share_with_friends from profiles where user_id='${sam.id}'`),'t');
 assert.equal(JSON.parse(sql(`select shared_stats from profiles where user_id='${sam.id}'`)).streak>0,true);
 await a.screenshot({path:O+'friends-invite.png'});
 // Jo opens the link signed out: the sign-in page says a friend invited them
 const jlink=link+'&nosw';
 let j=await page(b,{});await j.goto(jlink);await j.waitForSelector('text=A friend invited you');
 assert.ok(!j.url().includes('invite='),'invite code is removed from the address bar');await j.screenshot({path:O+'friends-signin.png'});
 // Jo signed in (same browser storage keeps the code): setup first, then the invite banner
 j=await page(b,{user:jo,viewport:PH});await j.goto(jlink);await j.waitForSelector("text=Let's set you up");
 await j.fill('form input[name=name] >> nth=0','Jo');await j.click('.snav button:has-text("Next")');await j.click('button:has-text("Skip, add one later")');
 await j.waitForSelector('.invite');assert.match(await j.textContent('.invite'),/Sam invited you/);await j.screenshot({path:O+'friends-banner-phone.png'});
 await j.click('.invite button:has-text("Join Sam")');await j.waitForSelector('.friends .frow:has-text("Sam")');
 assert.equal(sql(`select count(*) from friend_links where (user_id='${sam.id}' and friend_id='${jo.id}') or (user_id='${jo.id}' and friend_id='${sam.id}')`),'2');
 assert.equal(sql(`select share_with_friends from profiles where user_id='${jo.id}'`),'t');assert.equal(await j.locator('.invite').count(),0);
 // Jo trains today: their snapshot updates
 await j.click('.item.plan button:has-text("Done")');await j.waitForFunction(()=>/Saved/.test(document.querySelector('#tstatus').textContent));
 await j.waitForTimeout(500);
 const js=JSON.parse(sql(`select shared_stats from profiles where user_id='${jo.id}'`));console.log('jo stats',js);assert.equal(js.sessions,1);
 // Priya joins Sam too (through the database function, as the app would)
 const pr=await rest(priya,'/rpc/accept_invite',{method:'POST',body:JSON.stringify({code:link.split('=')[1]})});assert.equal(pr.body,'Sam');
 sql(`update profiles set shared_stats='{"level":8,"streak":4,"sessions":2,"goal":5,"week_start":"${sql("select (date_trunc('week',current_date))::date")}","day":"${sql('select current_date')}"}' where user_id='${priya.id}'`);
 // Sam's board on desktop and phone
 await a.goto(U);await a.waitForSelector('.friends .frow:has-text("Jo")');
 const board=(await a.textContent('.friends')).replace(/\s+/g,' ');console.log('board',board);assert.match(board,/Jo.*1\/4/);assert.match(board,/Priya.*2\/5/);
 await a.locator('.friends').screenshot({path:O+'friends-board.png'});await a.screenshot({path:O+'friends-desktop.png',fullPage:true});
 let ap=await page(b,{user:sam,viewport:PH});await ap.goto(U);await ap.waitForSelector('.friends .frow:has-text("Jo")');
 await ap.locator('.friends').screenshot({path:O+'friends-board-phone.png'});
 // what a friend can and can't read
 let r=await rest(jo,`/profiles?user_id=eq.${sam.id}`);assert.deepEqual(r.body,[]);
 r=await rest(jo,`/checkins?user_id=eq.${sam.id}`);assert.deepEqual(r.body,[]);
 r=await rest(jo,`/habits?user_id=eq.${sam.id}`);assert.deepEqual(r.body,[]);
 r=await rest(jo,`/friend_links`);assert.equal(r.body.length,1,'Jo sees only own link rows');
 r=await rest(jo,'/rpc/friends_board',{method:'POST',body:'{}'});console.log('jo board',JSON.stringify(r.body));assert.deepEqual(Object.keys(r.body[0]).sort(),['friend_id','name','sharing','stats']);
 r=await rest(jo,`/friend_links`,{method:'POST',body:JSON.stringify({user_id:jo.id,friend_id:priya.id})});assert.ok(r.status>=400,'cannot add links directly: '+r.status);
 const anon=await fetch('http://localhost:3001/rpc/friends_board',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.ok(anon.status>=400,'anon blocked: '+anon.status);
 r=await rest(jo,'/rpc/accept_invite',{method:'POST',body:JSON.stringify({code:'nope000000'})});assert.equal(r.body,null);
 // Jo stops sharing in Settings: Sam sees "Not sharing" and no numbers
 await j.click('header button:has-text("Settings")');await j.waitForSelector('#set-friends');await j.locator('#set-friends').screenshot({path:O+'friends-settings.png'});
 await j.uncheck('#set-friends input[type=checkbox]');await j.waitForSelector('text=Friends can no longer see your week');
 r=await rest(sam,'/rpc/friends_board',{method:'POST',body:'{}'});const jr=r.body.find(x=>x.name==='Jo');assert.equal(jr.sharing,false);assert.equal(jr.stats,null);
 await a.reload();await a.waitForSelector('.frow.off:has-text("Jo")');
 // Sam removes Priya
 a.on('dialog',d=>d.accept());await a.click('header button:has-text("Settings")');await a.click('#set-friends .srow:has-text("Priya") button');
 await a.waitForFunction(()=>!document.querySelector('#set-friends').textContent.includes('Priya'));
 assert.equal(sql(`select count(*) from friend_links where user_id='${priya.id}' or friend_id='${priya.id}'`),'0');
 // a new link stops the old one working
 await a.click('#set-friends button:has-text("Invite a friend")');await a.click('button:has-text("Make a new link")');await a.waitForSelector('text=New link made');
 const nl=await a.inputValue('#invlink');assert.notEqual(nl,link);
 r=await rest(priya,'/rpc/accept_invite',{method:'POST',body:JSON.stringify({code:link.split('=')[1]})});assert.equal(r.body,null);
 // the page still works if the friends SQL hasn't been run
 sql(`revoke execute on function public.friends_board() from authenticated`);
 const c=await page(b,{user:priya});await c.goto(U);await c.waitForSelector('text=Overall score');assert.equal(await c.locator('.friends').count(),0);
 sql(`grant execute on function public.friends_board() to authenticated`);
 const errs=[...a.errors,...j.errors,...ap.errors].filter(e=>!/Failed to load resource/.test(e));console.log('errors',errs);assert.deepEqual(errs,[]);
 console.log('friends e2e ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
