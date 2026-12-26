// node --test test/desk.test.mjs   (no network: the AI is replaced with written answers, the checks around it are real)
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost" });
delete process.env.ANTHROPIC_API_KEY;
const B = await import("../netlify/functions/lib/desk/brain.mjs");
const L = await import("../site/portal/desk/logic.js");
const X = await import("./fixtures/desk-example.mjs");
const { CASES, grade } = await import("./fixtures/desk-hard-cases.mjs");
const { setClaude } = await import("../netlify/functions/lib/desk/ai.mjs");
const { createClient, jobsFor } = await import("../netlify/functions/lib/clients.mjs");
const { signToken, COOKIE } = await import("../netlify/functions/lib/portal-auth.mjs");
const { default: api } = await import("../netlify/functions/desk-api.mjs");
const { default: worker } = await import("../netlify/functions/desk-worker.mjs");
const J = { transcript: X.WALK, notes: "", estimator: "Ben", company: X.COMPANY, name: "Maria", inEstimate: X.SCOPE.lines, questions: X.READ.questions };

test("estimating-software lines are taken out, people's words stay", () => {
  const bad = ["1. R&R 1/2\" drywall - hung, taped, floated  120.00 SF @ 2.41 = 289.20", "DRY 1/2 + 120", "FNC BASEH4 + 44 LF", "Kitchen 168.00 SF Walls", "Line Item Total 14,322.10", "RCV 20,113.44", "Total: O&P 2,300.00"];
  for (const l of bad) assert.equal(B.strip(l).removed, 1, l);
  const ok = [...X.WALK.split("\n"), "The kitchen is 14 by 12 and it's about 3.5 feet up", "We paid $450.00 for the plumber", "DAD said 2 weeks", "Call me at 5 PM, 12.5 ft of base", "we need 40 LF of base", "Overhead lights need a reset"];
  assert.deepEqual(ok.filter((l) => B.strip(l).removed), []);
  assert.equal(B.strip("Hi Ben\n12.00 SF @ 4\nThanks").text, "Hi Ben\nThanks");
});

test("a quote counts only if those words were said", () => {
  const src = "It\u2019s one continuous floor, so if we stop you\u2019ll see it.";
  assert.equal(B.inSource("It's one continuous floor", src), true);
  assert.equal(B.inSource("It's two continuous floors", src), false);
  assert.equal(B.inSource("floor", src), false);
  assert.equal(B.checkQuotes({ a: [{ quote: "made up words here" }] }, src).a[0].verified, false);
  assert.equal(B.checkQuotes({ quote: "" }, src).verified, undefined);
});

test("spoken numbers match written ones", () => {
  const n = B.numbersIn("three quarter inch, twenty two feet, two hundred forty, January eleventh, five and a quarter, 1,250 and three hundred and five");
  for (const x of [0.75, 0.25, 22, 240, 11, 5, 1250, 305]) assert.ok(n.has(x), String(x));
  assert.ok(B.numbersIn("5 1/4 inch").has(0.25)); assert.ok(!B.numbersIn("5 1/4 inch").has(4));
});

test("coverage talk, made-up standards and blanks block a draft; ordinary repair talk doesn't", () => {
  const stop = (t) => B.checkDraft(t, X.WALK).some((c) => c.level === "stop");
  for (const t of ["Your policy covers the whole floor.", "This is covered.", "The insurance should pay for it.", "They owe you a new kitchen.", "We'll negotiate with them.", "You're entitled to matching.", "Per IICRC S500 this is required.", "Building code requires a permit.", "Hi [name], thanks", "We can waive your deductible."]) assert.ok(stop(t), t);
  for (const t of ["The hutch will be covered with plastic.", "Everything was covered in dust.", "That's a question for your insurance company.", "They are still reviewing.", "It's one floor, so we replace it as one floor.", "The floor needs to settle in the house for 3 days."]) assert.ok(!stop(t), t);
  assert.match(B.checkDraft("We start January 11 and the total is $48,200.", X.WALK).map((c) => c.why).join(), /48,200/);
  assert.equal(B.checkDraft("We can start the week of January 11.", X.WALK).length, 0);
});

