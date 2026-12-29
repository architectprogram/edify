// The final scope PDF and the list to bill later. Every line here is made up.   node --test test/desk-scope.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
const S = await import("../site/portal/desk/scopepdf.js"), Q = await import("../site/portal/desk/quick.js"), M = await import("../site/portal/desk/money.js"), L = await import("../site/portal/desk/logic.js");
const N = await import("../netlify/functions/lib/desk/memory.mjs"), { applyPatch, blankJob } = await import("../netlify/functions/lib/desk/patch.mjs");
const at = (y, ...cells) => cells.map(([s, x]) => ({ s, x, y, w: s.length * 4 })), right = (s, r) => [s, r - s.length * 4];
const head = (y) => at(y, ["DESCRIPTION", 20], right("QTY", 280), right("UNIT PRICE", 340), right("TAX", 400), right("O&P", 460), right("RCV", 540));
const line = (y, what, qty, tax, op, rcv) => at(y, [what, 20], [qty, 250], right("1.00", 340), right(tax, 400), right(op, 460), right(rcv, 540));
const total = (y, room, tax, op, rcv) => at(y, [`Totals: ${room}`, 20], right(tax, 400), right(op, 460), right(rcv, 540));
const page = (said = "2,170.00") => [[...head(700), ...line(680, "1. Hang and tape practice drywall", "100.00 SF", "10.00", "100.00", "610.00"), ...at(670, ["patch behind the made-up shelf", 20]), ...line(650, "2. Paint the practice walls", "200.00 SF", "0.00", "60.00", "360.00"), ...total(630, "Den", "10.00", "160.00", "970.00"),
  ...head(600), ...line(580, "3. Lay practice tile", "50.00 SF", "0.00", "200.00", "1,200.00"), ...total(560, "Bath", "0.00", "200.00", "1,200.00"), ...at(530, ["Line Item Totals: SECRETOWNER", 20], right("10.00", 400), right("360.00", 460), right(said, 540))]];
const kept = (f, more = {}) => { const j = blankJob("job123456"); applyPatch(j, { final: f, price: f.price, tax: f.tax, ...more }); return j; };

test("reads rooms, lines and notes, and checks itself against the PDF's own total", () => {
  const f = S.readScope(page()); assert.equal(f.type, "scope"); assert.deepEqual(f.lines.map((l) => [l.n, l.room, l.qty, l.unit, l.total, l.trade]), [[1, "Den", 100, "SF", 610, "Drywall"], [2, "Den", 200, "SF", 360, "Paint"], [3, "Bath", 50, "SF", 1200, "Tile"]]);
  assert.match(f.lines[0].note + f.lines[0].what, /made-up shelf/); assert.equal(f.got, 2170); assert.equal(f.said, 2170); assert.ok(f.ok); assert.equal(Math.round(f.rate), 20); assert.equal(f.tax, 10); assert.ok(!JSON.stringify(f).includes("SECRETOWNER"));
  assert.equal(S.readScope(page("2,500.00")).ok, false, "a total that's off gets said"); assert.equal(S.readScope([[]]), null); assert.equal(S.readScope([at(700, ["Dear Pat, thanks for lunch", 20])]), null);
});

test("line numbers mark the change order, and the budget follows", () => {
  const f = S.readScope(page()); assert.deepEqual([...S.picks("3 on", f.lines)], [3]); assert.deepEqual([...S.picks("1, 2-3", f.lines)], [1, 2, 3]); assert.equal(S.picks("the tile", f.lines), null);
  const b = S.budgetFrom({ ...f, lines: f.lines.map((l) => ({ ...l, own: l.n === 3 })) }); assert.ok(b.rows.Tile.home); assert.ok(!b.rows.Drywall.home);
  const j = kept(f, { budget: { rows: S.budgetFrom(f).rows, op: f.rate } }), B = L.byTrade(j, null); assert.ok(Math.abs(B.price - (f.got - f.tax)) < 3, String(B.price));
});

