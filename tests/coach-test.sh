#!/bin/bash
# Runs the coach Edge Function locally against the test database and calls each tool.
set -e
cd "$(dirname "$0")"
EMAIL=coach@example.com
UID_=$(node -e "const {newUser}=require('./lib');console.log(newUser('$EMAIL').id)")
psql -h /tmp -p 5499 -U postgres -q -c "update profiles set display_name='Sam', weekly_goal=4, timezone='Africa/Johannesburg' where user_id='$UID_';
insert into habits(user_id,name,icon,active_from) values ('$UID_','7h+ sleep','😴',current_date-20),('$UID_','No alcohol','🚫',current_date-20);
insert into checkins(user_id,day,status,session_type) select '$UID_', current_date-g, case when g%2=0 then 'trained' else 'rest' end, case when g%2=0 then 'Gym' end from generate_series(1,12) g;
insert into metrics(user_id,name,unit,better,baseline,target) values ('$UID_','5 km time','time','down',1800,1500);
insert into metric_entries(user_id,metric_id,day,value) select '$UID_', id, current_date-3, 1740 from metrics where user_id='$UID_';"
SERVICE=$(node -e "console.log(require('./lib').jwt({role:'service_role',exp:Math.floor(Date.now()/1000)+3600}))")
node coach-proxy.js & PX=$!
KEY=test-connector-key-0123456789abcdef
SUPABASE_URL=http://localhost:3002 SUPABASE_SERVICE_ROLE_KEY=$SERVICE FITQUEST_CONNECTOR_KEY=$KEY FITQUEST_OWNER_EMAIL=$EMAIL \
  npx -y deno run --allow-net --allow-env ../supabase/functions/fitquest-coach/index.ts >/tmp/deno.log 2>&1 & DN=$!
for i in $(seq 1 60); do curl -s -o /dev/null localhost:8000 && break; sleep 1; done
call() { curl -s -m 20 -X POST "http://localhost:8000/?key=$KEY" -H 'content-type: application/json' -d "$1"; echo; }
echo "-- wrong key:"; curl -s -o /dev/null -w "%{http_code}\n" -X POST "http://localhost:8000/?key=nope" -d '{}'
echo "-- initialize:"; call '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}'
echo "-- tools/list:"; call '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | head -c 300; echo
echo "-- get_week:"; call '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_week","arguments":{}}}' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);const o=JSON.parse(r.result.content[0].text);console.log(o.today,o.time_zone,o.name,o.this_week,o.metrics[0],o.last_14_days.slice(-2))})"
echo "-- write_coach_note:"; call '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"write_coach_note","arguments":{"kind":"morning","body":"Morning Sam.\n\nGym today."}}}'
NW=$(node -e "const d=new Date();d.setDate(d.getDate()+((8-d.getDay())%7||7));console.log(d.toISOString().slice(0,10))")
echo "-- suggest_plan $NW:"; call '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"suggest_plan","arguments":{"week_start":"'$NW'","days":{"mon":"Gym","tue":"Run","wed":"Rest","thu":"Gym","fri":"Rest","sat":"Walk","sun":"Rest"},"add_habit":"2L water","add_habit_icon":"💧"}}}'
echo "-- bad plan:"; call '{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"suggest_plan","arguments":{"week_start":"'$NW'","days":{"mon":"Nap"}}}}'
psql -h /tmp -p 5499 -U postgres -At -c "select kind||': '||replace(body,E'\n',' / ') from coach_notes where user_id='$UID_'; select status||' '||days::text||' '||habit_changes::text from plans where user_id='$UID_';"
kill $PX $DN