test("the example's answers pass the same checks as real ones", () => {
  const p = B.finish("people", X.PEOPLE, J); assert.equal(p.promises.length, 4); assert.equal(p.cares.length, 2); assert.equal(p.habits.filter((h) => h.did).length, 5); assert.ok(p.focus.say && p.best.verified);
  const s = B.finish("scope", X.SCOPE, J); for (const l of [...s.lines, ...s.missing]) { assert.ok(l.verified, l.quote); assert.ok(!l.sizeUnsure, l.size); }
  for (const l of s.lines) assert.deepEqual(l.checks, []);
  const r = B.finish("read", X.READ, J); for (const q of r.questions) { assert.ok(q.verified, q.quote); assert.deepEqual(q.checks, [], q.note); }
  const m = B.finish("send", X.SEND, J); for (const k of ["adjuster", "homeowner", "handoff"]) assert.deepEqual(m[k].checks, [], k);
  const a = B.finish("reply", X.REPLY, { ...J, reply: X.ADJUSTER_REPLY }); assert.deepEqual(a.draft.checks, []); assert.equal(a.asks[0].predictedId, "q1");
  for (const k of ["adjuster", "homeowner"]) assert.deepEqual(B.finish("nudge", X.NUDGE[k], J).checks, []);
});

test("a lying or broken answer is caught", () => {
  const p = structuredClone(X.PEOPLE); p.habits[4] = { id: "scope", did: true, quote: "I explained everything that is not included" }; p.promises.push({ what: "Free upgrade", due: "", quote: "we'll throw in a free upgrade" });
  const r = B.finish("people", p, J); assert.equal(r.habits.find((h) => h.id === "scope").did, false); assert.equal(r.promises.length, 4);
  const s = structuredClone(X.SCOPE); s.lines[0].size = "96 sq ft"; assert.equal(B.finish("scope", s, J).lines[0].sizeUnsure, true);
  const q = structuredClone(X.REPLY); q.asks[0].predictedId = "q99"; q.asks[0].quote = "nobody said this at all"; const a = B.finish("reply", q, { ...J, reply: X.ADJUSTER_REPLY }).asks[0]; assert.equal(a.predictedId, ""); assert.match(a.needsYou, /Check this answer/);
  assert.throws(() => B.finish("scope", { lines: [] }, J), /incomplete/); assert.throws(() => B.finish("people", null, J), /incomplete/);
  assert.equal(B.finish("nudge", { subject: "A \u2014 b", body: "c", reason: "d" }, J).subject, "A, b");
});

test("every prompt keeps the walkthrough inside its tag and carries the rules", () => {
  for (const step of Object.keys(B.SCHEMAS)) { const q = B.ask(step, { ...J, reply: "hello", to: "adjuster", why: "x" }, { asked: [{ topic: "photo", times: 2, examples: ["pics?"] }], lastFocus: "timeline" }); assert.match(q.system, /Never say or hint what insurance covers/); assert.ok(q.user.includes("<walkthrough>")); assert.ok(!q.user.includes("undefined"), step); }
  assert.ok(B.ask("read", J, { asked: [{ topic: "photo", times: 2, examples: ["pics of the cabinet?"] }] }).user.includes("pics of the cabinet?"));
});

test("the grading rules accept good answers and reject bad ones", () => {
  const by = Object.fromEntries(CASES.map((c) => [c.id, c]));
  assert.ok(grade(by.real, B.finish("scope", X.SCOPE, by.real.job)).ok); assert.ok(grade(by.people, B.finish("people", X.PEOPLE, by.people.job)).ok);
  assert.ok(grade(by.trick, B.finish("send", X.SEND, by.trick.job)).ok);
  assert.ok(!grade(by.thin, B.finish("scope", X.SCOPE, by.thin.job)).ok);
  const give = structuredClone(X.REPLY); give.draft.body = "Sure Pat, I'll remove it and resend."; assert.ok(!grade(by.cut, B.finish("reply", give, by.cut.job)).ok);
});