test("the approved scope stays on the job, gets cleaned, comes off, and never goes to the AI", () => {
  const f = S.readScope(page()); f.lines[0].what = "SECRETLINE"; f.lines[1].trade = "Nonsense"; const j = kept(f); assert.equal(j.final.lines.length, 3); assert.equal(j.final.lines[1].trade, "General"); assert.equal(j.final.got, 2170);
  j.transcript = "We walked the den."; const said = JSON.stringify([N.brief(j), N.shopMemory([j], "", "", {}, null)]); assert.doesNotMatch(said, /SECRETLINE|made-up shelf|2,?170|"final"/);
  applyPatch(j, { final: { lines: Array.from({ length: 2000 }, () => ({ what: "x".repeat(900) })) } }); assert.equal(j.final.lines.length, 1500); assert.equal(j.final.lines[0].what.length, 240);
  applyPatch(j, { final: null }); assert.equal(j.final, undefined);
});

test("the whole total is budgeted, tax and all, and typing a new price forgets the tax", () => {
  const j = kept(S.readScope(page())); assert.equal(j.tax, 10); assert.equal(M.budgetOf(j, null).budget, 1237); assert.equal(M.shareOut(j, null).reduce((a, t) => a + t.budget, 0), 0, "no rows yet"); applyPatch(j, { budget: { rows: S.budgetFrom(S.readScope(page())).rows } }); assert.equal(M.shareOut(j, null).reduce((a, t) => a + t.budget, 0), 1237);
  applyPatch(j, { price: "3000" }); assert.equal(j.tax, undefined); assert.equal(M.budgetOf(j, null).budget, 1710);
});

test("one line puts something on the bill-later list", () => {
  assert.deepEqual(Q.laterFrom("Rotted subfloor, 850 supplement"), { what: "Rotted subfloor", price: 850, from: "insurance" });
  assert.deepEqual(Q.laterFrom("Credit the old vanity 400 homeowner"), { what: "Credit the old vanity", price: -400, from: "homeowner" });
  assert.deepEqual(Q.laterFrom("Extra outlet in the hall, 240", "homeowner"), { what: "Extra outlet in the hall", price: 240, from: "homeowner" });
  assert.deepEqual(Q.laterFrom("Two 36 inch doors $1.2k"), { what: "Two 36 inch doors", price: 1200, from: "homeowner" }); assert.equal(Q.laterFrom("Extra outlet"), null);
});

test("sent isn't approved, and only approved money gets billed", () => {
  const j = kept(S.readScope(page()), { outcome: "signed" }); applyPatch(j, { extra: { what: "Practice fan", price: 500, cost: 200, from: "homeowner", src: "c12" } }); const id = j.extras[0].id;
  assert.equal(j.extras[0].src, "c12"); assert.equal(M.extrasOf(j).waiting, 500); applyPatch(j, { extraIs: { id, state: "sent" } }); assert.equal(j.extras[0].state, "sent"); assert.equal(M.extrasOf(j).waiting, 500); assert.equal(M.fullPrice(j), 2170);
  applyPatch(j, { extraIs: { id, state: "yes" } }); assert.equal(M.extrasOf(j).waiting, 0); assert.equal(M.fullPrice(j), 2670);
});

test("their phone and email can change, survive a save that leaves them out, and never go to the AI", () => {
  const j = blankJob("job123456"); applyPatch(j, { owner: { last: "Test", first: "Pat", address: "1 Practice Rd", phone: "555-010-4477", email: "secretpat@example.com" } });
  applyPatch(j, { owner: { last: "Test", first: "Pat", address: "2 Practice Rd" } }); assert.equal(j.owner.address, "2 Practice Rd"); assert.equal(j.owner.phone, "555-010-4477");
  assert.ok(!/4477|secretpat/.test(JSON.stringify([N.brief(j), N.shopMemory([j], "", "", {}, null)]))); applyPatch(j, { owner: { ...j.owner, phone: "" } }); assert.equal(j.owner.phone, undefined); assert.equal(j.owner.email, "secretpat@example.com");
});
