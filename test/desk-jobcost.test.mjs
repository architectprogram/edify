// Job costing, extras, held-back money, the week and the bank file.   node --test test/desk-jobcost.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost" });
const M = await import("../site/portal/desk/money.js"), C = await import("../site/portal/desk/jobcost.js"), L = await import("../site/portal/desk/logic.js"), N = await import("../netlify/functions/lib/desk/memory.mjs");
const { applyPatch, blankJob, clash, stamp } = await import("../netlify/functions/lib/desk/patch.mjs"), { createClient, saveClient, indexEmail } = await import("../netlify/functions/lib/clients.mjs"), { signToken, COOKIE } = await import("../netlify/functions/lib/portal-auth.mjs"), { default: api } = await import("../netlify/functions/desk-api.mjs");
const CO = L.patchCo(null, { books: { sales: 1e6, over: 200000, want: 10, wage: 30, burden: 50 } }), round = Math.round, today = L.localDay();
// A $12,000 estimate at 43% can cost $6,840.
const signed = (more = {}) => { const j = blankJob("job123456"); applyPatch(j, { price: 12000, outcome: "signed", target: 43, ...more }); return j; };
const spend = (j, kind, amount, trade, more = {}) => applyPatch(j, { spend: { kind, amount, trade, at: today, ...more } });

test("the budget is one number: the estimate total times what's left after the margin they want", () => {
  for (const [price, target, budget] of [[12000, 43, 6840], [50000.5, 43, 28500], [5000, 43, 2850], [10000, 30, 7000], [10000, 0, 10000], [999.99, 37.5, 625]]) { const j = blankJob("job123456"); applyPatch(j, { price, target }); const B = M.budgetOf(j, CO); assert.equal(B.budget, budget, `${price} at ${target}`); assert.equal(B.budget + B.keep, round(B.total)); assert.equal(C.live(j, CO).budget, budget); assert.equal(C.live(j, CO).pct, 100 - target, "the percentage on every screen is theirs"); assert.equal(C.closing(j, CO).cost, budget); }
  const j = blankJob("job123456"); applyPatch(j, { price: 10000 }); assert.equal(M.budgetOf(j, null).budget, 5700, "43 until they say otherwise"); assert.equal(M.budgetOf(j, L.patchCo(CO, { target: 40 })).budget, 6000);
  applyPatch(j, { target: "35%" }); assert.equal(M.budgetOf(j, CO).budget, 6500, "the job's own percentage wins"); applyPatch(j, { target: "lots" }); assert.equal(j.target, 35); applyPatch(j, { target: "" }); assert.equal(M.budgetOf(j, CO).goal, 43); assert.equal(M.budgetOf(blankJob("job123457"), CO).budget, 0);
});

test("how the estimate splits by labor, material or trade can't change the budget, and an old plan can't either", () => {
  const of = (rows, more = {}) => { const j = blankJob("job123456"); applyPatch(j, { price: 12000, tax: 300, budget: { rows } }); return Object.assign(j, more); };
  for (const j of [of({ Paint: { labor: 9000, material: 1000 } }), of({ Plumbing: { labor: 1000, material: 9000 } }), of({ Tile: { bid: 3000, sub: true } }), of({}, { cost: 9999, plan: { from: "budget", cost: 5555, rows: { Paint: { labor: 5555, material: 0, sub: 0 } } } })]) { assert.equal(M.budgetOf(j, CO).budget, 6840); assert.equal(C.live(j, CO).budget, 6840); }
  const j = of({ Drywall: { labor: 10000, material: 0 } }); assert.equal(M.budgetOf(j, CO).budget, 6840);
});

