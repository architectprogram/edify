// How it learns who it's working for, job after job.
import { test } from "node:test"; import assert from "node:assert/strict";
const L = await import("../site/portal/desk/logic.js"), N = await import("../netlify/functions/lib/desk/memory.mjs"), R = await import("../netlify/functions/lib/desk/rhythm.mjs");
const at = (n) => `2026-02-${String(n).padStart(2, "0")}T10:00:00Z`, ask = (n, mark, work = "Move the contents and store them") => ({ id: "j" + n, createdAt: at(n), owner: {}, scope: { lines: [], missing: [{ id: "m1", work }], unknown: [] }, marks: mark ? { m1: mark } : {} });

test("three of the same answer in a row becomes a question, and a no is respected", () => {
  const r = R.blankRhythm(); let jobs = [1, 2].map((n) => ask(n, "in")); assert.equal(L.notices(jobs, r).length, 0);
  jobs.push(ask(3, "")); assert.equal(L.notices(jobs, r).length, 0, "an unanswered one is not a vote"); jobs.push(ask(4, "in"));
  const [n] = L.notices(jobs, r); assert.equal(n.key, "contents:yes"); assert.match(n.text, /write it in/);
  R.patchRhythm(r, { notice: { ...n, yes: false } }); assert.equal(L.notices(jobs, r).length, 0); assert.equal(r.rules.length, 0);
  jobs.push(ask(5, "in"), ask(6, "in")); assert.equal(L.notices(jobs, r).length, 0); jobs.push(ask(7, "in")); assert.equal(L.notices(jobs, r).length, 1, "three more jobs is new evidence");
  R.patchRhythm(r, { notice: { ...L.notices(jobs, r)[0], yes: true } }); assert.match(r.rules[0].text, /write it in/); assert.equal(L.notices(jobs, r).length, 0);
  assert.equal(L.notices([1, 2, 3].map((n) => ask(n, n === 2 ? "in" : "no")), R.blankRhythm()).length, 0, "mixed answers mean keep asking");
});
test("their ballpark gives way to real jobs, and the mix follows the work", () => {
  const co = L.shapeCo(L.patchCo({}, { mix: ["Water", "Nonsense"], size: "$12,000", close: "4", hours: "6" })); assert.deepEqual([co.mix, +co.size, +co.close, +co.hours], [["Water"], 12000, 4, 6]);
  const job = (n, lossType) => ({ id: "k" + n, createdAt: at(n), owner: {}, sentAt: at(n), price: 20000, outcome: "signed", numbers: { lossType } }), few = [1, 2, 3, 4].map((n) => job(n, "Water"));
  assert.deepEqual([L.known(few, co).size.v, L.known(few, co).size.jobs], [12000, 0]); const k = L.known([...few, job(5, "Fire"), job(6, "Fire")], co); assert.deepEqual([k.size.v, k.size.jobs, k.size.said], [20000, 6, 12000]);
  assert.deepEqual(k.mix, ["Water", "Fire"]); assert.ok(L.isRare(job(7, "Mold"), k)); assert.ok(!L.isRare(job(7, "Fire"), k));
  assert.deepEqual(L.pace(250000, 12000, 4), { sign: 21, send: 53 }); assert.equal(L.pace(0, 12000, 4), null); assert.equal(L.pace(50000, 25000, 0).send, 0);
  assert.ok(L.oddPrice(180000, { size: { v: 12000 } })); assert.ok(!L.oddPrice(30000, { size: { v: 12000 } }));
});
test("laid out by crew, nothing gets lost and tear-out comes before what goes back", () => {
  const rows = [["Kitchen", "Install", "Oak floor", "Floor"], ["Kitchen", "Take out", "Wet drywall", "Walls"], ["Bedroom", "Install", "Drywall", "Walls"], ["Bedroom", "Paint", "Walls", "Walls"]].map(([room, action, item, section], i) => ({ id: "i" + i, room, action, item, section, qty: "", unit: "SF" }));
  const crew = L.laid(rows, "crew"); assert.deepEqual(crew.flatMap(([, xs]) => xs.map((x) => x.id)).sort(), ["i0", "i1", "i2", "i3"]); const names = crew.map(([n]) => n); assert.ok(names.findIndex((n) => /tear/i.test(n)) >= 0 && names.findIndex((n) => /tear/i.test(n)) < names.length - 1);
  assert.match(L.rowText(crew[0][1][0], "crew"), /Kitchen|Bedroom/); assert.deepEqual(L.laid(rows, "room").map(([n]) => n), ["Kitchen", "Bedroom"]);
});
test("it looks back at sent estimates that are like this one, without a name or address", () => {
  const items = (item) => ({ items: [{ id: "i1", room: "Kitchen", section: "Floor", action: "Install", item, qty: "", unit: "SF", want: "wall heights" }] }), owner = { first: "Tom", last: "Woods", address: "1420 Maple Street, Oak Park, IL 60302" };
  const jobs = [{ id: "a", createdAt: at(1), sentAt: at(1), owner, items: items("Hickory floor for Tom Woods") }, { id: "b", createdAt: at(2), owner, items: items("Hickory floor not sent") }, { id: "c", createdAt: at(3), owner: {}, transcript: "the hickory floor in the kitchen is cupped", scope: null }];
  const m = N.shopMemory(jobs, "", "c", R.rhythmFor(R.blankRhythm()), {}); assert.equal(m.sent.length, 1); assert.match(m.sent[0], /Hickory/); assert.doesNotMatch(m.sent[0], /Woods|\bTom\b/);
  assert.equal(L.gap(jobs).what, "wall heights"); assert.equal(L.gap(jobs.slice(0, 1)), null);
});
test("a new habit can take the place of an old one, and only after a yes", () => {
  const r = R.blankRhythm(); R.patchRhythm(r, { add: { kind: "scope", text: "Prime every wall twice." } });
  R.landRhythm(r, { rules: [{ kind: "scope", text: "Prime every wall once.", why: "You changed it on two jobs.", replaces: "Prime every wall twice." }] }, { from: "Job 9" }); assert.equal(r.rules[0].text, "Prime every wall twice."); assert.equal(R.rhythmView(r).proposed[0].was, "Prime every wall twice.");
  R.patchRhythm(r, { keep: { id: r.proposed[0].id } }); assert.deepEqual(r.rules.map((x) => x.text), ["Prime every wall once."]);
});
