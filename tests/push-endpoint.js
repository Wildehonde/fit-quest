// Stands in for a browser push service (FCM, Apple): checks the VAPID signature and decrypts the message
// with the device's private key, as a phone would. Needs http_ece (npm i http_ece, then NODE_PATH to it).
const http=require('http'),crypto=require('crypto'),ece=require('http_ece'),fs=require('fs');
const dev=crypto.createECDH('prime256v1');dev.generateKeys();const authSecret=crypto.randomBytes(16);
fs.writeFileSync('/tmp/push-device.json',JSON.stringify({p256dh:dev.getPublicKey().toString('base64url'),auth:authSecret.toString('base64url')}));
const vapidPub=process.env.VAPID_PUBLIC_KEY;
http.createServer((req,res)=>{let b=[];req.on('data',c=>b.push(c)).on('end',()=>{
  const out={path:req.url,status:201};
  try{
    if(req.url.startsWith('/gone')){res.statusCode=410;out.status=410;}
    else{
      const m=/^vapid t=([^,]+), k=(.+)$/.exec(req.headers.authorization||'');if(!m)throw new Error('no vapid header');
      const [h,p,s]=m[1].split('.');if(m[2]!==vapidPub)throw new Error('wrong k');
      const pub=Buffer.from(vapidPub,'base64url'),key=crypto.createPublicKey({key:{kty:'EC',crv:'P-256',x:pub.subarray(1,33).toString('base64url'),y:pub.subarray(33).toString('base64url')},format:'jwk'});
      out.sig=crypto.verify('sha256',Buffer.from(h+'.'+p),{key,dsaEncoding:'ieee-p1363'},Buffer.from(s,'base64url'));
      out.claims=JSON.parse(Buffer.from(p,'base64url'));out.headers={enc:req.headers['content-encoding'],ttl:req.headers.ttl};
      out.payload=JSON.parse(ece.decrypt(Buffer.concat(b),{version:'aes128gcm',privateKey:dev,authSecret}).toString());
      res.statusCode=201;
    }
  }catch(e){out.error=String(e.message);res.statusCode=400;out.status=400;}
  fs.appendFileSync('/tmp/push-received.jsonl',JSON.stringify(out)+'\n');res.end();
});}).listen(3005,()=>console.log('push endpoint on 3005'));
