// The bottom line: overhead, floor price, closing a job, money owed.   node --test test/desk-money.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost" });
const M = await import("../site/portal/desk/money.js");
const L = await import("../site/portal/desk/logic.js"), N = await import("../netlify/functions/lib/desk/memory.mjs");
const { applyPatch, blankJob } = await import("../netlify/functions/lib/desk/patch.mjs");
const { createClient, saveClient } = await import("../netlify/functions/lib/clients.mjs");
const { signToken, COOKIE } = await import("../netlify/functions/lib/portal-auth.mjs");
const { default: api } = await import("../netlify/functions/desk-api.mjs");
const books = (b, c = null) => L.patchCo(c, { books: b }), CO = books({ sales: "1,000,000", direct: "700k", over: "236,000", want: 10 });
const job = (p) => { const j = blankJob("job123456"); applyPatch(j, p); return j; };

test("the $24,000 job: a 20% markup loses money, and so does a 20% margin", () => {
  const n = M.yourNumber(CO), r = Math.round;
  assert.equal(n.share, 0.236);
  assert.equal(r(M.leftOf(28800, 24000, n)), -1997);
  assert.equal(r(M.floorOf(24000, n)), 31414);
  assert.equal(r(M.targetOf(24000, n)), 36145);
  assert.equal(r(M.leftOf(M.targetOf(24000, n), 24000, n)), 3614);
  assert.equal(r(M.leftOf(30000, 24000, n)), -1080);
  assert.equal(r(M.markupOf(28800, 24000)), 20); assert.equal(r(M.marginOf(30000, 24000)), 20);
  assert.ok(M.leftOf(M.upTo(M.floorOf(24000, n)), 24000, n) >= 0, "the floor it shows never loses a dollar");
});

test("overhead that eats the whole price never shows a price", () => {
  const all = M.yourNumber(books({ sales: 100, over: 100 })); assert.equal(all.floorPer, null); assert.equal(M.floorOf(5, all), null);
  const near = M.yourNumber(books({ sales: 100, over: 92, want: 10 })); assert.ok(near.floorPer > 0); assert.equal(near.targetPer, null);
  assert.equal(M.yourNumber(null), null); assert.equal(M.yourNumber(books({ sales: 5e5 })), null); assert.equal(M.yourNumber(books({ over: 5e5 })), null);
  assert.equal(M.yourNumber(books({ sales: 5e5, over: 0 })).share, 0);
});

test("a cost counted in neither place goes into the overhead, once", () => {
  let c = books({ sort: { owner: { in: "none", amt: "80,000" }, trucks: { in: "job" } } }, CO), n = M.yourNumber(c);
  assert.equal(n.over, 316000); assert.equal(n.left, -16000); assert.deepEqual(n.inJob, ["Trucks and gas"]); assert.equal(n.ask.length, 3);
  c = books({ sort: { owner: { in: "over" } } }, c); assert.equal(M.yourNumber(c).over, 236000, "moved to overhead, so it isn't added twice");
});

test("amounts people type", () => {
  for (const [t, v] of [["$1.2m", 1.2e6], ["400k", 4e5], ["1,200,000", 1.2e6], ["", ""], ["about 5", null], ["-5", null], ["0", 0]]) assert.equal(L.cash(t), v, t);
  assert.equal(books({ sales: "lots" }, CO).books.sales, 1e6, "junk never wipes a good number");
});

test("who's paying", () => {
  assert.equal(M.payerOf({ people: { lossType: "Water" } }), "insurance"); assert.equal(M.payerOf({ people: { lossType: "Water" }, pays: "homeowner" }), "homeowner"); assert.equal(M.payerOf({}), "");
});

const closed = (i, labor, plan = { cost: 10000, labor: 6000, material: 4000, sub: 0, from: "budget" }) => { const j = job({ price: 20000, outcome: "signed", done: { labor, material: 4000, plan } }); j.id = "j" + i; j.name = "Job " + i; j.done.at = `2026-12-0${i}T12:00:00Z`; return j; };
test("three jobs over budget the same way and it says so; two, or a mix, and it stays quiet", () => {
  const over = [closed(1, 6600), closed(2, 7500), closed(3, 9000)];
  assert.deepEqual(M.runovers(over.slice(0, 2), CO), []); assert.deepEqual(M.runovers([closed(1, 6600), closed(2, 5000), closed(3, 7000)], CO), []);
  const [r] = M.runovers(over, CO); assert.equal(r.pct, 15, "the middle one, so the blowout doesn't set it");
  const seen = L.patchCo(CO, { runPass: { k: "all", n: 3 } }); assert.deepEqual(M.runovers(over, seen), []); assert.equal(M.runovers([...over, closed(4, 7000), closed(5, 7000), closed(6, 7000)], seen).length, 1);
});