test("what to offer each trade comes off the one budget", () => {
  const j = blankJob("job123456"); applyPatch(j, { price: 30000, budget: { rows: { Drywall: { labor: 10000, material: 1000 }, Plumbing: { labor: 10000, material: 0 } } } }); const T = M.offersOf(j, CO);
  assert.deepEqual(T.rows.map((r) => [r.trade, r.keep, r.offer]), [["Drywall", 50, 5000], ["Plumbing", 37, 6300]]); assert.deepEqual([T.buy, T.all, T.left], [800, 12100, 17100 - 12100]); assert.equal(M.budgetOf(j, CO).budget, 17100);
  const mine = L.patchCo(CO, { keep: { Drywall: "60", Plumbing: "lots", Nope: 5 }, material: 10 }), U = M.offersOf(j, mine); assert.deepEqual([U.rows[0].offer, U.rows[1].offer, U.buy], [4000, 6300, 900]); assert.equal(mine.keep.Nope, undefined); assert.equal(M.budgetOf(j, mine).budget, 17100, "never a second number");
  applyPatch(j, { price: 20000 }); assert.ok(M.offersOf(j, CO).left < 0, "says so when the offers don't fit"); applyPatch(j, { budget: { rows: { Drywall: { labor: 10000, material: 0, home: { credit: 10000 } } } } }); assert.deepEqual(M.offersOf(j, CO).rows.map((r) => r.trade), ["Plumbing"], "work credited off isn't offered"); assert.deepEqual(M.offersOf(blankJob("job123457"), CO).rows, []);
});

test("the tracker: each trade's labor and material, budgeted, spent and left, adding up to the one budget", () => {
  const j = signed({ price: 30000, budget: { rows: { Drywall: { labor: 10000, material: 1000 }, Plumbing: { labor: 10000, material: 500 } } } }), at = (g, t) => { const r = g.rows.find((x) => x.trade === t); return [r.budget, r.spent, r.left]; };
  let K = M.bucketsOf(j, CO); assert.deepEqual([at(K.labor, "Drywall"), at(K.labor, "Plumbing"), at(K.material, "Drywall")], [[5000, 0, 5000], [6300, 0, 6300], [800, 0, 800]]); assert.equal(K.labor.budget + K.material.budget + K.spare, 17100);
  spend(j, "labor", 2000, "Drywall"); spend(j, "sub", 6500, "Plumbing"); spend(j, "material", 300, "Drywall"); spend(j, "material", -50, "Drywall"); spend(j, "material", 75, "Tile"); spend(j, "other", 120, ""); spend(j, "labor", 10, "");
  K = M.bucketsOf(j, CO); assert.deepEqual([at(K.labor, "Drywall"), at(K.labor, "Plumbing"), at(K.labor, ""), at(K.material, "Drywall"), at(K.material, "Tile")], [[5000, 2000, 3000], [6300, 6500, -200], [0, 10, -10], [800, 250, 550], [0, 75, -75]]);
  assert.equal(K.spent, C.live(j, CO).used, "every cost is in one row, once"); assert.equal(K.labor.budget + K.material.budget + K.spare, C.live(j, CO).budget); assert.equal(M.bucketsOf(blankJob("job123457"), CO).set, false);
});

