const crypto=require('crypto');const {execSync}=require('child_process');
const SECRET='fitquest-local-test-secret-0123456789abcdef', REF='lqvsdfhahrjrzudhezmx';
const b64=o=>Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url');
function jwt(p){const h=b64({alg:'HS256',typ:'JWT'}),b=b64(p);return `${h}.${b}.${crypto.createHmac('sha256',SECRET).update(h+'.'+b).digest('base64url')}`;}
function sql(q){return execSync(`psql -h /tmp -p 5499 -U postgres -At -v ON_ERROR_STOP=1`,{input:q}).toString().trim();}
function newUser(email){const id=crypto.randomUUID();sql(`insert into auth.users values ('${id}','${email}')`);return {id,email};}
function session(user){const now=Math.floor(Date.now()/1000),tok=jwt({sub:user.id,email:user.email,role:'authenticated',aud:'authenticated',exp:now+86400*400});
  return {access_token:tok,refresh_token:'r',token_type:'bearer',expires_in:86400*400,expires_at:now+86400*400,user:{id:user.id,email:user.email,aud:'authenticated',role:'authenticated'}};}
async function page(browser,{user,viewport={width:1440,height:900},init,clock}={}){
  const ctx=await browser.newContext({viewport,deviceScaleFactor:viewport.width<600?2:1});
  const p=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));p.on('console',m=>{if(m.type()==='error')p.errors.push(m.text())});
  if(clock) await p.clock.setFixedTime(new Date(clock));
  await p.route(`https://${REF}.supabase.co/**`,async route=>{
    const r=route.request(),u=new URL(r.url());
    if(u.pathname.startsWith('/rest/v1')){const h={...r.headers()};delete h.apikey;delete h.host;
      const res=await route.fetch({url:'http://localhost:3001'+u.pathname.slice(8)+u.search,headers:h});return route.fulfill({response:res});}
    if(u.pathname==='/auth/v1/user') return route.fulfill({json:{id:user.id,email:user.email,aud:'authenticated',role:'authenticated'}});
    if(u.pathname==='/auth/v1/otp'){p.otp=JSON.parse(r.postData()||'{}');return route.fulfill({json:{}});}
    if(u.pathname==='/auth/v1/verify'){const b=JSON.parse(r.postData()||'{}');p.verify=b; // code 123456 is right, anything else is wrong
      if(b.token!=='123456')return route.fulfill({status:403,json:{code:'otp_expired',error_code:'otp_expired',msg:'Token has expired or is invalid'}});
      const id=sql(`select id from auth.users where email='${b.email}'`)||newUser(b.email).id;user={id,email:b.email};
      return route.fulfill({json:session(user)});}
    return route.fulfill({status:204,body:''});
  });
  if(user) await p.addInitScript(([k,v])=>{localStorage.setItem(k,v)},[`sb-${REF}-auth-token`,JSON.stringify(session(user))]);
  if(init) await p.addInitScript(init);
  return p;
}
module.exports={jwt,sql,newUser,page};
