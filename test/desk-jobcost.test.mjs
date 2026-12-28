// Job costing, extras, held-back money, the week and the bank file.   node --test test/desk-jobcost.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost" });
const M = await import("../site/portal/desk/money.js"), C = await import("../site/portal/desk/jobcost.js"), L = await import("../site/portal/desk/logic.js"), N = await import("../netlify/functions/lib/desk/memory.mjs");
const { applyPatch, blankJob, clash, stamp } = await import("../netlify/functions/lib/desk/patch.mjs"), { createClient, saveClient, indexEmail } = await import("../netlify/functions/lib/clients.mjs"), { signToken, COOKIE } = await import("../netlify/functions/lib/portal-auth.mjs"), { default: api } = await import("../netlify/functions/desk-api.mjs");
const CO = L.patchCo(null, { books: { sales: 1e6, over: 200000, want: 10, wage: 30, burden: 50 } }), round = Math.round, today = L.localDay();
// Drywall may cost 2,000 in labor and 1,600 in material. A tile sub bid 3,000.
const signed = (more = {}) => { const j = blankJob("job123456"); applyPatch(j, { budget: { rows: { Drywall: { labor: 4000, material: 2000 }, Tile: { bid: 3000, sub: true } } } }); applyPatch(j, { price: 12000, outcome: "signed", plan: C.planNow(j, CO), ...more }); return j; };
const spend = (j, kind, amount, trade, more = {}) => applyPatch(j, { spend: { kind, amount, trade, at: today, ...more } }), row = (j, t) => C.live(j, CO).rows.find((r) => r.trade === t);

test("a signed job starts on its plan, and changing the budget later can't move it", () => {
  const j = signed(), L1 = C.live(j, CO); assert.equal(L1.planned, 6600); assert.equal(L1.left, 12000 - 6600 - 2400); assert.equal(L1.togo, 6600);
  applyPatch(j, { budget: { rows: { Drywall: { labor: 9000, material: 2000 } } } }); assert.equal(C.live(j, CO).planned, 6600); assert.equal(C.drift(j, CO).cost, 9100);
  applyPatch(j, { plan: C.planNow(j, CO, true) }); assert.equal(C.live(j, CO).planned, 9100); assert.equal(C.drift(j, CO), null);
});

test("where a trade is headed: careful until it's done", () => {
  const j = signed(); spend(j, "labor", 1600, "Drywall"); assert.equal(row(j, "Drywall").headed, 3600, "under the plan, so the plan stands");
  applyPatch(j, { along: { Drywall: 50 } }); assert.equal(row(j, "Drywall").headed, 3200 + 1600, "half done on 80% of the labor");
  spend(j, "material", 1550, "Drywall"); assert.equal(row(j, "Drywall").headed, 4800, "material bought up front is never doubled");
  applyPatch(j, { along: { Drywall: 75 } }); assert.equal(round(row(j, "Drywall").headed), 3733); applyPatch(j, { along: { Drywall: 25 } }); spend(j, "labor", -1200, "Drywall"); assert.equal(row(j, "Drywall").headed, 3600, "a fast start isn't counted as a saving yet");
  applyPatch(j, { along: { Drywall: 100 } }); assert.equal(row(j, "Drywall").headed, 400 + 1550, "done, so the saving counts");
  const k = signed(); spend(k, "sub", 3400, "Drywall"); assert.equal(row(k, "Drywall").headed, 3600, "planned for the crew, then subbed out"); spend(k, "sub", 3500, "Tile"); assert.equal(C.live(k, CO).bad[0].trade, "Tile"); assert.equal(C.live(k, CO).bad[0].over, 500);
  spend(k, "other", 200, "Paint"); assert.equal(row(k, "Paint").over, 200, "a trade nobody planned is all over"); applyPatch(k, { along: { Drywall: 33, Nope: 50 } }); assert.equal(k.along, undefined);
});

test("extra work counts once somebody says yes, never before", () => {
  const j = signed({ extra: { what: "Move an outlet", price: "900", cost: "500", trade: "Drywall" } }); assert.equal(M.fullPrice(j), 12000); assert.equal(C.live(j, CO).planned, 6600); assert.equal(M.extrasOf(j).waiting, 900);
  applyPatch(j, { extraIs: { id: j.extras[0].id, state: "yes" } }); const a = C.live(j, CO); assert.equal(a.price, 12900); assert.equal(a.planned, 7100); assert.equal(round(a.left), 12900 - 7100 - 2580); assert.equal(M.owed(j).due, 12900); assert.equal(row(j, "Drywall").over, 0);
  applyPatch(j, { extra: { what: "Skip the closet", price: "-1000", cost: "-600", trade: "Drywall" } }); applyPatch(j, { extraIs: { id: j.extras[1].id, state: "yes" } }); assert.equal(M.fullPrice(j), 11900); assert.equal(C.live(j, CO).headed, 6500);
  applyPatch(j, { extraIs: { id: j.extras[1].id, state: "no" } }); assert.equal(M.fullPrice(j), 12900); applyPatch(j, { extra: { what: "", price: 5 } }); assert.equal(j.extras.length, 2); assert.deepEqual(j.extras.map((x) => x.n), [1, 2]);
});