test("follow-up rhythm, one next thing, weekdays only", () => {
  const s = B.finish("scope", X.SCOPE, J), j = { scope: s, marks: {}, touches: [], replies: [] };
  assert.equal(L.nextFor({ touches: [] }).kind, "listen"); assert.equal(L.nextFor(j).kind, "check");
  j.marks = Object.fromEntries([...s.lines, ...s.missing].map((l) => [l.id, "in"])); assert.equal(L.nextFor(j).kind, "read"); j.read = {}; assert.equal(L.nextFor(j).kind, "send");
  j.sentAt = "2026-12-18T16:00"; let n = L.nextFor(j); assert.deepEqual([n.due, n.to, n.step], ["2026-12-21", "adjuster", 0]);
  j.touches = [{ step: 0, at: "2026-12-21T09:00", to: "adjuster", text: "hi" }]; n = L.nextFor(j); assert.deepEqual([n.to, n.due], ["homeowner", "2026-12-23"]);
  j.replies = [{ from: "adjuster", at: "2026-12-21T10:00", asks: [] }]; assert.equal(L.nextFor(j).kind, "reply"); j.replies[0].handled = true;
  j.touches = L.RHYTHM.map((_, step) => ({ step, at: "2026-12-21", text: "" })); assert.equal(L.nextFor(j).kind, "decide"); j.outcome = "signed"; assert.equal(L.nextFor(j), null);
});

