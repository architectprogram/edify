// node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { clockStep } from "../site/portal/clock.js";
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
    { siteMin: 30, writeMin: 60, status: "approved", price: 20000, trades: 4 },
    { siteMin: 60, writeMin: 180, status: "lost", price: 15000 },
    { siteMin: 20, writeMin: "", status: "pending" },
  ]);
  assert.equal(s.jobs, 3); assert.equal(s.workHours, 2.75); assert.equal(s.closeRate, 50); assert.equal(s.signed, 1); assert.equal(s.decided, 2);
  assert.equal(L.grade("workHours", 2), "A"); assert.equal(L.grade("closeRate", 10), "F"); assert.equal(L.grade("workHours", null), null);
  const b = L.scorecardStats([{ name: "x", siteMin: 60, writeMin: 240, pmBudget: "Y" }, { name: "y", siteMin: 60, writeMin: 60, pmBudget: "N" }, { name: "z", price: 9000 }, { name: "only a name" }], { closeRate: 55 });
  assert.equal(b.jobs, 3); assert.equal(b.workHours, 3.5); assert.equal(b.closeRate, 55); assert.equal(b.pmBudget, 50);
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

  me = await (await call("scorecard", { method: "POST", cookie: ck, body: { rows: [{ name: "J1", lossType: "Water", location: "Joliet", siteMin: 60, writeMin: "240", trades: 5, pmBudget: "Y", margin: 31 }], figures: { estimatorHourlyCost: "38", grossMargin: "41", closeRate: "55" }, submit: true } })).json();
  assert.deepEqual(me.client.figures, { closeRate: 55, grossMargin: 41 }); // never stores payroll
  assert.equal(me.client.scorecard.rows[0].location, "Joliet"); assert.equal("margin" in me.client.scorecard.rows[0], false);
  assert.equal(me.progress.speed.before, 5); assert.equal(me.progress.close.before, 55);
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
  assert.equal(d.baselineGrades.workHours, "C"); assert.equal(d.baselineGrades.closeRate, "D"); assert.equal(d.currentGrades.closeRate, "A");
  me = await (await call("me", { cookie: ck })).json();
  assert.ok(me.baseline); assert.equal(me.client.plan, "Your plan"); assert.equal("strategy" in me.client, false);
  assert.equal(me.tasks.onboardingLeft, 1); // jobs: 1 of 20 uploaded
  assert.equal((await (await call(`files/${f.id}/0?client=${client.id}`, { cookie: ak })).arrayBuffer()).byteLength, st.chunkSize);
});

test("mutations need the x-edify header; forgot-password never reveals accounts", async () => {
  const r = await api(new Request("http://localhost/api/portal/login", { method: "POST", body: "{}" }));
  assert.equal(r.status, 400);
  const a = await (await call("password/forgot", { method: "POST", body: { email: "nobody@x.test" } })).json();
  assert.deepEqual(a, { ok: true });
});

