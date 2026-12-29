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
  const B = M.bottom(job({ cost: "24000", price: "28,800" }), CO);
  assert.equal(B.state, "loss"); assert.match(M.verdict(B, {}).text, /lose \$1,997.*\$31,414/);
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

test("a half-filled budget is never called a cost", () => {
  const items = { items: [{ id: "i1", item: "drywall", section: "Walls", action: "Install", qty: 1, unit: "SF" }, { id: "i2", item: "vinyl plank", section: "Floor", action: "Install", qty: 1, unit: "SF" }] };
  const j = { ...blankJob("job123456"), items, price: 10000 }; applyPatch(j, { budget: { rows: { Drywall: { labor: 4000, material: 1000 } } } });
  assert.equal(M.bottom(j, CO).state, "cost"); assert.equal(M.planOf(j, CO).open, 1);
  applyPatch(j, { budget: { rows: { Flooring: { labor: 0, material: 0 } } } }); assert.equal(M.planOf(j, CO).open, 0); assert.equal(M.bottom(j, CO).cost, 2800);
  assert.ok(M.bottom(j, CO).off > 0, "and it says when the budget and the price don't match");
});

test("insurance work is never told to raise its price", () => {
  const B = M.bottom(job({ cost: 24000, price: 28800, pays: "insurance" }), CO), t = JSON.stringify(M.verdict(B, {}));
  assert.match(t, /missed/); assert.doesNotMatch(t, /adjuster|charge more|raise/i);
  assert.equal(M.payerOf({ people: { lossType: "Water" } }), "insurance"); assert.equal(M.payerOf({ people: { lossType: "Water" }, pays: "homeowner" }), "homeowner"); assert.equal(M.payerOf({}), "");
});

const closed = (i, labor, plan = { cost: 10000, labor: 6000, material: 4000, sub: 0, from: "budget" }) => { const j = job({ price: 20000, outcome: "signed", done: { labor, material: 4000, plan } }); j.id = "j" + i; j.name = "Job " + i; j.done.at = `2026-12-0${i}T12:00:00Z`; return j; };
test("three jobs over the same way and it asks; two, or a mix, and it stays quiet", () => {
  const over = [closed(1, 6600), closed(2, 6900), closed(3, 9000)];
  assert.deepEqual(M.runovers(over.slice(0, 2), CO), []); assert.deepEqual(M.runovers([closed(1, 6600), closed(2, 5000), closed(3, 7000)], CO), []);
  const [r, ...more] = M.runovers(over, CO); assert.equal(more.length, 0); assert.equal(r.k, "labor"); assert.equal(r.pct, 15, "the middle one, so the blowout doesn't set it");
  const yes = L.patchCo(CO, { run: { k: "labor", pct: r.pct } }); assert.deepEqual(M.runovers([closed(1, 6900), closed(2, 6900), closed(3, 6900)], yes), [], "already planned on");
  const no = L.patchCo(CO, { runPass: { k: "labor", n: 3 } }); assert.deepEqual(M.runovers(over, no), []); assert.equal(M.runovers([...over, closed(4, 7000), closed(5, 7000), closed(6, 7000)], no).length, 1);
  const j = { ...blankJob("job123456"), price: 20000 }; applyPatch(j, { budget: { rows: { Drywall: { labor: 12000, material: 5000 } } } });
  assert.equal(M.bottom(j, yes).cost, 10000 + 900); assert.equal(M.bottom(j, CO).cost, 10000);
});

