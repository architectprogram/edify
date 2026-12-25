// EDIFY Clock: rules, permissions and the full job through the real API.
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test" });
const { signToken } = await import("../netlify/functions/lib/portal-auth.mjs");
const L = await import("../netlify/functions/lib/clients.mjs");
const { default: api, setNow } = await import("../netlify/functions/clock-api.mjs");
const C = await import("../site/clock/core.js");
const { supabaseStore } = await import("../netlify/functions/lib/supabase-store.mjs");
const { mockSupabase } = await import("./helpers/supabase-mock.mjs");

const MIN = 60000, DAY = 86400000;
let t = Date.parse("2026-12-01T15:00:00Z"); setNow(() => t);
const sess = (email, role = "client") => "edify_portal=" + signToken({ email, role, purpose: "session", ttlSeconds: 9e6 });
const call = async (path, { body, cookie, ip = "1.1.1.1", header = true } = {}) => {
  const headers = {}; if (cookie) headers.cookie = cookie; if (header) headers["x-edify"] = "1";
  const r = await api(new Request("http://localhost/api/clock/" + path, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) }), { ip });
  return { status: r.status, d: r.headers.get("content-type").includes("json") ? await r.json() : await r.text() };
};
const JOB = { first: "Maria", estimator: "Sam", label: "kitchen", loss: "Water", payer: "insurance", carrier: "Erie" };
await L.createClient({ email: "a@acme.test", company: "Acme" }); await L.createClient({ email: "b@beta.test", company: "Beta" });
const A = sess("a@acme.test"), B = sess("b@beta.test"), BOSS = sess("boss@edify.test", "admin");

test("a job from the door to the adjuster's answer", async () => {
  // a start time sent by the browser is ignored
  const { d: j } = await call("start", { body: { ...JOB, startedAt: "2020-01-01T00:00:00Z", sentAt: "2020-01-01T01:00:00Z" }, cookie: A });
  assert.equal(j.startedAt, new Date(t).toISOString()); assert.equal(j.sentAt, null);
  assert.equal((await call("home/" + j.homeTok, { body: { timesRight: true } })).status, 400, "cannot confirm before it is sent");
  assert.equal((await call("adjuster/" + j.adjTok)).d.waiting, true);
  assert.equal((await call("adjuster/" + j.homeTok)).status, 404, "links are not interchangeable");
  t += 90 * MIN;
  let r = (await call("sent", { body: { id: j.id, to: "adjuster" }, cookie: A })).d;
  assert.equal(r.clock.state, "sent"); assert.equal(r.clock.minutes, 90);
  t += 60 * MIN; r = (await call("sent", { body: { id: j.id }, cookie: A })).d;
  assert.equal(r.clock.minutes, 90, "a second tap never moves the time");
  assert.equal((await call("stop", { body: { id: j.id, reason: C.STOP_REASONS[0] }, cookie: A })).status, 400, "a sent job cannot be stopped");
  const h = (await call("home/" + j.homeTok, { body: { timesRight: true }, ip: "2.2.2.2" })).d; assert.equal(h.confirmed.timesRight, true);
  await call("home/" + j.homeTok, { body: { heard: true, timesRight: false }, ip: "2.2.2.2" });
  t += 2 * DAY; await call("adjuster/" + j.adjTok, { body: { type: "changes", asks: ["photos", "nonsense"] }, ip: "3.3.3.3" });
  const me = (await call("me", { cookie: A })).d;
  assert.deepEqual([me.jobs[0].backing, me.jobs[0].home.timesRight, me.jobs[0].home.heard], ["backed", true, true]);
  assert.deepEqual(me.jobs[0].replies[0].asks, ["photos"]); assert.equal(Math.round(me.carriers[0].medianDays * 10) / 10, 2);
  const seen = JSON.stringify(h); for (const secret of [j.adjTok, j.id, "a@acme.test"]) assert.ok(!seen.includes(secret), "homeowner page leaks nothing");
});

test("who can do what", async () => {
  const { d: j } = await call("start", { body: JOB, cookie: A });
  assert.equal((await call("me")).status, 401); assert.equal((await call("start", { body: JOB })).status, 401);
  assert.equal((await call("start", { body: JOB, cookie: A, header: false })).status, 400);
  assert.equal((await call("sent", { body: { id: j.id }, cookie: B })).status, 404, "another company cannot touch it");
  assert.equal((await call("admin", { cookie: A })).status, 403); assert.equal((await call("admin", { cookie: BOSS })).status, 200);
  assert.equal((await call("start", { body: { ...JOB, carrier: "Nope" }, cookie: A })).status, 400);
  await call("stop", { body: { id: j.id, reason: C.STOP_REASONS[0] }, cookie: A });
  assert.equal((await call("me", { cookie: A })).d.record.stopped, 1, "stopped clocks still show");
});

test("confirming your own job does not count, and is flagged", async () => {
  const { d: j } = await call("start", { body: JOB, cookie: B, ip: "9.9.9.9" }); t += 30 * MIN;
  await call("sent", { body: { id: j.id }, cookie: B, ip: "9.9.9.9" });
  await call("home/" + j.homeTok, { body: { timesRight: true }, ip: "9.9.9.9" });
  assert.equal((await call("me", { cookie: B })).d.record.backed, 0);
  assert.equal((await call("admin", { cookie: BOSS })).d.flagged.length, 1);
});

