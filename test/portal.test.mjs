// node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.PORTAL_LOCAL_STORE = "1";
process.env.PORTAL_DEV_LINKS = "1";
process.env.PORTAL_SECRET = "test-secret-test-secret-test";
process.env.PORTAL_URL = "http://localhost";
process.env.ADMIN_EMAILS = "boss@edify.test";
const { signToken, verifyToken } = await import("../netlify/functions/lib/portal-auth.mjs");
const L = await import("../netlify/functions/lib/clients.mjs");
const { default: api } = await import("../netlify/functions/portal-api.mjs");

test("tokens: round trip, purpose, expiry, tamper", () => {
  const t = signToken({ email: "a@b.co", role: "client", purpose: "login", ttlSeconds: 60 });
  assert.deepEqual(verifyToken(t, "login"), { email: "a@b.co", role: "client" });
  assert.equal(verifyToken(t, "session"), null);
  assert.equal(verifyToken(t, "login", Date.now() + 120000), null);
  assert.equal(verifyToken(t.slice(0, -2) + "xx", "login"), null);
});

test("business days skip weekends", () => {
  assert.deepEqual(L.businessDaysFrom("2026-12-18", 3), ["2026-12-18", "2026-12-21", "2026-12-22"]);
});

test("log stats and grades", () => {
  const s = L.logStats([
    { inspectedAt: "2026-12-01T09:00", sentAt: "2026-12-01T10:30", status: "approved", decidedAt: "2026-12-03", price: 20000, margin: 45, supplements: 0 },
    { inspectedAt: "2026-12-02T09:00", sentAt: "2026-12-02T13:00", status: "lost", price: 15000, supplements: 1 },
    { inspectedAt: "2026-12-03T09:00", sentAt: "", status: "pending" },
  ]);
  assert.equal(s.jobs, 3); assert.equal(s.turnaroundHours, 2.75); assert.equal(s.within2h, 50);
  assert.equal(s.closeRate, 50); assert.equal(s.margin, 45); assert.equal(s.approvedValue, 20000);
  assert.equal(L.grade("margin", 45), "A"); assert.equal(L.grade("turnaroundHours", 30), "C"); assert.equal(L.grade("closeRate", 10), "F");
  const b = L.scorecardStats([{ name: "x", inspected: "2026-11-01", sent: "2026-11-03", approved: "2026-11-10", margin: 30 }, {}]);
  assert.equal(b.jobs, 1); assert.equal(b.turnaroundHours, 48); assert.equal(b.daysToApproval, 7);
});

const call = async (path, { method = "GET", body, cookie } = {}) => {
  const headers = { "x-edify": "1" }; if (cookie) headers.cookie = cookie;
  if (body && !(body instanceof Uint8Array)) headers["content-type"] = "application/json";
  const r = await api(new Request("http://localhost/api/portal/" + path, { method, headers, body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined }));
  return r;
};
const sess = (email, role) => "edify_portal=" + signToken({ email, role, purpose: "session", ttlSeconds: 600 });

test("client flow: upload in chunks, scorecard hidden grades, admin sees all", async () => {
  const { client } = await L.createClient({ email: "Owner@Acme.test", name: "Pat Owner", company: "Acme" });
  const ck = sess("owner@acme.test", "client");
  assert.equal((await call("me")).status, 401);
  let me = await (await call("me", { cookie: ck })).json();
  assert.equal(me.client.id, client.id); assert.equal(me.tasks.onboardingLeft, 5); assert.equal("strategy" in me.client, false);

  assert.equal((await call("upload/start", { method: "POST", cookie: ck, body: { name: "x.pdf", size: 10, kind: "job" } })).status, 400);
  const st = await (await call("upload/start", { method: "POST", cookie: ck, body: { name: "kitchen.esx", size: 4 * 1024 * 1024, kind: "job" } })).json();
  const big = new Uint8Array(4 * 1024 * 1024).map((_, i) => i % 251);
  for (let i = 0; i < 2; i++) assert.equal((await call(`upload/chunk?f=${st.fileId}&i=${i}`, { method: "PUT", cookie: ck, body: big.slice(i * st.chunkSize, (i + 1) * st.chunkSize) })).status, 200);
  me = await (await call("upload/finish", { method: "POST", cookie: ck, body: { fileId: st.fileId } })).json();
  assert.equal(me.client.files.length, 1);
  const f = me.client.files[0];
  const back = new Uint8Array(await (await call(`files/${f.id}/1`, { cookie: ck })).arrayBuffer());
  assert.deepEqual(back, big.slice(st.chunkSize));

  me = await (await call("scorecard", { method: "POST", cookie: ck, body: { rows: [{ name: "J1", inspected: "2026-11-01", sent: "2026-11-02", margin: 31 }], figures: { estimatorHourlyCost: "38", monthlyGrossProfit: "x", grossMargin: "41" }, submit: true } })).json();
  assert.deepEqual(me.client.figures, { monthlyGrossProfit: "", estimatesPerMonth: "", grossMargin: 41, hoursToSubmit: "" });
  assert.equal(me.client.scorecard.status, "submitted"); assert.equal(me.baseline, null);
  me = await (await call("day1", { method: "POST", cookie: ck, body: { at: "2026-12-18T08:00" } })).json();
  assert.deepEqual(me.trainingDays, ["2026-12-18", "2026-12-21", "2026-12-22"]);
  me = await (await call("log", { method: "POST", cookie: ck, body: { name: "Smith", inspectedAt: "2026-12-23T08:00", sentAt: "2026-12-23T09:30", status: "approved", margin: 44, price: 12000 } })).json();
  assert.equal(me.stats.jobs, 1);

  assert.equal((await call("admin/clients", { cookie: ck })).status, 403);
  const ak = sess("boss@edify.test", "admin");
  const list = await (await call("admin/clients", { cookie: ak })).json();
  assert.equal(list.clients[0].id, client.id);
  const d = await (await call("admin/update", { method: "POST", cookie: ak, body: { id: client.id, patch: { agreement: "signed", depositPaid: true, revealed: true, strategy: "push QC", plan: "Your plan" } } })).json();
  assert.equal(d.baselineGrades.margin, "D"); assert.equal(d.currentGrades.margin, "A");
  me = await (await call("me", { cookie: ck })).json();
  assert.ok(me.baseline); assert.equal(me.client.plan, "Your plan"); assert.equal("strategy" in me.client, false);
  assert.equal(me.tasks.onboardingLeft, 1); // jobs: 1 of 20 uploaded
  assert.equal((await (await call(`files/${f.id}/0?client=${client.id}`, { cookie: ak })).arrayBuffer()).byteLength, st.chunkSize);
});

test("mutations need the x-edify header; login never reveals accounts", async () => {
  const r = await api(new Request("http://localhost/api/portal/login", { method: "POST", body: "{}" }));
  assert.equal(r.status, 400);
  const a = await (await call("login", { method: "POST", body: { email: "nobody@x.test" } })).json();
  assert.deepEqual(a, { ok: true });
});