test("closing a job keeps the budget it was measured against", () => {
  const j = closed(1, 6600); applyPatch(j, { done: { labor: 7000, material: 4000, plan: { cost: 1, labor: 1 } } });
  assert.equal(j.done.plan.cost, 10000); assert.equal(M.doneOf(j).cost, 11000); assert.equal(M.missBy(j).toFixed(1), "10.0"); applyPatch(j, { done: null }); assert.equal(M.doneOf(j), null);
});

test("money owed: by whom, and for how many days", () => {
  const now = new Date(2026, 11, 28, 9), a = job({ price: 10000, outcome: "signed", billedAt: "2026-11-18", owes: "mortgage" }); applyPatch(a, { payment: { amount: "4,000", at: "2026-12-01" } });
  const b = closed(2, 6000), c = job({ price: 5000, outcome: "signed" }), d = job({ price: 900, outcome: "signed", billedAt: "2026-12-01", payment: { amount: 900, at: "2026-12-21" } }), O = M.moneyOut([a, b, c, d], now);
  assert.equal(O.total, 26000); assert.equal(O.oldest, 40); assert.equal(O.unbilled.length, 1); assert.equal(O.days, 20); assert.deepEqual(O.rows.map((x) => x.who), ["homeowner", "mortgage"]);
  applyPatch(a, { payment: { amount: "-50" } }); applyPatch(a, { payment: { amount: "abc" } }); assert.equal(a.pay.length, 1); applyPatch(a, { dropPay: a.pay[0].id }); assert.equal(M.owed(a, now).due, 10000);
});

test("none of it reaches the AI", () => {
  const j = job({ transcript: "We walked the kitchen and the floor is wet.", price: 28800, cost: 24000, pays: "homeowner", outcome: "signed", billedAt: "2026-12-01", payment: { amount: 7777 }, done: { labor: 6543, plan: { cost: 24000 } } });
  const said = JSON.stringify([N.brief(j), N.shopMemory([j], "", "", {}, books({ sort: { owner: { in: "none", amt: 81234 } } }, CO))]);
  for (const x of ["24000", "7777", "6543", "236000", "81234", "1000000"]) assert.ok(!said.includes(x), x);
});

test("the owner's totals stay on the owner's sign-in; the team still gets the floor", async () => {
  const { client } = await createClient({ email: "owner@money.test", name: "Olive", company: "Olive Co" }); client.desk = { on: true, plan: "monthly", until: null }; client.team = ["est@money.test"]; await saveClient(client);
  const call = (email, path, body) => api(new Request("http://localhost/api/desk/" + path, { method: body ? "POST" : "GET", headers: { cookie: `${COOKIE}=${signToken({ email, role: "client", purpose: "session", ttlSeconds: 600 })}`, "x-edify": "1" }, body: body && JSON.stringify(body) })).then((r) => r.json());
  const mine = await call("owner@money.test", "company", { patch: { books: { sales: 1e6, over: 236000, sort: { owner: { in: "none", amt: 80000 } } } } }); assert.equal(mine.co.books.sales, 1e6);
  const { indexEmail } = await import("../netlify/functions/lib/clients.mjs"); await indexEmail("est@money.test", client.id);
  const est = await call("est@money.test", "home"); assert.equal(est.co.books.share, 0.316); assert.doesNotMatch(JSON.stringify(est.co), /80000|236000|1000000/); assert.equal(M.yourNumber(est.co).floorPer.toFixed(4), (1 / 0.684).toFixed(4));
  await call("est@money.test", "company", { patch: { books: { sales: 5 }, op: 21 } }); const back = await call("owner@money.test", "home"); assert.equal(back.co.books.sales, 1e6); assert.equal(back.co.op, 21);
});

test("getting paid: the change order comes from the homeowner, not off the insurance check", async () => {
  const M = await import("../site/portal/desk/money.js"), o = M.owed({ price: 14800, pays: "insurance", change: 2800, deductible: 1000, held: 2000, pay: [] }); assert.deepEqual([o.change, o.deductible, o.held, o.first], [2800, 1000, 2000, 9000]);
  const q = M.owed({ price: 14800, pays: "insurance", change: 2800, pay: [{ amount: 2800, what: "change" }] }); assert.deepEqual([q.change, q.first], [0, 12000]);
});
