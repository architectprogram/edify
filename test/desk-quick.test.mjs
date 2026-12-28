import test from "node:test"; import assert from "node:assert/strict";
import { tell, room, fillRoom, recap, whoFrom, whoLine, walkMinutes, saidDeductible, notJob, splitOf, logged } from "../site/portal/desk/quick.js";
import { applyPatch, blankJob } from "../netlify/functions/lib/desk/patch.mjs";
const here = { id: "a1", name: "Porter, Pat", owner: { last: "Porter", first: "Pat" } }, N = { id: "b2", name: "Nguyen, Pat", owner: { last: "Nguyen" } }, today = new Date(2026, 11, 28);
const c = (s, o = {}) => { const r = tell(s, { here, today, ...o }); return [r.type, r.cost?.kind, r.cost?.amount || r.cost?.hours, r.cost?.trade, r.cost?.who]; };
test("a cost, said the way people say it", () => {
  assert.deepEqual(c("Lowe's 412.18 drywall"), ["cost", "material", 412.18, "Drywall", "Lowe's"]);
  assert.deepEqual(c("$412 at Lowe\u2019s for paint"), ["cost", "material", 412, "Paint", "Lowe's"]);
  assert.deepEqual(c("52 hours drywall Mike and Luis"), ["cost", "labor", 52, "Drywall", "Mike and Luis"]);
  assert.deepEqual(c("drywall 52 hrs, Mike"), ["cost", "labor", 52, "Drywall", "Mike"]);
  assert.deepEqual(c("2 guys 8 hours paint"), ["cost", "labor", 16, "Paint", ""]);
  assert.deepEqual(c("Ortega Tile 1,850 not paid"), ["cost", "sub", 1850, "Tile", "Ortega Tile"]); assert.equal(tell("Ortega Tile 1,850 not paid", { here }).cost.open, true);
  assert.deepEqual(c("84 Lumber 312 trim"), ["cost", "material", 312, "Trim & carpentry", "84 Lumber"]);
  assert.deepEqual(c("spent 1.8k on flooring"), ["cost", "material", 1800, "Flooring", ""]);
  assert.deepEqual(c("Lowe's return 45 drywall"), ["cost", "material", -45, "Drywall", "Lowe's"]);
  assert.deepEqual(c("dumpster 480"), ["cost", "other", 480, "General", ""]);
  assert.deepEqual(c("Sherwin-Williams 140"), ["cost", "material", 140, "Paint", "Sherwin-Williams"]);
  assert.deepEqual(c("Bob 300", { stores: { bob: { kind: "sub", trade: "Tile" } } }), ["cost", "sub", 300, "Tile", "Bob"]);
  assert.deepEqual(c("2x4s from Menards 212"), ["cost", "material", 212, "", "2x4s from Menards"]);
  assert.equal(tell("Lowe's 412 drywall yesterday", { here, today }).cost.at, "2026-12-27");
});
test("how far along, and which job", () => {
  assert.deepEqual([tell("drywall's done", { here }).type, tell("drywall is done", { here }).trade, tell("drywall is half done", { here }).pct, tell("paint 75% done", { here }).pct], ["along", "Drywall", 50, 75]);
  assert.equal(tell("job is finished", { here }).type, "finished"); assert.equal(tell("hello there", { here }).type, ""); assert.equal(tell("", { here }), null);
  const r = tell("Nguyen Lowe's 412 drywall", { jobs: [here, N] }); assert.equal(r.job.id, "b2"); assert.equal(r.cost.who, "Lowe's"); assert.equal(r.cost.trade, "Drywall");
  const u = tell("Lowe's 412 drywall", { jobs: [here, N] }); assert.equal(u.job, null, "it asks, it never picks one"); assert.equal(u.maybe.length, 2); assert.equal(tell("Lowe's 412", { jobs: [N] }).job.id, "b2");
});
test("one room size fills the whole room, and leaves alone what it can't answer", () => {
  assert.deepEqual(room("14 x 12, 9 foot ceilings"), { l: 14, w: 12, h: 9 }); assert.deepEqual(room("14x12"), { l: 14, w: 12, h: 8 }); assert.deepEqual(room(`12' 6" by 10`), { l: 12.5, w: 10, h: 8 }); assert.equal(room("14"), null); assert.equal(room("1 2 3 4"), null);
  const x = (id, item, o = {}) => ({ id, item, action: "Replace", qty: "", unit: "", ...o }), f = fillRoom([x("i1", "Drywall, hung and taped, bottom two feet"), x("i2", "Kitchen walls, corner to corner"), x("i3", "3/4 inch solid oak flooring"), x("i4", "5 1/4 inch two piece baseboard, painted"), x("i5", "Toe kick at the sink base"), x("i6", "Hand trowel wall texture, matched to the old"), x("i7", "Baseboard", { quote: "just the north wall" }), x("i8", "Kitchen ceiling"), x("i9", "Oak flooring", { qty: 90 }), x("i10", "Carpet", { unit: "SY" })], room("14 x 12 x 8"));
  assert.deepEqual(f, { i1: { qty: 104, how: "52 x 2", unit: "SF" }, i2: { qty: 416, how: "52 x 8", unit: "SF" }, i3: { qty: 168, how: "14 x 12", unit: "SF" }, i4: { qty: 52, how: "2 x 26", unit: "LF" }, i8: { qty: 168, how: "14 x 12", unit: "SF" } });
  const j = { ...blankJob("a1"), items: { items: [x("i1", "Oak flooring"), x("i2", "Baseboard")] }, itemEdits: { i2: { item: "Tall baseboard", action: "Install" } } }; applyPatch(j, { sizes: { i1: f.i3, i2: f.i4, i99: f.i3 } });
  assert.deepEqual(j.itemEdits, { i1: { item: "Oak flooring", action: "Replace", qty: 168, unit: "SF", how: "14 x 12" }, i2: { item: "Tall baseboard", action: "Install", qty: 52, unit: "LF", how: "2 x 26" } });
});
test("a pasted list of totals becomes the budget", () => {
  const r = recap("Recap by Category\nItems Total %\nDRYWALL 3,224.51 12.31%\nPAINTING 1,000.00 4%\nFLOOR COVERING - WOOD 2,000.00\nFLOOR COVERING - VINYL 500.00\nMYSTERY 40\nSubtotal 6,764.51\nOverhead 900\nProfit 900\nTotal 9,000", (t) => (t === "Paint" ? 0.8 : null));
  assert.deepEqual(r.rows, { Drywall: { labor: 1612, material: 1612 }, Paint: { labor: 800, material: 200 }, Flooring: { labor: 1250, material: 1250 } }); assert.deepEqual(r.lost, ["mystery"]); assert.deepEqual(r.split, ["Drywall", "Paint", "Flooring"]);
  assert.deepEqual(recap("Trade Material Labor\nDrywall 100 300 400").rows, { Drywall: { labor: 300, material: 100 } }); assert.deepEqual(recap("Drywall $300 $100").rows, { Drywall: { labor: 300, material: 100 } });
  assert.equal(splitOf([{ budget: { rows: { Paint: { labor: 300, material: 100 } } } }])("Paint"), 0.75); assert.equal(splitOf([])("Paint"), null);
});
test("one line for who and where", () => {
  assert.deepEqual(whoFrom("Pat Nguyen, 208 Practice Rd, Saint Paul"), { last: "Nguyen", first: "Pat", address: "208 Practice Rd, Saint Paul" }); assert.deepEqual(whoFrom("Nguyen, Pat, 208 Practice Rd"), { last: "Nguyen", first: "Pat", address: "208 Practice Rd" });
  assert.deepEqual(whoFrom("Pat and Kim Van Buren 12 Test St"), { last: "Van Buren", first: "Pat and Kim", address: "12 Test St" }); assert.deepEqual(whoFrom("Porter"), { last: "Porter", first: "", address: "" }); assert.equal(whoLine(whoFrom("Pat Nguyen 208 Practice Rd")), "Nguyen, Pat, 208 Practice Rd");
});
test("things already said on the walk", () => {
  assert.equal(walkMinutes("00:00 hi\n00:03:10 a\n00:10:00 b\n00:20:00 c\n00:41:20 bye"), 41); assert.equal(walkMinutes("see you at 10:30"), "");
  assert.equal(saidDeductible("our deductible is $2,500 I think"), 2500); assert.equal(saidDeductible("a 1,000 dollar deductible"), 1000); assert.equal(saidDeductible("the deductible is high"), "");
  assert.ok(notJob("Shell Oil") && notJob("Chipotle") && !notJob("Home Depot"));
});

test("a charge somebody already logged is never counted twice", () => {
  const jobs = [{ costs: [{ who: "Sherwin-Williams", amount: 340, at: "2026-12-26", kind: "material" }, { who: "Lowe's", amount: 55, at: "2026-12-01", kind: "material" }, { who: "Menards", amount: 20, at: "2026-12-26", kind: "material", src: "bank1" }] }];
  const rows = [["a", "Sherwin-Williams", 340, "2026-12-23"], ["b", "Sherwin-Williams", 340, "2026-12-23"], ["c", "Lowes", 55, "2026-12-26"], ["d", "Menards", 20, "2026-12-26"]].map(([id, who, amount, at]) => ({ id, who, amount, at }));
  assert.deepEqual(logged(rows, jobs), ["a"], "one cost answers for one charge, close in time, and never one that came from the file");
});
