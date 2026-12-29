// The way from yes to Day 1: one email, two things in, a 7-day clock. node --test test/build.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_DEV_LINKS: "1", PORTAL_SECRET: "test-secret-test-secret-test", PORTAL_URL: "http://localhost", ADMIN_EMAILS: "boss@edify.test" });
const L = await import("../netlify/functions/lib/clients.mjs");
const B = await import("../netlify/functions/lib/build.mjs");
const P = await import("../netlify/functions/portal-api.mjs");
const S = await import("../netlify/functions/sign-agreement.mjs");
const { packetEmail } = await import("../netlify/functions/lib/onboarding.mjs");
const { signToken } = await import("../netlify/functions/lib/portal-auth.mjs");
const { store } = await import("../netlify/functions/lib/store.mjs");
const { AGREEMENT } = await import("../netlify/functions/lib/agreement.mjs");
const sess = (email, role) => "edify_portal=" + signToken({ email, role, purpose: "session", ttlSeconds: 600 });
const call = (path, body, cookie) => P.default(new Request("http://localhost/api/portal/" + path, { method: body ? "POST" : "GET", headers: { "x-edify": "1", "content-type": "application/json", cookie }, body: body && JSON.stringify(body) }));
const boss = sess("boss@edify.test", "admin");
const file = (n, kind = "job") => ({ id: "f" + n, name: n + ".esx", size: 9, kind, chunks: 1 });
const mails = async (fn) => { const log = console.log, out = []; console.log = (m) => out.push(String(m).split("\n")[0]); try { await fn(); } finally { console.log = log; } return out; };

test("add a client: one email with all three, the deposit waits for the signature, and nobody pays twice", async () => {
  const sent = await mails(async () => { await call("admin/create", { email: "yes@acme.test", name: "Yes Owner", company: "Acme", invite: true }, boss); });
  assert.equal(sent.length, 1); assert.match(sent[0], /yes@acme.test: Welcome to The Two-Hour Estimate/);
  const c = await L.clientForEmail("yes@acme.test"), links = P.startLinks(c), t = new URL(links.sign).searchParams.get("for");
  const mail = packetEmail({ name: "Yes", signUrl: "SIGN", payUrl: "PAY", portalLink: "PORTAL" }).html;
  for (const x of ["SIGN", "PAY", "PORTAL"]) assert.ok(mail.includes(`href="${x}"`));
  assert.ok(!packetEmail({ name: "", signUrl: "SIGN", payUrl: "PAY", portalLink: "PORTAL", signed: true, paid: true }).html.includes('href="PAY"'));
  const get = (q) => S.default(new Request("http://localhost/api/sign?" + q));
  assert.match((await get(`pay=1&for=${encodeURIComponent(t)}`)).headers.get("location"), /^\/start\/\?for=.*first=1$/);
  assert.equal((await (await get(`for=${encodeURIComponent(t)}`)).json()).company, "Acme");
  assert.equal((await get("for=nonsense.token")).status, 410);
  // signs with a different email: still this client's account
  const r = await (await S.default(new Request("http://localhost/api/sign", { method: "POST", headers: { "content-type": "application/json", "x-edify": "1" }, body: JSON.stringify({ company: "Acme", address: "1 Main", name: "Yes Owner", title: "Owner", email: "other@acme.test", phone: "5", agree: true, signature: "Yes Owner", version: AGREEMENT.version, for: t }) }))).json();
  assert.ok(r.pay); assert.equal((await L.getClient(c.id)).agreement.status, "signed"); assert.equal(await L.clientForEmail("other@acme.test"), null);
  assert.match((await get(`pay=1&for=${encodeURIComponent(t)}`)).headers.get("location"), new RegExp("client_reference_id=" + r.id));
  const paid = await L.getClient(c.id); paid.deposit.paid = true; await L.saveClient(paid);
  assert.equal((await get(`pay=1&for=${encodeURIComponent(t)}`)).headers.get("location"), "/portal/");
});

test("the clock starts when both are in, once, and tells both sides", async () => {
  const { client: c } = await L.createClient({ email: "clock@acme.test", name: "Clo", company: "Clock Co" }), ck = sess("clock@acme.test", "client");
  c.agreement.status = "signed"; c.deposit.paid = true; c.files = [1, 2, 3].map((n) => file(n)); await L.saveClient(c);
  let me, out = await mails(async () => { me = await (await call("jobs-done", { done: true }, ck)).json(); });
  assert.equal(me.tasks.clock.startedAt, null); assert.deepEqual(me.tasks.clock.waiting, ["scorecard"]);
  assert.equal(out.length, 1); assert.match(out[0], /ESTIMATES IN: Clock Co sent 3 files/);
  assert.equal((await call("day1", { at: "2099-01-04T08:00" }, ck)).status, 400);
  out = await mails(async () => { me = await (await call("scorecard", { rows: [{ name: "1", hours: 30 }], submit: true }, ck)).json(); });
  assert.equal(out.length, 2); assert.equal(me.tasks.clock.day, 1); const { readyOn, day1From, startedAt } = me.tasks.clock;
  assert.equal("build" in me.client, false); assert.equal("strategy" in me.client, false);
  // a reopened scorecard doesn't restart it
  await call("admin/update", { id: c.id, patch: { scorecardStatus: "draft" } }, boss);
  out = await mails(async () => { me = await (await call("scorecard", { rows: [], submit: true }, ck)).json(); });
  assert.equal(out.length, 0); assert.equal(me.tasks.clock.startedAt, startedAt);
  // Day 1 waits for the build
  const before = new Date(Date.parse(day1From) - 864e5).toISOString().slice(0, 10);
  assert.equal((await call("day1", { at: before + "T08:00" }, ck)).status, 400);
  assert.equal((await call("day1", { at: day1From + "T08:00" }, ck)).status, 200);
  // and Second Chair follows it, Day 1 through Day 30
  const desk = async () => (await L.getClient(c.id)).desk, start = L.trainingDays(await L.getClient(c.id))[0];
  assert.equal((await desk()).from, start); assert.equal((await desk()).until, new Date(Date.parse(start) + 29 * 864e5).toISOString().slice(0, 10));
  await call("admin/update", { id: c.id, patch: { day1: "" } }, boss); assert.equal((await desk()).on, false);
});