test("closing a job keeps the plan it was measured against", () => {
  const j = closed(1, 6600); applyPatch(j, { done: { labor: 7000, material: 4000, plan: { cost: 1, labor: 1 } } });
  assert.equal(j.done.plan.labor, 6000); assert.equal(M.doneOf(j).cost, 11000); assert.equal(M.likeIt([j]), null); assert.equal(M.likeIt([j, closed(2, 5000)]).share, 0.5);
  applyPatch(j, { done: null }); assert.equal(M.doneOf(j), null);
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

test("two payers: each has its own price, cost and margin, and a credit keeps its overhead and profit", async () => {
  const { budget } = await import("../site/portal/desk/logic.js"), { recap } = await import("../site/portal/desk/quick.js"), { applyPatch, blankJob } = await import("../netlify/functions/lib/desk/patch.mjs"), { planNow } = await import("../site/portal/desk/jobcost.js");
  const p = recap("Insurance\nDrywall 6,000 2,000\nFlooring 1,000 1,000\nSubtotal 10,000\nChange order\nTile 2,000 2,000\nCredit flooring 2,000");
  assert.deepEqual(p.rows, { Drywall: { labor: 6000, material: 2000 }, Flooring: { labor: 1000, material: 1000 } }); assert.deepEqual(p.home, { Tile: { labor: 2000, material: 2000, credit: 0 }, Flooring: { labor: 0, material: 0, credit: 2000 } });
  const j = blankJob("twopayers1"); applyPatch(j, { budget: { rows: { ...p.rows, Flooring: { ...p.rows.Flooring, home: p.home.Flooring }, Tile: { home: p.home.Tile } } } });
  const b = budget(j, {}), n = Math.round; assert.deepEqual([b.price, b.cost, b.margin].map(n), [14800, 7400, 50]);
  assert.deepEqual([b.split.ins.price, b.split.ins.cost, b.split.own.price, b.split.own.cost].map(n), [12000, 5950, 2800, 1450]);
  const F = b.rows.find((r) => r.trade === "Flooring"); assert.ok(F.gone && F.set); assert.deepEqual([n(F.price), F.cost], [400, 0]); // the 20% on the $2,000 stays
  assert.equal(planNow(j, {}).cost, 7400);
  // An older screen that doesn't know about the change order can't wipe it out.
  applyPatch(j, { budget: { rows: { Tile: { labor: "", material: "", bid: 3000, sub: true } } } }); const s = budget(j, {}); assert.deepEqual([n(s.price), n(s.cost), n(s.split.ins.price), n(s.split.own.cost)], [14800, 7600, 12000, 1650]);
  applyPatch(j, { budget: { rows: { Flooring: { ...p.rows.Flooring, home: null }, Tile: { home: null } } } }); assert.equal(budget(j, {}).split, null);
});

test("two payers: one sub on both, too big a credit, and totals that always add up", async () => {
  const { budget } = await import("../site/portal/desk/logic.js"), of = (rows) => budget({ scope: { lines: [], missing: [] }, marks: {}, budget: { rows } }, {}), n = Math.round;
  const one = of({ Tile: { labor: 3000, material: 1000, bid: 5000, sub: true, home: { labor: 3000, material: 1000 } } }); assert.deepEqual([one.split.ins.cost, one.split.own.cost, n(one.split.own.price)], [2500, 2500, 4800]);
  const big = of({ Flooring: { labor: 500, material: 500, home: { credit: 3000 } } }); assert.equal(big.rows[0].over, true); assert.equal(big.cost, 0); assert.equal(big.price, -1800);
  for (const r of [{ labor: 900, material: 2100, home: { labor: 700, material: 0, credit: 1300 } }, { labor: 900, material: 2100, sub: true, bid: 2400, home: { labor: 700, material: 50, credit: 1300 } }, { sub: true, bid: 900, home: { labor: 1000 } }, { sub: true, home: { labor: 1000, credit: 10 } }, { labor: 5000, sub: true, bid: 300, home: { credit: 4900 } }]) { const b = of({ Paint: r }); for (const k of ["price", "cost"]) assert.ok(Math.abs(b.split.ins[k] + b.split.own[k] - b[k]) < 0.01, JSON.stringify(r)); assert.ok(b.cost >= 0); }
});

test("a plain paste reads the way it always did, and a stray minus is said out loud", async () => {
  const { recap } = await import("../site/portal/desk/quick.js");
  assert.equal(recap("Drywall 3,224\nPaint 1,860").home, null); assert.deepEqual(recap("Drywall - 3,224").rows, { Drywall: { labor: 1612, material: 1612 } });
  assert.deepEqual(recap("Drywall -200").lost, ["drywall -"]); const c = recap("Tile 4,000\nFlooring -$2,150\nPlumbing (300)", undefined, true); assert.deepEqual([c.home.Flooring.credit, c.home.Plumbing.credit, c.home.Tile.labor], [2150, 300, 2000]);
});

test("under the lowest margin it says so, and aims back at the target", async () => {
  const M = await import("../site/portal/desk/money.js"), { patchCo } = await import("../site/portal/desk/logic.js"), of = (cost, pays, co = {}) => M.verdict(M.bottom({ price: 10000, cost, pays }, co), {});
  assert.match(of(7500, "homeowner").head, /25% margin, under your 30% floor/); assert.match(of(7500, "homeowner").text, /Take \$1,800 out of the cost to get to 43%, or price it at \$13,158/);
  assert.doesNotMatch(of(7500, "insurance").text, /price it/); assert.doesNotMatch(of(7000, "homeowner").head, /floor/); assert.doesNotMatch(of(7500, "homeowner", patchCo({}, { least: 20 })).head, /floor/);
});

test("getting paid: the change order comes from the homeowner, not off the insurance check", async () => {
  const M = await import("../site/portal/desk/money.js"), o = M.owed({ price: 14800, pays: "insurance", change: 2800, deductible: 1000, held: 2000, pay: [] }); assert.deepEqual([o.change, o.deductible, o.held, o.first], [2800, 1000, 2000, 9000]);
  const q = M.owed({ price: 14800, pays: "insurance", change: 2800, pay: [{ amount: 2800, what: "change" }] }); assert.deepEqual([q.change, q.first], [0, 12000]);
});