test("closing off the list: nobody retypes it, extras don't look like a miss, and a late bill still counts", () => {
  const j = signed({ extra: { what: "Extra wall", price: 900, cost: 660, trade: "Drywall" } }); applyPatch(j, { extraIs: { id: j.extras[0].id, state: "yes" } }); spend(j, "labor", 2200, "Drywall", { hours: 48.9 }); spend(j, "material", 1760, "Drywall"); spend(j, "sub", 3300, "Tile");
  applyPatch(j, { done: { log: true, plan: C.closing(j, CO) } }); assert.equal(M.doneOf(j).cost, 7260); assert.equal(round(M.missBy(j, "labor")), 0); assert.equal(round(M.missBy(j, "sub")), 0); assert.equal(C.isLive(j), false);
  spend(j, "other", 140, "Drywall"); assert.equal(M.doneOf(j).cost, 7400); assert.equal(M.bottom(j, CO).left, 12900 - 7400 - 2580); assert.equal(C.live(j, CO).left, M.bottom(j, CO).left); assert.equal(M.finished([j], CO)[0].left, M.bottom(j, CO).left);
});

test("a job planned with one number still gets watched", () => {
  const j = blankJob("job123456"); applyPatch(j, { price: 10000, cost: 6000, outcome: "signed" }); assert.equal(C.live(j, CO).planned, 6000); spend(j, "material", 5000, "Paint"); applyPatch(j, { along: { "Whole job": 50 } });
  const l = C.live(j, CO); assert.equal(l.rows.length, 1); assert.equal(l.headed, 6000); assert.deepEqual(l.behind, { spent: 83, pct: 50 }); assert.match(C.reason(l), /83% of the plan and it's half done/);
  const bare = blankJob("job123457"); applyPatch(bare, { price: 9000, outcome: "signed" }); spend(bare, "material", 100, "Paint"); const b = C.live(bare, CO); assert.equal(b.left, null); assert.equal(b.bad.length, 0); assert.equal(b.spent.all, 100);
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

test("the week: worst first, and what moved", () => {
  const a = signed(), b = { ...signed(), id: "job222222", name: "Loser" }; spend(b, "sub", 7000, "Tile"); applyPatch(b, { extra: { what: "x", price: 50 } }); a.outcomeAt = new Date(Date.now() - 12 * 864e5).toISOString();
  let W = C.week([a, b], CO); assert.equal(W.rows[0].j.name, "Loser"); assert.match(W.todo[0].head, /Headed to lose \$1,000/); assert.equal(W.todo.filter((t) => t.id === b.id).length, 2, "the loss, and the extra nobody signed"); assert.match(W.todo.at(-1).head, /Signed 12 days ago, and no costs yet/); assert.equal(W.left, 3000 - 1000); assert.equal(W.spent, 7000);
  const co = L.patchCo(CO, { week: C.stampWeek(W, "18,400", 9000) }); assert.equal(co.weeks[0].bank, 18400); assert.equal(L.patchCo(co, { week: C.stampWeek(W, 5, 5) }).weeks.length, 1, "twice in a day is one week"); assert.equal(C.week([a, b], co).last, null, "today is never compared with today"); co.weeks[0].at = L.localDay(new Date(Date.now() - 7 * 864e5)); spend(b, "sub", 400, "Tile"); W = C.week([a, b], co); assert.equal(W.rows[0].moved, -400); assert.equal(W.rows[1].moved, 0);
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
  const said = JSON.stringify([N.brief(j), N.shopMemory([j], "", "", {}, L.patchCo(CO, { books: { pile: [{ id: "abcd1", at: today, who: "SECRETSTORE", amount: 5 }] }, week: { left: {}, bank: 55555 } }))]); for (const x of ["SECRET", "4321", "1234", "2511", "3322", "8765", "55555", "6600"]) assert.ok(!said.includes(x), x);
});

test("the team can log costs and hours; the bank, the wage and the card charges stay with the owner", async () => {
  const { client } = await createClient({ email: "owner@cost.test", name: "Olive", company: "Olive Co" }); client.desk = { on: true, plan: "monthly", until: null }; client.team = ["pm@cost.test"]; await saveClient(client); await indexEmail("pm@cost.test", client.id);
  const call = (email, path, body) => api(new Request("http://localhost/api/desk/" + path, { method: body ? "POST" : "GET", headers: { cookie: `${COOKIE}=${signToken({ email, role: "client", purpose: "session", ttlSeconds: 600 })}`, "x-edify": "1" }, body: body && JSON.stringify(body) })).then((r) => r.json());
  await call("owner@cost.test", "company", { patch: { books: { sales: 1e6, over: 2e5, wage: 31, burden: 50, pile: [{ id: "abcd1", at: today, who: "Lowe's", amount: 5 }] }, week: { left: {}, bank: 18400, bills: 7 } } });
  const pm = await call("pm@cost.test", "home"); assert.equal(M.hourOf(pm.co), 46.5); assert.equal(pm.co.books.pile, undefined); assert.deepEqual(pm.co.weeks, []); assert.doesNotMatch(JSON.stringify(pm.co), /18400|"wage"|burden|Lowe/);
  await call("pm@cost.test", "company", { patch: { week: { left: {}, bank: 1 }, books: { sorted: ["abcd1"] } } }); const own = await call("owner@cost.test", "home"); assert.equal(own.co.weeks[0].bank, 18400); assert.equal(own.co.books.pile.length, 1);
  const { job } = await call("pm@cost.test", "new", {}); await Promise.all(["owner@cost.test", "pm@cost.test"].flatMap((e) => [1, 2, 3].map((n) => call(e, "save", { id: job.id, from: 0, patch: { spend: { kind: "material", amount: n, trade: "Paint" } } })))); const after = (await call("owner@cost.test", "job?id=" + job.id)).job; assert.equal(after.costs.length, 6, "six at once all land"); assert.equal(new Set(after.costs.map((c) => c.id)).size, 6);
});
