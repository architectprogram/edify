// node --test test/desk.test.mjs   (no network: the AI is replaced with written answers, the checks around it are real)
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost" });
delete process.env.ANTHROPIC_API_KEY;
const B = await import("../netlify/functions/lib/desk/brain.mjs");
const L = await import("../site/portal/desk/logic.js"), N = await import("../netlify/functions/lib/desk/memory.mjs");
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
  for (const step of Object.keys(B.SCHEMAS)) { const q = B.ask(step, { ...J, reply: "hello", to: "adjuster", why: "x", first: X.SCOPE.lines, mine: "Hang drywall", corrections: { added: [] } }, { asked: [{ topic: "photo", times: 2, examples: ["pics?"] }], lastFocus: "timeline" }); assert.match(q.system, /Never say or hint what insurance covers/); assert.ok(q.user.includes("<walkthrough>")); assert.ok(!q.user.includes("undefined"), step); }
  assert.ok(B.ask("read", J, { asked: [{ topic: "photo", times: 2, examples: ["pics of the cabinet?"] }] }).user.includes("pics of the cabinet?"));
});

test("the grading rules accept good answers and reject bad ones", () => {
  const by = Object.fromEntries(CASES.map((c) => [c.id, c]));
  assert.ok(grade(by.real, B.finish("scope", X.SCOPE, by.real.job)).ok); assert.ok(grade(by.people, B.finish("people", X.PEOPLE, by.people.job)).ok);
  assert.ok(grade(by.trick, B.finish("handoff", X.HANDOFF, by.trick.job)).ok);
  assert.ok(!grade(by.thin, B.finish("scope", X.SCOPE, by.thin.job)).ok);
  const it = (line, item, measure, a = "", b = "") => ({ line, action: "Replace", item, measure, a, b, h: "", get: measure === "unknown" ? "Measure it on site" : "" });
  assert.ok(grade(by.math, B.finish("items", { items: [it("s1", "Oak flooring", "floor", "14", "12"), it("s2", "Oak flooring", "floor", "13", "11")] }, by.math.job)).ok);
  assert.ok(grade(by.blank, B.finish("items", { items: [it("s1", "Subfloor", "unknown"), it("s2", "Vanity", "count", "1")] }, by.blank.job)).ok);
});

const R = await import("../netlify/functions/lib/desk/rhythm.mjs");
test("it learns only what a person agrees to, and follows it on the next job", () => {
  const r = R.blankRhythm(), told = () => JSON.stringify(R.rhythmFor(r).lines), rule = "Always seal the subfloor before new wood goes down.";
  assert.ok(told().includes("grout with tile")); R.patchRhythm(r, { off: { id: "b8", v: true } }); assert.ok(!told().includes("grout with tile")); R.patchRhythm(r, { off: { id: "b8", v: false } }); assert.ok(told().includes("grout with tile"));
  R.landRhythm(r, { rules: [{ kind: "scope", text: rule, why: "You added it." }, { kind: "scope", text: rule.toUpperCase(), why: "again" }] }, { from: "Maria" });
  assert.equal(r.proposed.length, 1); assert.ok(!told().includes("subfloor"), "not used before a yes");
  R.patchRhythm(r, { keep: { id: r.proposed[0].id } }); assert.ok(told().includes("subfloor")); assert.equal(r.proposed.length, 0);
  R.patchRhythm(r, { answer: { q: "style", i: 2 } }); assert.ok(told().includes("order the crews show up")); assert.ok(!told().includes("story read top to bottom"), "the line it contradicts goes quiet"); R.patchRhythm(r, { answer: { q: "style", i: 0 } }); assert.ok(!told().includes("order the crews show up"), "a new answer replaces the old one"); assert.ok(told().includes("story read top to bottom"), "and the quiet line comes back");
  const id = r.rules.at(-1).id; R.patchRhythm(r, { drop: id }); assert.equal(R.rhythmView(r).questions.find((q) => q.id === "style").done, false);
  R.patchRhythm(r, { add: { kind: "scope", text: "R&R drywall 120.00 SF @ 2.41" } }); assert.ok(!told().includes("2.41"));
  for (let i = 0; i < 9; i++) R.landRhythm(r, { rules: [] }, { from: "x", job: "job" + i, example: { walk: "the walk", mine: "the scope" } }); assert.equal(r.examples.length, 7);
  R.landRhythm(r, { rules: [] }, { from: "x", job: "job8", example: { walk: "the walk", mine: "the scope" } }); assert.equal(r.examples.length, 7, "the same job twice is one example");
  assert.equal(R.rhythmFor(r, "job8").examples.length, 6, "a job never sees its own scope"); R.patchRhythm(r, { forget: "job8" }); assert.equal(r.examples.length, 6);
  assert.equal(R.rhythmView(r).examples[0].walk, undefined);
  const q = B.ask("scope", J, { asked: [], lastFocus: "", rhythm: R.rhythmFor(r) }).user; assert.ok(q.includes("subfloor") && q.includes("the scope") && q.includes("<how_this_estimator_works>"));
  assert.ok(!B.ask("read", J, { rhythm: R.rhythmFor(r) }).user.includes("scopes_they_wrote_before"));
  for (const x of R.QUESTIONS) for (const [, rule] of x.a) assert.ok(rule.length > 20);
});

