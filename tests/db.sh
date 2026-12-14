#!/bin/bash
# Fresh local Postgres + PostgREST that behave like Supabase for the tables FitQuest uses.
set -e
B=/usr/lib/postgresql/16/bin; D=/tmp/pgd
su postgres -c "$B/pg_ctl -D $D stop -m fast" >/dev/null 2>&1 || true
pkill -x postgrest || true
rm -rf $D; mkdir -p $D; chown postgres $D
su postgres -c "$B/initdb -D $D -A trust >/dev/null && $B/pg_ctl -D $D -o '-k /tmp -p 5499' -l /tmp/pg.log start >/dev/null"
sleep 1.5
psql -h /tmp -p 5499 -U postgres -q -v ON_ERROR_STOP=1 <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
create schema auth; create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
SQL
psql -h /tmp -p 5499 -U postgres -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../supabase/schema.sql"
cat > /tmp/pgrst.conf <<'C'
db-uri = "postgres://authenticator@/postgres?host=/tmp&port=5499"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "fitquest-local-test-secret-0123456789abcdef"
server-port = 3001
C
nohup /tmp/pgrst/postgrest /tmp/pgrst.conf >/tmp/pgrst.log 2>&1 &
sleep 1.5; curl -s localhost:3001/ -o /dev/null -w "postgrest %{http_code}\n"