test("where the job is headed: careful until it's done", () => {
  const j = signed(); let l = C.live(j, CO); assert.deepEqual([l.budget, l.left, l.headed, l.over, round(l.margin)], [6840, 6840, 6840, 0, 43]);
  spend(j, "labor", 4000, "Drywall"); l = C.live(j, CO); assert.deepEqual([l.left, l.headed], [2840, 6840], "under the budget isn't a saving yet");
  applyPatch(j, { along: { "Whole job": 25 } }); assert.deepEqual(C.live(j, CO).behind, { spent: 58, along: 25 }); assert.match(C.reason(C.live(j, CO)), /58% of the budget and it's a quarter done/);
  applyPatch(j, { along: { "Whole job": 100 } }); l = C.live(j, CO); assert.deepEqual([l.headed, l.over], [4000, 0]); spend(j, "sub", 3840, "Tile"); l = C.live(j, CO); assert.equal(l.over, 1000); assert.equal(l.left, -1000);
  applyPatch(j, { along: { Drywall: 33, Nope: 50 } }); assert.deepEqual(j.along, { "Whole job": 100 });
  const bare = blankJob("job123457"); applyPatch(bare, { outcome: "signed" }); spend(bare, "material", 100, "Paint"); l = C.live(bare, CO); assert.deepEqual([l.budget, l.left, l.over, l.margin, l.used], [0, null, 0, null, 100]);
});

test("extra work counts once somebody says yes, at the job's own percentage", () => {
  const j = signed({ extra: { what: "Move an outlet", price: "900", cost: "500", trade: "Drywall" } }); assert.equal(M.fullPrice(j), 12000); assert.equal(C.live(j, CO).budget, 6840); assert.equal(M.extrasOf(j).waiting, 900);
  applyPatch(j, { extraIs: { id: j.extras[0].id, state: "yes" } }); assert.equal(C.live(j, CO).total, 12900); assert.equal(C.live(j, CO).budget, 7353); assert.equal(M.owed(j).due, 12900);
  applyPatch(j, { extra: { what: "Skip the closet", price: "-1000", cost: "-600", trade: "Drywall" } }); applyPatch(j, { extraIs: { id: j.extras[1].id, state: "yes" } }); assert.equal(M.fullPrice(j), 11900); assert.equal(C.live(j, CO).budget, 6783);
  applyPatch(j, { extraIs: { id: j.extras[1].id, state: "no" } }); assert.equal(M.fullPrice(j), 12900); applyPatch(j, { extra: { what: "", price: 5 } }); assert.equal(j.extras.length, 2); assert.deepEqual(j.extras.map((x) => x.n), [1, 2]);
});

test("closing off the list: nobody retypes it, and a late bill still counts", () => {
  const j = signed(); spend(j, "labor", 2200, "Drywall", { hours: 48.9 }); spend(j, "sub", 4640, "Tile");
  applyPatch(j, { done: { log: true, plan: C.closing(j, CO) } }); assert.equal(M.doneOf(j).cost, 6840); assert.equal(M.missBy(j), 0); assert.equal(C.isLive(j), false); assert.equal(C.live(j, CO).left, 0);
  spend(j, "other", 160, "Drywall"); assert.equal(M.doneOf(j).cost, 7000); assert.equal(C.live(j, CO).over, 160); assert.equal(M.finished([j], CO)[0].left, 12000 - 7000 - 2400);
});

test("costs people type: junk is dropped, returns come off, the same charge never lands twice", () => {
  const j = signed(); for (const a of ["", "abc", 0, null, "1e99"]) spend(j, "material", a, "Tile"); assert.equal(j.costs, undefined);
  spend(j, "material", "$1,250.50", "Tile", { who: "x".repeat(99), src: "abc123" }); spend(j, "material", 1250.5, "Tile", { src: "abc123" }); assert.equal(j.costs.length, 1); assert.equal(j.costs[0].who.length, 60);
  spend(j, "material", "-250.50", "Nonsense", { open: true }); assert.equal(j.costs[1].trade, ""); assert.equal(M.spentOn(j.costs).all, 1000); assert.equal(M.spentOn(j.costs).open, -250.5);
  const [a, b] = j.costs.map((c) => c.id); applyPatch(j, { dropSpend: b }); spend(j, "sub", 5, "Tile"); assert.notEqual(j.costs[1].id, b, "an old number is never used again"); applyPatch(j, { spend: { id: a, kind: "sub", amount: 900, trade: "Tile" } }); assert.equal(j.costs[0].amount, 900); assert.equal(j.costs[0].src, "abc123"); spend(j, "sub", 77, "Tile", { id: "c999" }); assert.equal(j.costs.length, 2, "fixing one that was taken off doesn't bring it back");
  j.rev = 4; stamp(j, { spend: { id: a } }, "sam"); assert.equal(clash(j, { spend: { id: a } }, "dana", 4).by, "sam"); assert.equal(clash(j, { spend: { amount: 5 } }, "dana", 4), null, "two people adding at once is fine");
});

test("insurance money comes in pieces", () => {
  const j = signed({ pays: "insurance", deductible: "2,500", held: 3000 }), p = (o) => { const { first, deductible, held } = M.owed(o); return [first, deductible, held]; }; assert.deepEqual(p(j), [6500, 2500, 3000]);
  applyPatch(j, { payment: { amount: 2500, what: "deductible" } }); applyPatch(j, { payment: { amount: 6500 } }); assert.deepEqual(p(j), [0, 0, 3000]); assert.equal(C.week([j], CO).todo.some((t) => /held back/.test(t.head)), false);
  applyPatch(j, { finishedAt: today, billedAt: today }); assert.match(C.week([j], CO).todo[0].head, /\$3,000 held back/); applyPatch(j, { pays: "homeowner" }); assert.equal(M.owed(j).held, undefined);
});

test("the week: tightest first, against the same budgets", () => {
  const a = signed(), b = { ...signed(), id: "job222222", name: "Loser" }; spend(b, "sub", 9000, "Tile"); applyPatch(b, { extra: { what: "x", price: 50 } }); a.outcomeAt = new Date(Date.now() - 12 * 864e5).toISOString();
  const W = C.week([a, b], CO); assert.equal(W.rows[0].j.name, "Loser"); assert.match(W.todo[0].head, /\$2,160 over budget/); assert.match(W.todo[0].text, /under your 30% floor/); assert.equal(W.todo.filter((t) => t.id === b.id).length, 2, "over, and the extra nobody signed"); assert.match(W.todo.at(-1).head, /Signed 12 days ago, and no costs yet/); assert.equal(W.budget, 13680); assert.equal(W.left, 13680 - 9000); assert.equal(W.spent, 9000);
  const co = L.patchCo(CO, { week: C.stampWeek(W, "18,400", 9000) }); assert.equal(co.weeks[0].bank, 18400); assert.equal(L.patchCo(co, { week: C.stampWeek(W, 5, 5) }).weeks.length, 1, "twice in a day is one week"); assert.equal(C.week([a, b], co).last, null, "today is never compared with today");
});

test("a bank file, whatever shape the bank gives it", () => {
  const a = C.charges('Date,Description,Amount\r\n12/22/2026,"HOME DEPOT #4412, MN 55110",-218.40\r\n12/22/2026,"HOME DEPOT #4412, MN 55110",-218.40\r\n12/26/2026,DEPOSIT,"5,000.00"\r\n'); assert.equal(a.rows.length, 2); assert.equal(a.total, 436.8); assert.notEqual(a.rows[0].id, a.rows[1].id); assert.doesNotMatch(a.rows[0].who, /\d/);
  const b = C.charges("\ufeffPosting Date;Payee;Debit;Credit\n2026-12-01;Ortega Tile;$1,850.00;\n2026-12-02;Payment;;900\n"); assert.deepEqual(b.rows.map((x) => [x.at, x.who, x.amount]), [["2026-12-01", "Ortega Tile", 1850]]);
  const c = C.charges("Bank of Somewhere\nAccount,1234\n\nTransaction Date,Post Date,Merchant,Amount\n12/01/26,12/02/26,Lowe's,40\n12/03/26,12/04/26,Menards,60\n12/05/26,12/05/26,Thank you,(100.00)\n"); assert.equal(c.total, 100); assert.equal(c.rows.length, 2);
  assert.equal(C.payee("CHECKCARD 1222 SHERWIN-WILLIAMS 703112 XXXX1234"), "Sherwin-Williams"); assert.throws(() => C.charges("hello\nthere"), /date and an amount/); assert.equal(C.charges("Date,Amount\n02/30/2026,-5\nbad,-9").rows.length, 0);
  let co = L.patchCo(CO, { books: { pile: a.rows } }); assert.equal(co.books.pile.length, 2); co = L.patchCo(co, { books: { split: { id: a.rows[0].id, amount: 100 } } }); assert.equal(co.books.pile.find((x) => x.part).amount, 100); co = L.patchCo(co, { books: { sorted: a.rows.map((x) => x.id) } }); assert.equal(co.books.pile.length, 0);
  assert.equal(L.patchCo(co, { books: { pile: a.rows } }).books.pile.length, 0, "the same file again brings nothing back"); assert.equal(L.patchCo(co, { books: { pile: [{ id: "<b>", at: "x", amount: 1 }, null] } }).books.pile.length, 0);
});

test("the bookkeeper's file can't run anything", () => { const j = signed(); j.name = '=HYPERLINK("x")'; spend(j, "material", -45, "Tile", { who: "+cmd, \"quoted\"" }); const t = C.costSheet([j]).text; assert.match(t, /"'=HYPERLINK\(""x""\)"/); assert.match(t, /"'\+cmd, ""quoted"""/); assert.match(t, /,-45\.00,/); });

test("none of it reaches the AI", () => {
  const j = signed({ transcript: "We walked the kitchen.", extra: { what: "SECRETWALL", price: 4321, cost: 1234 }, deductible: 2511, held: 3322 }); spend(j, "sub", 8765, "Tile", { who: "SECRETSUB" }); applyPatch(j, { done: { log: true, plan: C.closing(j, CO) } });
  const said = JSON.stringify([N.brief(j), N.shopMemory([j], "", "", {}, L.patchCo(CO, { books: { pile: [{ id: "abcd1", at: today, who: "SECRETSTORE", amount: 5 }] }, week: { left: {}, bank: 55555 } }))]); for (const x of ["SECRET", "4321", "1234", "2511", "3322", "8765", "55555", "6840"]) assert.ok(!said.includes(x), x);
});

test("the team can log costs and hours; the bank, the wage and the card charges stay with the owner", async () => {
  const { client } = await createClient({ email: "owner@cost.test", name: "Olive", company: "Olive Co" }); client.desk = { on: true, plan: "monthly", until: null }; client.team = ["pm@cost.test"]; await saveClient(client); await indexEmail("pm@cost.test", client.id);
  const call = (email, path, body) => api(new Request("http://localhost/api/desk/" + path, { method: body ? "POST" : "GET", headers: { cookie: `${COOKIE}=${signToken({ email, role: "client", purpose: "session", ttlSeconds: 600 })}`, "x-edify": "1" }, body: body && JSON.stringify(body) })).then((r) => r.json());
  await call("owner@cost.test", "company", { patch: { books: { sales: 1e6, over: 2e5, wage: 31, burden: 50, pile: [{ id: "abcd1", at: today, who: "Lowe's", amount: 5 }] }, week: { left: {}, bank: 18400, bills: 7 } } });
  const pm = await call("pm@cost.test", "home"); assert.equal(M.hourOf(pm.co), 46.5); assert.equal(pm.co.books.pile, undefined); assert.deepEqual(pm.co.weeks, []); assert.doesNotMatch(JSON.stringify(pm.co), /18400|"wage"|burden|Lowe/);
  await call("pm@cost.test", "company", { patch: { week: { left: {}, bank: 1 }, books: { sorted: ["abcd1"] } } }); const own = await call("owner@cost.test", "home"); assert.equal(own.co.weeks[0].bank, 18400); assert.equal(own.co.books.pile.length, 1);
  const { job } = await call("pm@cost.test", "new", {}); await Promise.all(["owner@cost.test", "pm@cost.test"].flatMap((e) => [1, 2, 3].map((n) => call(e, "save", { id: job.id, from: 0, patch: { spend: { kind: "material", amount: n, trade: "Paint" } } })))); const after = (await call("owner@cost.test", "job?id=" + job.id)).job; assert.equal(after.costs.length, 6, "six at once all land"); assert.equal(new Set(after.costs.map((c) => c.id)).size, 6);
});
