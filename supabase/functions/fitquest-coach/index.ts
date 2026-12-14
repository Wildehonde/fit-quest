// FitQuest coach connector: a small MCP server (streamable HTTP, JSON responses) on a Supabase Edge Function.
// It lets Claude read one person's recent week and write a coach note or a suggested plan. Nothing else.
//
// Secrets (Edge Functions > Secrets):
//   FITQUEST_CONNECTOR_KEY  long random string; the connector URL ends with ?key=<it>
//   FITQUEST_OWNER_EMAIL    the email the person signs in to Fit Quest with
// SUPABASE_URL and the service key are provided by Supabase automatically.
// Turn OFF "Verify JWT" for this function: the key in the URL is the check.

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const SECRET_KEYS = (() => { try { return Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}")) as string[]; } catch { return []; } })();
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || SECRET_KEYS[0] || "";
const CONNECTOR_KEY = Deno.env.get("FITQUEST_CONNECTOR_KEY") || "";
const OWNER_EMAIL = (Deno.env.get("FITQUEST_OWNER_EMAIL") || "").toLowerCase();
const DOW = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const SESSIONS = ["Rest", "Gym", "Run", "Walk", "Ride", "Swim", "Class", "Sport", "Mobility", "Other"];

const headers = () => ({ apikey: SERVICE, ...(SERVICE.startsWith("eyJ") ? { Authorization: `Bearer ${SERVICE}` } : {}), "Content-Type": "application/json" });
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_BASE}/rest/v1/${path}`, { ...init, headers: { ...headers(), ...(init.headers || {}) } });
  const text = await r.text();
  if (!r.ok) throw new Error(`database ${r.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
let ownerId: string | null = null;
async function owner(): Promise<string> {
  if (ownerId) return ownerId;
  for (let page = 1; page <= 20; page++) {
    const r = await fetch(`${URL_BASE}/auth/v1/admin/users?page=${page}&per_page=100`, { headers: headers() });
    if (!r.ok) throw new Error(`auth ${r.status}`);
    const users = (await r.json()).users || [];
    const u = users.find((x: { email?: string }) => (x.email || "").toLowerCase() === OWNER_EMAIL);
    if (u) return (ownerId = u.id);
    if (users.length < 100) break;
  }
  throw new Error("No Fit Quest account for FITQUEST_OWNER_EMAIL. Sign in to the app once with that email.");
}

// ---- dates in the person's time zone ----
const isoIn = (tz: string, d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const addDays = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dowIdx = (s: string) => (new Date(s + "T12:00:00Z").getUTCDay() + 6) % 7;
const weekStart = (s: string) => addDays(s, -dowIdx(s));
const fmtTime = (sec: number) => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; };
const show = (m: { unit: string }, v: number | null) => v == null ? null : m.unit === "time" ? fmtTime(v) : `${Math.round(v * 10) / 10}${m.unit ? " " + m.unit : ""}`;

// ---- tools ----
async function getWeek() {
  const uid = await owner();
  const [profile] = await rest(`profiles?user_id=eq.${uid}&select=*`);
  const tz = profile?.timezone || "UTC", today = isoIn(tz), from = addDays(today, -27);
  const [habits, checkins, metrics, entries, plans, notes] = await Promise.all([
    rest(`habits?user_id=eq.${uid}&select=id,name,icon,active_from,active_to&order=sort_order`),
    rest(`checkins?user_id=eq.${uid}&day=gte.${from}&select=day,status,session_type,habit_ids&order=day`),
    rest(`metrics?user_id=eq.${uid}&active=is.true&select=*&order=created_at`),
    rest(`metric_entries?user_id=eq.${uid}&select=metric_id,day,value&order=day`),
    rest(`plans?user_id=eq.${uid}&week_start=gte.${addDays(weekStart(today), -7)}&status=neq.dismissed&select=id,week_start,days,habit_changes,status,source&order=created_at.desc`),
    rest(`coach_notes?user_id=eq.${uid}&select=day,kind,body&order=day.desc&limit=6`),
  ]);
  const hname = Object.fromEntries(habits.map((h: { id: string; name: string }) => [h.id, h.name]));
  const active = habits.filter((h: { active_to: string | null }) => !h.active_to || h.active_to > today);
  const byDay = Object.fromEntries(checkins.map((c: { day: string }) => [c.day, c]));
  const goal = profile?.weekly_goal || 4;
  const days = [];
  for (let d = addDays(today, -13); d <= today; d = addDays(d, 1)) {
    const c = byDay[d];
    days.push({ day: d, weekday: DOW[dowIdx(d)], answered: !!c && c.status !== "skipped", trained: c?.status === "trained", rest: c?.status === "rest",
      session: c?.session_type || null, habits_done: (c?.habit_ids || []).map((id: string) => hname[id]).filter(Boolean),
      habits_missed: active.filter((h: { id: string; active_from: string }) => h.active_from <= d && !(c?.habit_ids || []).includes(h.id)).map((h: { name: string }) => h.name) });
  }
  const sessionsIn = (ws: string) => checkins.filter((c: { day: string; status: string }) => c.day >= ws && c.day <= addDays(ws, 6) && c.status === "trained").length;
  const metricOut = metrics.map((m: { id: string; name: string; unit: string; better: string; baseline: number; target: number | null }) => {
    const es = entries.filter((e: { metric_id: string }) => e.metric_id === m.id);
    const at = (d: string) => { const x = es.filter((e: { day: string }) => e.day <= d).pop(); return x ? +x.value : +m.baseline; };
    let best = +m.baseline; for (const e of es) { const v = +e.value; if (m.better === "down" ? v < best : v > best) best = v; }
    const last = es[es.length - 1];
    return { name: m.name, unit: m.unit, better_is: m.better === "down" ? "lower" : "higher", start: show(m, +m.baseline), target: show(m, m.target), now: show(m, at(today)), best: show(m, best),
      last_logged: last ? last.day : null, seven_days_ago: show(m, at(addDays(today, -7))), four_weeks_ago: show(m, at(addDays(today, -28))) };
  });
  const thisWeek = weekStart(today);
  return {
    today, weekday: DOW[dowIdx(today)], time_zone: tz, name: profile?.display_name || "Athlete", weekly_session_goal: goal, xp: profile?.xp || 0,
    this_week: { week_start: thisWeek, sessions_done: sessionsIn(thisWeek), plan: plans.find((p: { week_start: string; status: string }) => p.week_start === thisWeek && p.status === "accepted")?.days || null },
    last_week: { week_start: addDays(thisWeek, -7), sessions_done: sessionsIn(addDays(thisWeek, -7)) },
    next_week: { week_start: addDays(thisWeek, 7), accepted_plan: plans.find((p: { week_start: string; status: string }) => p.week_start === addDays(thisWeek, 7) && p.status === "accepted")?.days || null,
      suggested_plan: plans.find((p: { week_start: string; status: string }) => p.week_start === addDays(thisWeek, 7) && p.status === "suggested")?.days || null },
    habits: active.map((h: { name: string }) => h.name),
    last_14_days: days, metrics: metricOut, recent_coach_notes: notes,
  };
}
async function writeNote(a: { kind: string; body: string; day?: string }) {
  if (!["morning", "recap"].includes(a.kind)) throw new Error("kind must be morning or recap");
  const body = String(a.body || "").trim();
  if (!body || body.length > 1500) throw new Error("body must be 1 to 1500 characters");
  const uid = await owner();
  const [profile] = await rest(`profiles?user_id=eq.${uid}&select=timezone`);
  const day = a.day || isoIn(profile?.timezone || "UTC");
  await rest(`coach_notes?on_conflict=user_id,day,kind`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ user_id: uid, day, kind: a.kind, body }) });
  return { saved: true, day, kind: a.kind };
}
async function suggestPlan(a: { week_start: string; days: Record<string, string>; add_habit?: string; add_habit_icon?: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.week_start || "") || dowIdx(a.week_start) !== 0) throw new Error("week_start must be a Monday, YYYY-MM-DD");
  const days: Record<string, string> = {};
  for (const k of DOW) { const v = a.days?.[k]; if (!SESSIONS.includes(v)) throw new Error(`days.${k} must be one of ${SESSIONS.join(", ")}`); days[k] = v; }
  const uid = await owner();
  await rest(`plans?user_id=eq.${uid}&week_start=eq.${a.week_start}&status=eq.suggested`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "dismissed" }) });
  const habit_changes = a.add_habit ? [{ add: String(a.add_habit).slice(0, 40), icon: String(a.add_habit_icon || "✨").slice(0, 4) }] : [];
  await rest(`plans`, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: uid, week_start: a.week_start, days, habit_changes, status: "suggested", source: "coach" }) });
  return { saved: true, week_start: a.week_start, note: "Shown in the app as a suggestion. It changes nothing until the person taps Use this plan." };
}