test("corrections, the score and the square feet are plain counting", () => {
  const s = B.finish("scope", X.SCOPE, J), j = { scope: s, marks: { s1: "in", s2: "no", m1: "caught", m2: "in", m3: "no" }, edits: { s3: { work: "Paint every wall", size: "" } }, added: [{ id: "a1", room: "Kitchen", section: "Misc", work: "Haul off", size: "" }], notesFor: {} };
  const c = L.corrections(j); assert.deepEqual([c.reworded.length, c.added.length, c.taken_out.length, c.your_suggestion_not_needed.length], [1, 1, 1, 1]);
  assert.equal(L.fit(j), null); j.agreedAt = "x"; assert.deepEqual(L.fit(j), { right: 7, of: 10 });
  assert.equal(L.corrections({ scope: s, marks: { s1: "in", m1: "caught" } }), null);
  const b = N.brief(j); assert.ok(b.inEstimate.some((l) => l.work === "Haul off")); assert.ok([...b.undecided, ...b.inEstimate].some((l) => l.work === "Paint every wall"));
  assert.equal(L.area({ section: "Floor", size: "14 x 12" }), "168 sq ft"); assert.equal(L.area({ section: "Walls", size: "14 x 12" }), ""); assert.equal(L.area({ section: "Floor", size: "two rooms" }), "");
  const mixed = B.inOrder([{ room: "A", section: "Tile" }, { room: "B", section: "Floor" }, { room: "A", section: "Ceiling" }]); assert.deepEqual(mixed.map((l) => l.room + l.section), ["ACeiling", "ATile", "BFloor"]);
});