test("passwords: set from a one-time link, sign in, wrong password, lockout, admin", async () => {
  const { client } = await L.createClient({ email: "pw@acme.test", name: "Pw", company: "Acme" });
  const P = await import("../netlify/functions/portal-api.mjs");
  // no password yet: login explains what to do
  let r = await call("login", { method: "POST", body: { email: "pw@acme.test", password: "whatever1" } });
  assert.equal(r.status, 401); assert.match((await r.json()).error, /haven't set a password/);
  // unknown email gets the generic answer
  r = await call("login", { method: "POST", body: { email: "ghost@acme.test", password: "whatever1" } });
  assert.match((await r.json()).error, /don't match/);

  const link = await P.setupLink("pw@acme.test", "client");
  const t = new URL(link).searchParams.get("t");
  assert.ok(link.includes("/portal/password/?t="));
  assert.deepEqual(await (await call("password/check?t=" + encodeURIComponent(t))).json(), { email: "pw@acme.test", hasPassword: false });
  assert.equal((await call("password/set", { method: "POST", body: { t, password: "short" } })).status, 400);
  r = await call("password/set", { method: "POST", body: { t, password: "correct horse" } });
  assert.equal(r.status, 200); assert.equal((await r.json()).go, "/portal/");
  assert.match(r.headers.get("set-cookie"), /^edify_portal=/);
  // the link is single use
  assert.equal((await call("password/set", { method: "POST", body: { t, password: "another one" } })).status, 410);
  assert.equal((await call("password/check?t=" + encodeURIComponent(t))).status, 410);

  r = await call("login", { method: "POST", body: { email: " PW@acme.test ", password: "correct horse" } });
  assert.equal(r.status, 200);
  const ck = r.headers.get("set-cookie").split(";")[0];
  assert.equal((await (await call("me", { cookie: ck })).json()).client.id, client.id);

  for (let i = 0; i < 8; i++) assert.equal((await call("login", { method: "POST", body: { email: "pw@acme.test", password: "nope" + i } })).status, 401);
  r = await call("login", { method: "POST", body: { email: "pw@acme.test", password: "correct horse" } });
  assert.equal(r.status, 429);
  // a reset link clears the lock
  const t2 = new URL(await P.setupLink("pw@acme.test", "client")).searchParams.get("t");
  assert.equal((await call("password/set", { method: "POST", body: { t: t2, password: "new password!" } })).status, 200);
  assert.equal((await call("login", { method: "POST", body: { email: "pw@acme.test", password: "new password!" } })).status, 200);

  // admin: same flow, lands on the admin view; admin can get a client's link to text them
  const ta = new URL(await P.setupLink("boss@edify.test", "admin")).searchParams.get("t");
  r = await call("password/set", { method: "POST", body: { t: ta, password: "admin pass 1" } });
  assert.equal((await r.json()).go, "/portal/admin/");
  r = await call("login", { method: "POST", body: { email: "boss@edify.test", password: "admin pass 1" } });
  const ak = r.headers.get("set-cookie").split(";")[0];
  const sl = await (await call("admin/setup-link", { method: "POST", cookie: ak, body: { id: client.id } })).json();
  assert.ok(sl.link.includes("/portal/password/?t="));
  assert.equal((await call("admin/setup-link", { method: "POST", cookie: ck, body: { id: client.id } })).status, 403);
});

test("Payback Score follows agreement v1.2 section 6", () => {
  // Baseline: 24 hours worked per estimate, 40% margin, $20,000 monthly gross profit.
  const c = { day1: { at: "2026-12-21T08:00" }, reviews: [], figures: { grossMargin: 40, monthlyGrossProfit: 20000 },
    scorecard: { rows: [20, 24, 30].map((h) => ({ siteMin: 60, writeMin: h * 60 - 60 })) }, baseline: { sentAt: "2026-12-18T10:00:00Z" } };
  const job = (d, h, extra = {}) => ({ inspectedAt: `${d}T08:00`, sentAt: `${d}T${String(8 + h).padStart(2, "0")}:00`, createdAt: `${d}T${String(8 + h).padStart(2, "0")}:30`, siteMin: 60, writeMin: h * 60 - 60, price: 20000, lossType: "Water", status: "pending", ...extra });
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

test("job clock: only time on the job counts, repeats and bad order change nothing", () => {
  const at = (h, m = 0) => `2026-12-22T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-06:00`;
  let j = clockStep({ id: "a" }, "arrive", at(9));
  assert.equal(clockStep(j, "arrive", at(10)), j);          // already running
  assert.equal(clockStep(j, "pause", at(10)), j);           // not writing yet
  j = clockStep(j, "leave", at(9, 20));
  j = clockStep(j, "write", at(13));
  j = clockStep(j, "pause", at(13, 20));
  j = clockStep(j, "write", at(14));
  j = clockStep(j, "sent", at(14, 15));
  assert.equal(j.siteMin, 20); assert.equal(j.writeMin, 35); assert.equal(j.clock, null);
  assert.equal(clockStep(j, "sent", at(16)), j); assert.equal(clockStep(j, "arrive", at(16)), j);
  assert.equal(L.jobHours(j), 5.25);                         // arrival to sent
  assert.equal(L.workHours(j), 55 / 60);                     // work only
});

test("speed and close rate count from Day 1, and waiting is never valued as hours saved", () => {
  const T = new Date("2026-12-28T12:00:00Z");
  const c = { day1: { at: "2026-12-21T08:00" }, reviews: [], figures: { closeRate: 55 }, scorecard: { rows: [{ siteMin: 60, writeMin: 240 }] } };
  const job = (x = {}) => ({ inspectedAt: "2026-12-22T09:00:00-06:00", sentAt: "2026-12-24T09:00:00-06:00", siteMin: 60, writeMin: 60, price: 20000, status: "pending", ...x });
  const p = L.progress(c, [job({ status: "approved", usedQC: true, pmBudget: "Y" }), job({ status: "lost" }), job(), job({ writeMin: "" }), job({ sentAt: "2026-12-10T09:00:00-06:00", writeMin: 600 })], T);
  assert.equal(p.sent, 4);                                                     // the job before Day 1 is left out
  assert.deepEqual(p.speed, { now: 2, before: 5, target: 2, count: 3, faster: 60, clocked: { before: { count: 0, hours: null }, now: { count: 0, hours: null } } });
  const k = L.progress(c, [job({ timed: true }), job(), job({ timed: true, sentAt: "2026-12-10T09:00:00-06:00", writeMin: 240 })], T).speed.clocked;
  assert.deepEqual(k, { before: { count: 1, hours: 5 }, now: { count: 1, hours: 2 } });
  assert.deepEqual(p.close, { now: 50, before: 55, target: 95, signed: 1, decided: 2 });
  assert.equal(p.saved.hours, 9); assert.equal(p.saved.dollars, 450);          // 3 timed jobs x 3 hours, though each sat for two days
  assert.deepEqual(p.guard, { checked: 1, sent: 4, budgets: 1, signed: 1, margin: null });
  assert.equal(L.progress({ ...c, scorecard: { rows: [{ siteMin: 30, writeMin: 30 }] } }, [job()], T).saved.hours, -1); // slower shows as a loss
  assert.equal(L.progress({ ...c, day1: { at: null } }, [job()], T).saved.hours, null);
});

test("next move: starting numbers, old pending money, checklist, then speed and the PM budget", () => {
  const T = new Date("2027-01-04T12:00:00Z");
  const c = { reviews: [], figures: { closeRate: 55 }, scorecard: { rows: [{ siteMin: 60, writeMin: 240, price: 17000 }] } };
  const job = (x = {}) => ({ id: "j", inspectedAt: "2027-01-02T09:00:00Z", sentAt: "2027-01-02T10:50:00Z", siteMin: 50, writeMin: 60, price: 9000, status: "approved", pmBudget: "Y", usedQC: true, ...x });
  const kind = (jobs, cl = c) => L.nextMove(cl, jobs, T).kind;
  assert.equal(kind([job()], { ...c, figures: {} }), "baseline");
  assert.deepEqual(L.nextMove(c, [job({ status: "pending", sentAt: "2026-12-24T10:00:00Z", inspectedAt: "2026-12-24T09:00:00Z" })], T), { kind: "follow", count: 1, value: 9000, days: 11 });
  assert.equal(kind([]), "first");
  assert.equal(kind([job({ writeMin: "" })]), "minutes");
  assert.equal(kind([job({ usedQC: false, writeMin: 200 })]), "qc");           // quality comes before speed
  assert.equal(kind([job({ sentAt: "2027-01-03T10:50:00Z" })]), "sitting");
  assert.equal(kind([job({ writeMin: 100, sentAt: "2027-01-02T11:40:00Z" })]), "writing");
  assert.equal(kind([job({ pmBudget: "" })]), "budget");
  assert.equal(kind([job()]), "good");
});

test("clock route: saves taps, survives a replay, client sees the running total but not the scorecard", async () => {
  await L.createClient({ email: "clock@acme.test", name: "Sam" });
  const ck = sess("clock@acme.test", "client"), id = "clockjob123";
  const tap = (act, minsAgo, over = {}) => call("log/clock", { method: "POST", cookie: ck, body: { id, act, at: new Date(Date.now() - minsAgo * 60000).toISOString(), ...over } });
  assert.equal((await tap("write", 100)).status, 404);
  assert.equal((await tap("arrive", 100)).status, 200);
  assert.equal((await tap("arrive", 100)).status, 200);      // the same tap sent twice
  await tap("leave", 70); await tap("write", 40);
  assert.equal((await tap("sent", -60)).status, 400);        // a time in the future
  const me = await (await tap("sent", 5)).json();
  assert.equal(me.jobs.length, 1); assert.equal(me.jobs[0].siteMin, 30); assert.equal(me.jobs[0].writeMin, 35);
  assert.equal(me.jobs[0].timed, true);
  const save = async (x) => (await (await call("log", { method: "POST", cookie: ck, body: { ...me.jobs[0], name: "24-1", ...x } })).json()).jobs[0].timed;
  assert.equal(await save({}), true); assert.equal(await save({ writeMin: 10 }), false); // typed over the clock
  assert.equal(me.next.kind, "baseline"); assert.equal(me.payback, null); assert.equal(me.baseline, null); assert.equal(me.progress.started, false); assert.equal(me.progress.speed.now, 65 / 60);
  const bad = await call("log", { method: "POST", cookie: ck, body: { name: "x", inspectedAt: "2026-12-22T10:00:00Z", sentAt: "2026-12-22T09:00:00Z" } });
  assert.equal(bad.status, 400);
});

test("sales per estimating hour: 6 hours and 7 of 10 against 2 hours and 9 of 10", () => {
  const before = { hours: 6, closeRate: 70, avgPrice: 17000 }, near = (a, b, d = 0.5) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);
  const s = L.score(before, { hours: 2, closeRate: 90, avgPrice: 17000 });
  near(s.before, 1983); near(s.now, 7650); near(s.target, 8075); near(s.times, 3.86, 0.01);
  near(L.score(before, { ...before, hours: 3 }).times, 2, 1e-9);                      // speed alone can double it
  assert.ok(L.score(before, { hours: 6, closeRate: 50, avgPrice: 17000 }).times < 1); // a worse month shows as lower
  assert.equal(L.score(before, { hours: 2, closeRate: null, avgPrice: 17000 }).times, null);
  assert.equal(L.score({ ...before, closeRate: null }, before).times, null);
});