const TOOLS = [
  { name: "get_week", description: "Read the person's Fit Quest data: today's date in their time zone, weekly session goal, sessions this and last week, this week's plan, the last 14 days (trained, rest, session type, habits done and missed), each metric (start, now, best, target, value a week and four weeks ago) and recent coach notes. Call this first.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "write_coach_note", description: "Save a note the person sees at the top of the app. kind 'morning' is today's short note; kind 'recap' is the weekly recap. One per day and kind: writing again replaces it. Plain text, blank line between paragraphs, under 600 characters for morning.", inputSchema: { type: "object", properties: { kind: { type: "string", enum: ["morning", "recap"] }, body: { type: "string" }, day: { type: "string", description: "YYYY-MM-DD, defaults to today in the person's time zone" } }, required: ["kind", "body"], additionalProperties: false } },
  { name: "suggest_plan", description: "Suggest a weekly plan. The app shows it under the recap with Use this plan and Edit; nothing changes until the person accepts. Replaces any earlier suggestion for that week.", inputSchema: { type: "object", properties: { week_start: { type: "string", description: "Monday, YYYY-MM-DD" }, days: { type: "object", description: "Each of mon..sun: one of " + SESSIONS.join(", "), properties: Object.fromEntries(DOW.map(k => [k, { type: "string", enum: SESSIONS }])), required: DOW }, add_habit: { type: "string", description: "Optional: one new daily habit to add that week" }, add_habit_icon: { type: "string" } }, required: ["week_start", "days"], additionalProperties: false } },
];

function rpc(id: unknown, result: unknown) { return { jsonrpc: "2.0", id, result }; }
function rpcErr(id: unknown, code: number, message: string) { return { jsonrpc: "2.0", id, error: { code, message } }; }
async function handle(msg: { id?: unknown; method: string; params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string } }) {
  switch (msg.method) {
    case "initialize": return rpc(msg.id, { protocolVersion: msg.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fitquest", version: "1.0.0" }, instructions: "Fit Quest coach tools. Call get_week first, then write_coach_note or suggest_plan." });
    case "ping": return rpc(msg.id, {});
    case "tools/list": return rpc(msg.id, { tools: TOOLS });
    case "tools/call": {
      const a = msg.params?.arguments || {};
      try {
        const out = msg.params?.name === "get_week" ? await getWeek()
          : msg.params?.name === "write_coach_note" ? await writeNote(a as never)
          : msg.params?.name === "suggest_plan" ? await suggestPlan(a as never)
          : null;
        if (out == null) return rpcErr(msg.id, -32602, "Unknown tool");
        return rpc(msg.id, { content: [{ type: "text", text: JSON.stringify(out, null, 1) }] });
      } catch (e) { return rpc(msg.id, { content: [{ type: "text", text: String((e as Error).message || e) }], isError: true }); }
    }
    default: return msg.id === undefined ? null : rpcErr(msg.id, -32601, "Method not found");
  }
}
function same(a: string, b: string) { if (!a || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (!CONNECTOR_KEY || CONNECTOR_KEY.length < 24 || !same(url.searchParams.get("key") || "", CONNECTOR_KEY)) return new Response("Not found", { status: 404 });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  let body; try { body = await req.json(); } catch { return Response.json(rpcErr(null, -32700, "Parse error"), { status: 400 }); }
  if (Array.isArray(body)) { const out = (await Promise.all(body.map(handle))).filter(Boolean); return out.length ? Response.json(out) : new Response(null, { status: 202 }); }
  const out = await handle(body);
  return out ? Response.json(out) : new Response(null, { status: 202 });
});