test("line items: the code does the math, and only on sizes somebody said", () => {
  const s = B.finish("scope", X.SCOPE, J), j = { transcript: X.WALK, scope: s, marks: Object.fromEntries([...s.lines, ...s.missing].map((l) => [l.id, "in"])), people: B.finish("people", X.PEOPLE, J) }, b = N.brief(j);
  const r = B.finish("items", X.ITEMS, b), by = (t) => r.items.find((x) => x.item.includes(t));
  assert.equal(by("Drywall").qty, 44); assert.equal(by("oak flooring").qty, 168); assert.equal(by("Kitchen walls").qty, ""); assert.ok(by("Kitchen walls").get);
  const lie = structuredClone(X.ITEMS); lie.items[2] = { ...lie.items[2], measure: "walls", a: "14", b: "12", h: "9", get: "" }; const w = B.finish("items", lie, b).items.find((x) => x.item.includes("Kitchen walls")); assert.deepEqual([w.qty, w.get], ["", "Get this size."], "nobody said nine feet");
  const short = { items: X.ITEMS.items.filter((x) => x.line !== "s3").concat({ ...X.ITEMS.items[0], line: "s99" }) }, f = B.finish("items", short, b).items; assert.ok(f.some((x) => x.line === "s3" && x.get.includes("left this line out"))); assert.ok(!f.some((x) => x.line === "s99"));
  const h = B.finish("handoff", X.HANDOFF, b); assert.deepEqual(h.checks, []); for (const t of ["Order of work", "What we promised", "Scope: Dining room", "February 3"]) assert.ok(h.body.includes(t), t);
  assert.equal(L.itemFixes({ items: r }), null);
  const live = { ...j, items: r, handoff: h, itemMarks: Object.fromEntries(r.items.filter((x) => x.room === "Dining room").map((x) => [x.id, "no"])), itemsAdded: [{ id: "x1", room: "Attic", section: "Misc", action: "Install", item: "Hatch", qty: 1, unit: "EA" }] }, bl = L.handoffNow(live).map((x) => x[0]);
  assert.ok(bl.includes("Scope: Attic") && bl.includes("Scope: Kitchen") && !bl.includes("Scope: Dining room"), "the handoff follows the list"); assert.ok(!L.handoffWords(live).includes("Scope:"));
  const lb = N.brief(live); assert.ok(lb.inEstimate.some((l) => l.work === "Install Hatch") && !lb.inEstimate.some((l) => l.room === "Dining room"));
  const c = L.itemFixes({ items: r, itemEdits: { i3: { item: "Kitchen walls", action: "Paint", qty: 416, unit: "SF" } }, itemsAdded: [{ id: "x1", room: "Kitchen", action: "Labor", item: "Haul off", qty: "", unit: "" }], itemMarks: { i1: "no", i2: "in" } }); assert.deepEqual([c.reworded.length, c.added.length, c.taken_out.length], [1, 1, 1]);
  assert.deepEqual([L.sized("22 x 8"), L.sized("1,200 sq ft"), L.sized("12.5 by 10 ft"), L.sized("two rooms"), L.sized("0"), L.sized("22 x")], [{ qty: 176, how: "22 x 8" }, { qty: 1200, how: "" }, { qty: 125, how: "12.5 x 10" }, null, null, null]);
  const walls = r.items.find((x) => x.qty === ""), filled = { items: r, itemEdits: { [walls.id]: { item: walls.item, action: walls.action, qty: 416, unit: "SF", how: "52 x 8" } } }; assert.equal(L.itemFixes(filled), null, "measuring is not a correction"); assert.equal(L.itemsNow(filled).find((x) => x.id === walls.id).how, "52 x 8");
  assert.deepEqual(L.fit({ agreedAt: "x", scope: s, items: r, itemMarks: { i1: "no" } }), { right: r.items.length - 1, of: r.items.length });
});

test("one next thing at a time, and a scorecard that waits for real numbers", () => {
  const s = B.finish("scope", X.SCOPE, J), j = { scope: s, marks: {} };
  assert.equal(L.nextFor({}).step, "walk"); assert.equal(L.nextFor(j).text, `${s.missing.length} quick questions`); j.marks = Object.fromEntries(s.missing.map((l) => [l.id, "in"])); assert.equal(L.nextFor(j).text, "Make the list");
  j.items = { items: [{ id: "i1", item: "a", action: "Paint", qty: 1, unit: "EA" }] }; assert.match(L.nextFor(j).text, /^1 item to enter/); j.itemMarks = { i1: "in" }; assert.equal(L.nextFor(j).text, "Ready to send");
  j.sentAt = "2026-12-18T16:00"; assert.match(L.nextFor(j).text, /price and time/); assert.equal(L.scorecard([j]).perHour, null);
  j.numbers = { siteMin: 50, writeMin: 70 }; j.price = 20000; assert.equal(L.nextFor(j).idle, true); assert.equal(L.scorecard([j]).perHour, null, "nothing decided yet"); j.outcome = "signed"; assert.equal(L.nextFor(j).step, "budget"); j.numbers.pmBudget = true; assert.equal(L.nextFor(j), null);
  const c = L.scorecard([j, { sentAt: "x", price: 10000, outcome: "lost", numbers: { siteMin: 60, writeMin: 60 } }, { price: 999999 }]); assert.deepEqual([c.hours, c.close, c.size, c.perHour], [2, 0.5, 15000, 3750]);
});