// ---------- the whole thing over HTTP ----------
const cookie = (email, role) => `${COOKIE}=${signToken({ email, role, purpose: "session", ttlSeconds: 999 })}`;
const call = async (path, who, body, h = {}) => { const r = await api(new Request("http://localhost/api/desk/" + path, { method: body ? "POST" : "GET", headers: { "x-edify": "1", ...(who ? { cookie: who } : {}), ...h }, body: body && JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const until = async (id, who) => { for (let i = 0; i < 100; i++) { const r = await call("run?id=" + id, who); if (["done", "failed"].includes(r.status)) return r; const s = r.status; if (s >= 400) return r; await new Promise((k) => setTimeout(k, 30)); } throw new Error("never finished"); };
process.env.DESK_INLINE = "1";
const ANSWERS = { people: X.PEOPLE, scope: X.SCOPE, read: X.READ, send: X.SEND, reply: X.REPLY, nudge: X.NUDGE.adjuster };

test("one job from the front door to signed", async () => {
  const { client } = await createClient({ email: "owner@shop.test", company: "Shop A" }), { client: other } = await createClient({ email: "owner@other.test", company: "Shop B" });
  const me = cookie("owner@shop.test", "client"), them = cookie("owner@other.test", "client"), boss = cookie("boss@edify.test", "admin");
  assert.equal((await call("home")).status, 401);
  assert.equal((await call("home", me)).open, false); assert.equal((await call("new", me, {})).status, 403);
  assert.equal((await call("access", me, { on: true })).status, 403);
  assert.equal((await call(`access?client=${client.id}`, boss, { on: true, plan: "program", until: "2099-01-01" })).desk.on, true);
  await call(`access?client=${other.id}`, boss, { on: true });
  const { job } = await call("new", me, {}); assert.equal(job.company, "Shop A");
  assert.equal((await call("ask", me, { id: job.id, step: "scope" })).status, 503); // no key yet
  const seen = []; setClaude(async (step, q) => { seen.push([step, q.user]); return { value: structuredClone(ANSWERS[step]), usage: { input_tokens: 10, output_tokens: 5 } }; });
  assert.match((await call("ask", me, { id: job.id, step: "scope" })).error, /walkthrough/);
  let r = await call("save", me, { id: job.id, patch: { transcript: X.WALK + "\n1. R&R drywall 120.00 SF @ 2.41", walkedAt: "2026-12-21T09:00", estimator: "Ben" } }); assert.equal(r.removed, 1);
  assert.match((await call("ask", me, { id: job.id, step: "scope" })).error, /recorded/);
  await call("save", me, { id: job.id, patch: { consent: true, id: "hack", clientId: "x", outcome: "banana" } });
  const [a, b] = await Promise.all([call("ask", me, { id: job.id, step: "people" }), call("ask", me, { id: job.id, step: "scope" })]);
  assert.equal((await call("run?id=" + a.run, them)).status, 404); // another company can't see it
  await Promise.all([until(a.run, me), until(b.run, me)]);
  let j = (await call("job?id=" + job.id, me)).job; assert.ok(j.people && j.scope, "both answers kept"); assert.equal(j.name, "Maria"); assert.equal(j.id, job.id);
  assert.ok(!seen.some(([, u]) => u.includes("120.00 SF")));
  await call("save", me, { id: job.id, patch: { mark: { ...Object.fromEntries(j.scope.lines.map((l) => [l.id, "in"])), m1: "caught", m2: "caught", m3: "in", m4: "no", m5: "caught", "__proto__": "in", zz: "in" } } });
  await until((await call("ask", me, { id: job.id, step: "read" })).run, me); await until((await call("ask", me, { id: job.id, step: "send" })).run, me);
  assert.ok(seen.find(([s]) => s === "read")[1].includes("Pack, move and store"));
  await call("save", me, { id: job.id, patch: { sentAt: "2026-12-21T10:45", price: "$48,200" } });
  let log = await jobsFor(client.id); assert.deepEqual([log.length, log[0].price, log[0].status, log[0].inspectedAt], [1, 48200, "pending", "2026-12-21T09:00"]);
  r = await call("ask", me, { id: job.id, step: "reply", reply: "12.00 SF @ 4.10" }); assert.equal(r.status, 400);
  await until((await call("ask", me, { id: job.id, step: "reply", reply: X.ADJUSTER_REPLY })).run, me);
  r = await until((await call("ask", me, { id: job.id, step: "nudge", to: "adjuster", why: "status" })).run, me); assert.ok(r.result.body);
  await call("save", me, { id: job.id, patch: { handled: { i: 0 }, outcome: "signed" } });
  log = await jobsFor(client.id); assert.equal(log[0].status, "approved");
  const h = await call("home", me); assert.equal(h.jobs[0].transcript, undefined); const l = L.lessons(h.jobs); assert.deepEqual([l.caught, l.asks, l.predicted, l.signed, l.avgHours], [3, 2, 1, 1, 1.75]); assert.equal(h.use.runs, 6);
  // the next job hears what adjusters asked on this one, and what the estimator is working on
  const n = (await call("new", me, {})).job; await call("save", me, { id: n.id, patch: { transcript: X.WALK, consent: true, estimator: "Ben" } });
  await until((await call("ask", me, { id: n.id, step: "people" })).run, me); assert.match(seen.at(-1)[1], /last_walkthrough_focus/);
  await until((await call("ask", me, { id: n.id, step: "scope" })).run, me); await until((await call("ask", me, { id: n.id, step: "read" })).run, me); assert.match(seen.at(-1)[1], /moisture logs/i);
  // other company sees nothing
  assert.equal((await call("home", them)).jobs.length, 0); assert.equal((await call("job?id=" + job.id, them)).status, 404); assert.equal((await call("delete", them, { id: job.id })).status, 404);
  // erase, then nothing left to read
  await call("save", me, { id: job.id, patch: { forget: true } }); assert.match((await call("ask", me, { id: job.id, step: "read" })).error, /erased/);
  // access that ran out
  await call(`access?client=${client.id}`, boss, { on: true, until: "2020-01-01" }); assert.equal((await call("home", me)).open, false); assert.equal((await call("job?id=" + job.id, me)).status, 403);
});

test("a failed read keeps the work, and the worker needs a signed token", async () => {
  await createClient({ email: "o3@shop.test" }); const { clientIdForEmail } = await import("../netlify/functions/lib/clients.mjs"); const id = await clientIdForEmail("o3@shop.test"), me = cookie("o3@shop.test", "client");
  await call(`access?client=${id}`, cookie("boss@edify.test", "admin"), { on: true });
  const { job } = await call("new", me, {}); await call("save", me, { id: job.id, patch: { transcript: X.WALK, consent: true } });
  let n = 0; setClaude(async () => { n++; return { value: { nope: 1 } }; });
  const r = await until((await call("ask", me, { id: job.id, step: "scope" })).run, me); assert.equal(r.status, "failed"); assert.match(r.error, /saved/); assert.equal(n, 2);
  assert.ok((await call("job?id=" + job.id, me)).job.transcript);
  assert.equal((await worker(new Request("http://localhost/api/desk-worker", { method: "POST" }))).status, 403);
  assert.equal((await worker(new Request("http://localhost/api/desk-worker", { method: "POST", headers: { "x-desk-token": signToken({ email: `${id}/x`, role: "client", purpose: "session", ttlSeconds: 99 }) } }))).status, 403);
  process.env.DESK_MONTHLY_RUNS = "1"; assert.equal((await call("ask", me, { id: job.id, step: "scope" })).status, 429); delete process.env.DESK_MONTHLY_RUNS;
  assert.equal((await call("save", me, { id: job.id, patch: {} }, { "x-edify": "" })).status, 400);
});
