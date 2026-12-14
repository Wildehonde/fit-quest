// Stands in for https://<project>.supabase.co for the Edge Function: /rest/v1 -> local PostgREST, /auth/v1/admin/users -> auth.users.
const http=require('http');const {sql}=require('./lib');
http.createServer((req,res)=>{
  if(req.url.startsWith('/auth/v1/admin/users')){const rows=sql(`select coalesce(json_agg(json_build_object('id',id,'email',email)),'[]') from auth.users`);res.setHeader('content-type','application/json');return res.end(JSON.stringify({users:JSON.parse(rows)}));}
  if(!req.url.startsWith('/rest/v1/')){res.statusCode=404;return res.end();}
  const h={...req.headers};delete h.host;delete h.apikey;
  const p=http.request({host:'localhost',port:3001,path:req.url.slice(8),method:req.method,headers:h},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});req.pipe(p);
}).listen(3002,()=>console.log('proxy on 3002'));
