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
  const b = L.scorecardStats([{ name: "x", hours: 48, days: 7, margin: 30 }, { name: "y", hours: 20 }, { name: "z", hours: 72 }, { name: "only a name" }]);
  assert.equal(b.jobs, 3); assert.equal(b.turnaroundHours, 48); assert.equal(b.daysToApproval, 7);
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

  me = await (await call("scorecard", { method: "POST", cookie: ck, body: { rows: [{ name: "J1", lossType: "Water", hours: 30, days: 5, margin: 31 }], figures: { estimatorHourlyCost: "38", monthlyGrossProfit: "x", grossMargin: "41" }, submit: true } })).json();
  assert.deepEqual(me.client.figures, { grossMargin: 41, monthlyGrossProfit: "" }); // never stores payroll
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

test("Payback Score follows agreement v1.2 section 6", () => {
  // Baseline: median 24 h from the 20 jobs, 40% margin, $20,000 monthly gross profit.
  const c = { day1: { at: "2026-12-21T08:00" }, reviews: [], figures: { grossMargin: 40, monthlyGrossProfit: 20000 },
    scorecard: { rows: [{ hours: 20 }, { hours: 24 }, { hours: 30 }] }, baseline: { sentAt: "2026-12-18T10:00:00Z" } };
  const job = (d, h, extra = {}) => ({ inspectedAt: `${d}T08:00`, sentAt: `${d}T${String(8 + h).padStart(2, "0")}:00`, createdAt: `${d}T${String(8 + h).padStart(2, "0")}:30`, price: 20000, lossType: "Water", status: "pending", ...extra });
  const jobs = [
    job("2026-12-22", 2), job("2026-12-23", 2), job("2026-12-28", 4, { status: "approved", signedOnFile: true, price: 60000, verifiedAdded: 1500 }),
    job("2026-12-29", 2, { status: "approved", signedOnFile: false }),           // approved but no contract on file: not counted as signed
    job("2026-12-30", 2, { price: 150000 }),                                      // over $100K: not qualifying
    job("2026-12-30", 2, { lossType: "Storm" }),                                  // not water/fire/mold
    job("2026-12-31", 2, { excluded: true }),                                     // excluded by EDIFY
    job("2027-02-01", 2),                                                         // after Day 30
  ];
  const p = L.payback(c, jobs);
  assert.equal(p.window.start, "2026-12-21"); assert.equal(p.window.end, "2027-01-19");
  assert.equal(p.counts.qualifying, 4); assert.equal(p.counts.sent, 4); assert.equal(p.counts.signed, 1);
  assert.equal(p.baseline.hours, 24); assert.equal(p.day30Hours, 2);
  assert.equal(p.hoursSaved, 88); assert.equal(p.hoursValue, 4400);          // (24 - 2) x 4 x $50
  assert.equal(p.profitFound, 600);                                            // $1,500 x 40%
  assert.equal(p.closeGP, 4000);                                               // $60,000 x 40% - $20,000
  assert.equal(p.score, 9000); assert.equal(p.passes, true);
  assert.equal(p.conditions.find((x) => x.id === "jobs").ok, false);           // only 4 of 8 qualifying jobs
  assert.equal(p.deadlines.refundBy, "2027-02-02");                            // Day 44
  // close GP never goes below zero
  assert.equal(L.payback({ ...c, figures: { grossMargin: 40, monthlyGrossProfit: 999999 } }, jobs).closeGP, 0);
});
