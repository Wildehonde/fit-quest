#!/bin/bash
# Morning reminder end to end: the coach function saves a note, then sends it as web push to each device.
# A local push endpoint decrypts it like a phone would. Also checks get_retention.
set -e
cd "$(dirname "$0")"
EMAIL=push@example.com
UID_=$(node -e "const {newUser}=require('./lib');console.log(newUser('$EMAIL').id)")
KEYS=$(node -e "const c=require('crypto');const k=c.generateKeyPairSync('ec',{namedCurve:'prime256v1'});const j=k.privateKey.export({format:'jwk'});console.log(Buffer.concat([Buffer.from([4]),Buffer.from(j.x,'base64url'),Buffer.from(j.y,'base64url')]).toString('base64url')+' '+j.d)")
export VAPID_PUBLIC_KEY=${KEYS% *} VAPID_PRIVATE_KEY=${KEYS#* }
rm -f /tmp/push-received.jsonl
NODE_PATH=/tmp/gtools/node_modules node push-endpoint.js & PE=$!; sleep 1
DEV=$(cat /tmp/push-device.json)
P=$(node -e "console.log(JSON.parse(process.argv[1]).p256dh)" "$DEV"); A=$(node -e "console.log(JSON.parse(process.argv[1]).auth)" "$DEV")
psql -h /tmp -p 5499 -U postgres -q -c "update profiles set display_name='Sam', timezone='Africa/Johannesburg', created_at=now()-interval '40 days' where user_id='$UID_';
insert into push_subscriptions(endpoint,user_id,p256dh,auth) values ('http://localhost:3005/phone','$UID_','$P','$A'),('http://localhost:3005/gone','$UID_','$P','$A');
insert into checkins(user_id,day,status) values ('$UID_',current_date-30,'trained'),('$UID_',current_date-2,'rest');"
SERVICE=$(node -e "console.log(require('./lib').jwt({role:'service_role',exp:Math.floor(Date.now()/1000)+3600}))")
node coach-proxy.js & PX=$!
KEY=test-connector-key-0123456789abcdef
SUPABASE_URL=http://localhost:3002 SUPABASE_SERVICE_ROLE_KEY=$SERVICE FITQUEST_CONNECTOR_KEY=$KEY FITQUEST_OWNER_EMAIL=$EMAIL \
  npx -y deno run --allow-net --allow-env ../supabase/functions/fitquest-coach/index.ts >/tmp/deno.log 2>&1 & DN=$!
trap "kill $PX $DN $PE 2>/dev/null" EXIT
for i in $(seq 1 60); do curl -s -o /dev/null localhost:8000 && break; sleep 1; done
call() { curl -s -m 30 -X POST "http://localhost:8000/?key=$KEY" -H 'content-type: application/json' -d "$1"; echo; }
echo "-- write_coach_note with notify:"; call '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"write_coach_note","arguments":{"kind":"morning","body":"Morning Sam. Rest went in on Thursday.\n\nGym today.","notify":"Gym today, or a 20-minute walk."}}}'
echo "-- received:"; cat /tmp/push-received.jsonl
echo "-- subscriptions left:"; psql -h /tmp -p 5499 -U postgres -At -c "select endpoint from push_subscriptions where user_id='$UID_'"
echo "-- recap without notify (first sentence):"; call '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"write_coach_note","arguments":{"kind":"recap","body":"Three sessions this week, one short. Water slipped.\n\nFocus: sleep."}}}'
tail -1 /tmp/push-received.jsonl
echo "-- get_retention:"; call '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_retention","arguments":{}}}' | head -c 900; echo
echo "-- retention not callable by a signed-in person:"; TOK=$(node -e "console.log(require('./lib').jwt({sub:'$UID_',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600}))")
curl -s -X POST localhost:3001/rpc/fitquest_retention -H "Authorization: Bearer $TOK" -H 'content-type: application/json' -d '{}'; echo