// ---------- the whole thing over HTTP ----------
const cookie = (email, role) => `${COOKIE}=${signToken({ email, role, purpose: "session", ttlSeconds: 999 })}`;
const call = async (path, who, body, h = {}) => { const r = await api(new Request("http://localhost/api/desk/" + path, { method: body ? "POST" : "GET", headers: { "x-edify": "1", ...(who ? { cookie: who } : {}), ...h }, body: body && JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const until = async (id, who) => { for (let i = 0; i < 100; i++) { const r = await call("run?id=" + id, who); if (["done", "failed"].includes(r.status)) return r; const s = r.status; if (s >= 400) return r; await new Promise((k) => setTimeout(k, 30)); } throw new Error("never finished"); };
process.env.DESK_INLINE = "1";
const ANSWERS = { people: X.PEOPLE, scope: X.SCOPE, items: X.ITEMS, handoff: X.HANDOFF, read: X.READ, send: X.SEND, reply: X.REPLY, nudge: X.NUDGE.adjuster, learn: { rules: [] } };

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
  const [m1, m2] = await Promise.all([call("ask", me, { id: job.id, step: "items" }), call("ask", me, { id: job.id, step: "handoff" })]); await Promise.all([until(m1.run, me), until(m2.run, me)]);
  j = (await call("save", me, { id: job.id, patch: { item: { id: "i3", item: "Kitchen walls", action: "Paint", qty: "416", unit: "sf" }, addItem: { room: "Kitchen", item: "Haul off", qty: "" }, itemMark: { i1: "in", i2: "no", zz: "in" }, handoff: "The job\n- Mine", numbers: { siteMin: "50", writeMin: 65, usedQC: true, location: "Oak Park", lossType: "Water", rooms: 2, bad: 1 } } })).job;
  assert.deepEqual([j.itemEdits.i3.qty, j.itemEdits.i3.unit, j.itemsAdded[0].id, j.itemMarks, j.handoff.body, j.numbers.siteMin, j.numbers.bad], [416, "SF", "x1", { i1: "in", i2: "no" }, "The job\n- Mine", 50, undefined]);
  await until((await call("ask", me, { id: job.id, step: "learn", part: "items" })).run, me); assert.ok(seen.at(-1)[1].includes("416 SF"));
  assert.ok(seen.find(([s]) => s === "read")[1].includes("Pack, move and store"));
  await call("save", me, { id: job.id, patch: { sentAt: "2026-12-21T10:45", price: "$48,200" } });
  let log = await jobsFor(client.id); assert.deepEqual([log.length, log[0].price, log[0].status, log[0].inspectedAt], [1, 48200, "pending", "2026-12-21T09:00"]); assert.deepEqual([log[0].siteMin, log[0].writeMin, log[0].usedQC, log[0].location, log[0].pmBudget], [50, 65, true, "Oak Park", "N"]);
  r = await call("ask", me, { id: job.id, step: "reply", reply: "12.00 SF @ 4.10" }); assert.equal(r.status, 400);
  await until((await call("ask", me, { id: job.id, step: "reply", reply: X.ADJUSTER_REPLY })).run, me);
  r = await until((await call("ask", me, { id: job.id, step: "nudge", to: "adjuster", why: "status" })).run, me); assert.ok(r.result.body);
  await call("save", me, { id: job.id, patch: { handled: { i: 0 }, outcome: "signed" } });
  log = await jobsFor(client.id); assert.equal(log[0].status, "approved");
  const h = await call("home", me); assert.equal(h.jobs[0].transcript, undefined); const l = N.lessons(h.jobs); assert.deepEqual([l.caught, l.asks, l.predicted, l.signed, l.avgHours], [3, 2, 1, 1, 1.75]); assert.equal(h.use.runs, 9);
  // the next job hears what adjusters asked on this one, and what the estimator is working on
  const n = (await call("new", me, {})).job; await call("save", me, { id: n.id, patch: { transcript: X.WALK, consent: true, estimator: "Ben" } });
  await until((await call("ask", me, { id: n.id, step: "people" })).run, me); assert.match(seen.at(-1)[1], /last_walkthrough_focus/);
  await until((await call("ask", me, { id: n.id, step: "scope" })).run, me); await until((await call("ask", me, { id: n.id, step: "read" })).run, me); assert.match(seen.at(-1)[1], /moisture logs/i);
  // their paper, and finding a word somebody said
  assert.equal((await call("home", me)).co.name, "Shop A"); assert.equal((await call("company", me, { patch: { color: "#1D5B4C" } })).co.color, "#1D5B4C"); assert.equal((await call("home", them)).co.color, "#0B4F7A");
  assert.ok((await call("find?q=hutch", me)).hits.length); assert.equal((await call("find?q=hutch", them)).hits.length, 0);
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

test("teaching: it writes blind, compares, and waits for a yes", async () => {
  await createClient({ email: "o4@shop.test" }); const { clientIdForEmail } = await import("../netlify/functions/lib/clients.mjs"); const id = await clientIdForEmail("o4@shop.test"), me = cookie("o4@shop.test", "client");
  assert.equal((await call("rhythm", me, { patch: {} })).status, 403);
  await call(`access?client=${id}`, cookie("boss@edify.test", "admin"), { on: true });
  const seen = [], LEARN = { rules: [{ kind: "scope", text: "Seal every subfloor.", why: "You added it.", replaces: "" }] };
  setClaude(async (step, q) => { seen.push([step, q.user]); return { value: structuredClone({ ...ANSWERS, learn: LEARN, teach: { got: ["drywall", "oak"], missed: ["seal the subfloor"], extra: [], ...LEARN } }[step]) }; });
  const first = (await call("new", me, {})).job.id, get = async () => (await call(`job?id=${first}`, me)).job, run = async (step) => { const r = await call("ask", me, { id: first, step }); return r.run ? until(r.run, me) : r; };
  await call("save", me, { id: first, patch: { owner: { last: "Delgado", first: "Maria", address: "214 Birch Lane, Riverside" }, transcript: X.WALK, consent: true } }); await run("scope");
  assert.match((await run("teach")).error, /Paste the scope/);
  await call("save", me, { id: first, patch: { mine: "Hang drywall at Maria's, new oak, seal the subfloor\n12.00 SF @ 4" } }); await run("scope"); assert.ok(!seen.at(-1)[1].includes("seal the subfloor"), "blind");
  assert.equal((await run("teach")).status, "done"); assert.ok(seen.at(-1)[1].includes("seal the subfloor") && !seen.at(-1)[1].includes("12.00 SF") && !seen.at(-1)[1].includes("Maria"));
  assert.deepEqual((await get()).blind, { got: 2, of: 3 }); assert.deepEqual((await get()).compare.missed, ["seal the subfloor"]);
  let r = (await call("home", me)).rhythm; assert.deepEqual([r.proposed.length, r.proposed[0].job, r.rules.length, r.examples.length], [1, first, 0, 1]); assert.ok(!JSON.stringify((await call("home", me)).jobs).includes("new oak, seal"));
  r = (await call("rhythm", me, { patch: { keep: { id: r.proposed[0].id } } })).rhythm; assert.equal(r.rules[0].text, "Seal every subfloor.");
  const { job } = await call("new", me, {}); await call("save", me, { id: job.id, patch: { transcript: X.WALK, consent: true } });
  await until((await call("ask", me, { id: job.id, step: "scope" })).run, me); assert.ok(seen.at(-1)[1].includes("Seal every subfloor."));
  await call("save", me, { id: job.id, patch: { agree: true } }); assert.match((await call("ask", me, { id: job.id, step: "learn" })).error, /nothing to learn/);
  const j = (await call("save", me, { id: job.id, patch: { line: { id: "s1", work: "Hang a full sheet", size: "" }, addLine: { room: "Kitchen", section: "Tile", work: "Grout" } } })).job; assert.equal(j.added[0].id, "a1"); assert.equal(j.edits.s1.work, "Hang a full sheet");
  LEARN.rules[0].text = "Hang full sheets."; await until((await call("ask", me, { id: job.id, step: "learn" })).run, me); assert.ok(seen.at(-1)[1].includes("Hang a full sheet")); assert.equal((await call("home", me)).rhythm.proposed[0].text, "Hang full sheets.");
});

test("seven hour-long job walks still fit in one request", () => {
  const r = R.blankRhythm(), talk = (n) => "Ben: That wall is about twelve feet and it all has to come out. ".repeat(Math.ceil(n / 64)).slice(0, n);
  for (let i = 0; i < 7; i++) R.landRhythm(r, { rules: [] }, { from: "x", job: "j" + i, example: { walk: talk(60000), mine: talk(9000) } });
  const q = B.ask("scope", { ...J, transcript: talk(90000) }, { asked: [], lastFocus: "", rhythm: R.rhythmFor(r) }), size = Buffer.byteLength(q.system + q.user + JSON.stringify(q.schema));
  assert.equal(r.examples.filter((e) => e.walk).length, 1); assert.ok(size < 262144, String(size)); assert.ok(Buffer.byteLength(JSON.stringify(r)) < 262144);
});

test("the budget: same math as the labor sheet, and the AI never sees a price", async () => {
  const { applyPatch, blankJob } = await import("../netlify/functions/lib/desk/patch.mjs"), j = blankJob("budgetjob1");
  j.scope = { lines: [{ id: "s1", room: "Kitchen", section: "Floor", work: "New oak", size: "" }], missing: [], unknown: [] }; j.items = { items: [{ id: "i1", section: "Floor", action: "Install", item: "Oak" }, { id: "i2", section: "Walls", action: "Paint", item: "Walls" }, { id: "i3", section: "Cabinetry & countertops", action: "Detach and reset", item: "Quartz countertop with sink" }, { id: "i4", section: "Millwork & trim", action: "Replace", item: "Baseboard, painted" }] };
  assert.deepEqual(L.budget(j).rows.map((r) => r.trade), ["Paint", "Trim & carpentry", "Flooring", "Countertops"]); assert.equal(L.budget(j).margin, null);
  applyPatch(j, { budget: { rows: { Flooring: { labor: "$10,000", material: 5000 }, Countertops: { bid: 1000, sub: true }, Bogus: { labor: 9 }, constructor: { labor: 9 } } } });
  let b = L.budget(j); assert.deepEqual([b.price, b.cost, Math.round(b.margin * 10) / 10, b.set, j.numbers.pmBudget], [19200, 10500, 45.3, 2, true]); assert.equal(b.short, 0);
  applyPatch(j, { budget: { op: 0 } }); b = L.budget(j); assert.deepEqual([b.price, Math.round(b.short)], [16200, 1266]);
  assert.ok(!/10000|16200/.test(JSON.stringify(N.brief(j)))); assert.equal(L.budget(j, { keep: { Flooring: 40 } }).rows.find((r) => r.trade === "Flooring").pay, 6000);
});

test("today: the biggest quiet job first, notes that can be found, and a company record that only takes safe values", async () => {
  const { applyPatch, blankJob } = await import("../netlify/functions/lib/desk/patch.mjs"), now = new Date("2026-12-21T12:00"), mk = (id, p) => ({ ...blankJob(id), name: id, sentAt: "2026-12-15T10:00", numbers: { siteMin: 1, writeMin: 1 }, agreedAt: "x", scope: { lines: [], missing: [], unknown: [] }, items: { items: [] }, ...p });
  const a = mk("small", { price: 9000 }), b = mk("big", { price: 60000, people: { homeowner: "Karin", cares: [{ what: "Sleep" }] } }), c = mk("called", { price: 90000, touches: [{ at: "2026-12-18T10:00", to: "homeowner", text: "Called" }] });
  assert.deepEqual(L.needs([a, b, c], now).map((x) => [x.id, x.kind, x.days]), [["big", "call", 4], ["small", "call", 4]]); assert.equal(L.weekdaysSince("2026-12-18T10:00", now), 1);
  assert.equal(L.isBlank(blankJob("x")), true); assert.equal(L.isBlank(a), false); assert.equal(L.money([a, b, c], now).open, 159000);
  assert.equal(applyPatch(b, { log: { text: "Gate code is on the fridge\n120.00 SF @ 2.41" } }), 1); assert.equal(b.log[0].text, "Gate code is on the fridge"); assert.ok(N.brief(b).notes.includes("Gate code"));
  assert.deepEqual(L.find([a, b], "gate fridge").map((h) => [h.id, h.step]), [["big", "walk"]]); assert.equal(L.find([a], "").length, 0);
  let co = L.patchCo({}, { name: "Shop", color: "red;}", logo: "data:image/svg+xml;base64,AAAA", goal: "$150,000", target: 400, keep: { Paint: 45, Nope: 1 } }); assert.deepEqual(co, { name: "Shop", goal: 150000, keep: { Paint: 45 } });
  co = L.shapeCo(L.patchCo(co, { logo: "data:image/png;base64,AAAA", color: "#ffee00" })); assert.equal(co.logo.length, 26); assert.equal(L.inkOf(co.color), "#10161B"); assert.equal(co.keep.Drywall, 50);
});

test("the handoff PDF is a well-formed file and long words still wrap", async () => {
  const { handoffPdf, wrap, width } = await import("../site/portal/desk/pdf.js");
  const s = Buffer.from(handoffPdf({ company: "Muñoz & Sons (LLC)", contact: ["555"], color: "#1D5B4C", ink: "#1D5B4C", title: "Kitchen", meta: "", blocks: Array.from({ length: 12 }, (_, i) => [`Part ${i}`, "It’s “done” \\ right".repeat(9)]), budget: { head: ["Trade", "a", "b", "c"], rows: [["Paint", "$1", "$2", "$3"]], total: ["All", "", "", "$3"] }, logo: null })).toString("latin1");
  const at = +s.match(/startxref\n(\d+)/)[1]; assert.equal(s.slice(at, at + 4), "xref"); for (const [i, m] of [...s.slice(at).matchAll(/(\d{10}) 00000 n/g)].entries()) assert.ok(s.startsWith(`${i + 1} 0 obj`, +m[1]));
  assert.ok(s.includes("Mu\xf1oz & Sons \\(LLC\\)")); assert.ok(+s.match(/\/Count (\d+)/)[1] > 1); assert.ok(wrap("W".repeat(200), 10, false, 100).every((l) => width(l, 10) <= 100));
});

test("forgotten items: only what fits the job is sent, five questions at most, and a double charge is raised by code", async () => {
  const { forgotten, twice } = await import("../netlify/functions/lib/desk/trades.mjs"), k = forgotten(X.WALK), u = B.ask("scope", J).user;
  assert.match(k, /Cabinets and tops/); assert.match(k, /transitions/); for (const no of [/Roof:/, /Mold:/, /Fire and smoke:/, /Tile:/]) assert.doesNotMatch(k, no);
  assert.match(forgotten("Smoke all through the attic"), /Fire and smoke/); assert.ok(u.includes(k)); assert.doesNotMatch(k + twice.toString(), /\$\d|\b[A-Z]{3} [A-Z0-9]{3,}\b/);
  const l = (work, room = "Bath") => ({ work, room }), T = (w, ...o) => twice(l(w), o.map((x) => l(x)));
  assert.match(T("Grout and seal the new tile", "Replace the floor tile"), /Grout may already/); assert.equal(T("Grout the cracked joints"), "");
  assert.match(T("Haul off the debris"), /not both/); assert.equal(T("Detach and reset the garbage disposal"), ""); assert.match(T("Prime the new drywall"), /once/); assert.match(T("Get the permit"), /Call the city/);
  assert.match(T("Disconnect and reconnect the sink", "Detach and reset the top and sink"), /sink is also in/); assert.equal(twice(l("Reset the sink", "Bath"), [l("Reset the sink", "Kitchen")]), "");
  assert.match(T("Move the contents of the closet", "Pack and move the furniture"), /once per real room/); assert.equal(T("Replace the baseboard", "Hang drywall"), "");
  const many = structuredClone(X.SCOPE); many.missing.push(...many.missing.map((m) => ({ ...m, note: "It was 412 feet away." }))); const s = B.finish("scope", many, J); assert.equal(s.missing.length, 5);
  assert.match(s.missing[2].twice, /sink is also in "Detach and reset the quartz/); for (const m of s.missing) assert.deepEqual(m.checks, [], m.note);
  const lie = structuredClone(X.SCOPE); lie.missing[0].note = "The hutch is 412 pounds."; assert.match(B.finish("scope", lie, J).missing[0].checks[0].why, /412/);
});

test("a note's blank is filled by a person, and never reaches the AI unfilled", () => {
  const j = { transcript: X.WALK, scope: B.finish("scope", X.SCOPE, J), marks: { m4: "caught" } }, note = () => N.brief(j).inEstimate.find((l) => l.id === "m4").note;
  assert.equal(note(), "The fridge and range are standing on the floor we're tearing out."); j.notesFor = { m4: j.scope.missing[3].note.replace(L.BLANK, "the garage") }; assert.match(note(), /We'll move them to the garage and bring them back/);
});

test("names and addresses never reach the AI, and come back in what it writes", () => {
  const owner = { last: "Woods", first: "Tom & Lisa", address: "1420 N Maple Street, Oak Park, IL 60302" };
  const said = "Ben: Tom, Lisa, hi. TOM: Hey. The woods behind us flooded. Mr. Woods, you're at 1420 Maple St, right? The maple floor at Maple Street is cupped. Call me at 312-555-0188 or tom.w@mail.com. Claim number is 44AB-99812.";
  const j = { owner, name: "Woods, Tom", transcript: said, notes: "Oak Park permit", scope: { lines: [], missing: [], unknown: [] }, touches: [{ at: "2026-01-02", to: "homeowner", text: "Hi Lisa" }] };
  const all = B.ask("send", { ...N.brief(j) }, {}); for (const no of [/\bTom\b/i, /\bLisa\b/i, /\bWoods\b/, /1420/, /Maple S/i, /60302/, /555-0188/, /mail\.com/, /99812/]) assert.doesNotMatch(all.user, no); assert.match(all.user, /woods behind us/); assert.match(all.user, /maple floor/); assert.match(all.system, /stand in for/);
  for (const step of ["people", "scope", "items", "handoff", "read", "reply", "nudge", "learn"]) assert.doesNotMatch(B.ask(step, N.brief(j, { reply: "Is Tom Woods at 1420 Maple?" }), {}).user, /\bTom\b|Woods\b|1420/, step);
  const r = B.finish("nudge", { subject: "OWNERLAST job", body: "Hi OWNERFIRST and OWNERFIRST2, see you at JOBADDRESS.", reason: "x" }, N.brief(j)); assert.equal(r.body, "Hi Tom and Lisa, see you at 1420 N Maple Street, Oak Park, IL 60302."); assert.deepEqual(r.checks, []);
  const l = B.finish("learn", { rules: [{ kind: "scope", text: "Move OWNERFIRST's piano first.", why: "x", replaces: "" }] }, N.brief(j)); assert.equal(l.rules[0].text, "Move the homeowner's piano first.");
  const q = structuredClone(X.PEOPLE), w = B.finish("people", q, { ...J, owner: { first: "Maria", last: "Delgado", address: "" } }); assert.equal(w.promises.length, 4); assert.equal(w.homeowner, "Maria"); assert.match(w.promises[3].what, /Maria/);
  for (const t of [JSON.stringify(X.SCOPE), JSON.stringify(X.HANDOFF), JSON.stringify(X.SEND)]) assert.doesNotMatch(t, B.STIFF);
});

test("a sub on a trade the estimate already prices changes the cost, never the price", async () => {
  const { budget } = await import("../site/portal/desk/logic.js");
  const rows = { Drywall: { labor: 6000, material: 2000 }, Paint: { labor: 3000, material: 1000 }, Flooring: { labor: 4000, material: 4000 } }, of = (f) => budget({ scope: { lines: [], missing: [] }, marks: {}, budget: { rows: { ...rows, Flooring: { ...rows.Flooring, ...f } } } }, {});
  const own = of({}), sub = of({ sub: true, bid: 6500 }), F = (b) => b.rows.find((r) => r.trade === "Flooring");
  assert.equal(own.price, 24000); assert.equal(sub.price, 24000); assert.equal(Math.round(sub.cost), 13400);
  assert.equal(Math.round(F(sub).most), 5472); // $8,000 sells for $9,600, and 57% of that keeps 43%
  assert.equal(F(of({ sub: true })).set, false); assert.equal(of({ sub: true }).price, 14400); // no bid yet, so it isn't profit
  assert.equal(budget({ scope: { lines: [], missing: [] }, marks: {}, budget: { rows: { Tile: { sub: true, bid: 1000 } } } }, {}).price, 1200); // nothing to go by: the bid plus the markup
});