test("unpaid or unsigned never starts it; hold keeps it off", () => {
  const base = () => ({ ...L.blankClient({ email: "x@y.z" }), jobsDone: true, files: [file(1)], scorecard: { status: "submitted", rows: [], fileIds: [] } });
  const a = base(); assert.equal(L.startClock(a), false);
  a.deposit.paid = true; assert.equal(L.startClock(a), false);
  a.agreement.status = "signed"; assert.equal(L.startClock(a), true); assert.equal(L.startClock(a), false);
  B.patchBuild(a, { clock: "hold" }); assert.equal(L.startClock(a), false); assert.equal(L.tasksFor(a).clock.hold, true);
  const old = base(); delete old.clock; delete old.build; delete old.walk; old.agreement.status = "signed"; old.deposit.paid = true; // a record from before this existed
  assert.equal(L.tasksFor(old).clock.startedAt, null); assert.equal(L.startClock(old), true); assert.equal(B.buildView(old).steps.length, B.STEPS.length);
});

test("days are counted in Chicago, and it says how late it is", () => {
  const c = { clock: { startedAt: "2027-01-05T03:30:00Z" }, files: [] }; // 9:30 PM on the 4th
  const at = (d) => B.clockFor(c, [], new Date(d));
  assert.equal(at("2027-01-05T04:00:00Z").day, 1); assert.equal(at("2027-01-05T15:00:00Z").day, 2); assert.equal(at("2027-01-05T15:00:00Z").readyOn, "2027-01-11"); assert.equal(B.clockFor({ clock: { startedAt: "2027-01-02T18:00:00Z" }, files: [] }, []).day1From, "2027-01-11"); // the 9th is a Saturday
  assert.equal(at("2027-01-10T18:00:00Z").late, 0); assert.equal(at("2027-01-12T18:00:00Z").late, 2);
  c.build = { readyAt: "x" }; assert.equal(at("2027-01-12T18:00:00Z").late, 0);
});

test("the walkthrough needs consent, reaches EDIFY and can be taken back", async () => {
  const { client: c } = await L.createClient({ email: "walk@acme.test", company: "Walk Co" }), ck = sess("walk@acme.test", "client"), text = "Flood cut two feet all four walls. ".repeat(10);
  assert.equal((await call("walk", { text }, ck)).status, 400); assert.equal((await call("walk", { text: "hi", consent: true }, ck)).status, 400);
  const me = await (await call("walk", { text, consent: true }, ck)).json(); assert.ok(me.tasks.onboarding.find((t) => t.id === "walk").done);
  const ad = await (await call("admin/client?id=" + c.id, null, boss)).json(); assert.equal(ad.walk.text, text.trim()); assert.ok(ad.build.steps.find((s) => s.id === "walk").done);
  assert.equal((await call("admin/build", { id: c.id, step: "read", done: true }, ck)).status, 403);
  await call("walk/delete", {}, ck); assert.equal(await store().get("walks/" + c.id, { type: "json" }), null);
});

test("files only go up once the box is checked", async () => {
  await L.createClient({ email: "clean@acme.test" }); const ck = sess("clean@acme.test", "client");
  const go = async (b) => (await call("upload/start", { size: 10, ...b }, ck)).status;
  assert.equal(await go({ name: "a.esx", kind: "job" }), 400); assert.equal(await go({ name: "a.esx", kind: "job", clean: true }), 200);
  assert.equal(await go({ name: "a.m4a", kind: "walk" }), 400); assert.equal(await go({ name: "a.m4a", kind: "walk", consent: true }), 200); assert.equal(await go({ name: "a.esx", kind: "walk", consent: true }), 400);
});

test("training focus leads with the biggest gap", () => {
  const f = B.focusFor({ supplements: 1, margin: 31, turnaroundHours: 30 }, L.TARGETS);
  assert.deepEqual(f.map((x) => x.lead), [false, true, false]);
  assert.ok(B.focusFor({ supplements: null, margin: null, turnaroundHours: null }, L.TARGETS).every((x) => !x.lead && x.gap === null));
});