test("public record is off until published; badge tells the truth", async () => {
  assert.equal((await call("record/acme")).status, 404); assert.match((await call("badge/acme.svg")).d, /not active/);
  await call("publish", { body: { name: 'Acme <script>"', slug: "Acme", published: true }, cookie: A });
  assert.equal((await call("publish", { body: { slug: "acme", published: true }, cookie: B })).status, 400, "slug is taken");
  const r = (await call("record/acme")).d; assert.equal(r.record.earned, false); assert.ok(!JSON.stringify(r).includes("Maria"));
  const svg = (await call("badge/acme.svg")).d; assert.match(svg, /in progress/); assert.ok(!svg.includes("<script>"));
  await call("publish", { body: { slug: "acme", published: false }, cookie: A }); assert.equal((await call("record/acme")).status, 404);
});

const mk = (i, min, o = {}) => { const s = Date.parse("2026-12-10T12:00:00Z") + i * DAY / 4; return { startedAt: new Date(s).toISOString(), sentAt: min === null ? null : new Date(s + min * MIN).toISOString(), payer: "insurance", carrier: "Erie", home: { confirmedAt: "x", timesRight: true }, ...o }; };
const NOW = Date.parse("2026-12-20T12:00:00Z");
test("record: exactly two hours counts, unsent and disputed jobs count against you", () => {
  assert.equal(C.clockOf(mk(0, 120)).state, "sent"); assert.equal(C.clockOf(mk(0, 120.01)).state, "sent-late");
  const ten = Array.from({ length: 10 }, (_, i) => mk(i, 100)); assert.equal(C.record(ten, NOW).earned, true);
  assert.equal(C.record([...ten.slice(1), mk(0, null)], NOW).onTimePct, 90);
  assert.equal(C.record([...ten.slice(2), mk(0, null), mk(1, 100, { home: { confirmedAt: "x", timesRight: false } })], NOW).onTimePct, 80);
  assert.equal(C.record(ten, NOW + 95 * DAY).jobs, 0, "old jobs age out");
  assert.equal(C.record([...ten, mk(1, null, { stoppedAt: "x" }), mk(2, null, { stoppedAt: "x" })], NOW).earned, false);
});

test("carrier numbers stay hidden until enough companies are in", () => {
  const js = Array.from({ length: 6 }, (_, i) => mk(i, 60, { answers: [{ type: "approved", asks: [], at: new Date(NOW).toISOString() }] }));
  assert.equal(C.network([["a", js], ["b", js]], NOW).length, 0); assert.equal(C.network([["a", js], ["b", js], ["c", js]], NOW)[0].companies, 3);
});

test("scope questions follow the rooms", () => {
  const p = C.promptsFor({ loss: "Water", rooms: [{ id: "k", name: "Kitchen", surfaces: ["tile"], checks: { "tile.grout": "in" } }], checks: {} });
  assert.equal(p.find((x) => x.text === "Grout").state, "in"); assert.ok(p.some((x) => x.text.startsWith("Dry readings"))); assert.equal(C.promptsFor({ rooms: [] }).length, 0);
});

test("Supabase store reads a whole prefix at once", async () => {
  const s = mockSupabase(); await new Promise((r) => s.listen(0, r)); const keep = { ...process.env };
  Object.assign(process.env, { SUPABASE_URL: `http://localhost:${s.address().port}`, SUPABASE_SERVICE_ROLE_KEY: "svc" });
  try { const st = supabaseStore(); await st.setJSON("clock/c_1/j1/job", { a: 1 }); await st.setJSON("clock/cx1/j2/job", { a: 2 }); assert.deepEqual(await st.listJSON({ prefix: "clock/c_1/" }), [{ key: "clock/c_1/j1/job", data: { a: 1 } }]); }
  finally { process.env = keep; s.close(); }
});

test("the demo's stand-in answers every call the screens make", async () => {
  const { demoApi } = await import("../site/clock/local.js"); const { api } = await demoApi();
  const j = await api("start", { first: "Gus", estimator: "Sam", loss: "Fire", payer: "insurance", carrier: "Sample Mutual" }); assert.equal(j.first, "Gus");
  await api("save", { id: j.id, note: "hi" }); await api("sent", { id: j.id, to: "adjuster" }); await api(`home/${j.homeTok}`, { timesRight: true }); await api(`adjuster/${j.adjTok}`, {});
  await api("answer", { id: j.id, type: "approved" }); await api("outcome", { id: j.id, outcome: "signed" });
  assert.equal((await api("me")).jobs.find((x) => x.id === j.id).outcome, "signed"); assert.equal((await api("publish", { slug: "lakeside-restoration", published: false })).published, false);
  const k = await api("start", { first: "Ann", estimator: "Sam", loss: "Remodel", payer: "self" }); assert.equal(k.adjTok, null); await api("stop", { id: k.id, reason: C.STOP_REASONS[0] });
});
