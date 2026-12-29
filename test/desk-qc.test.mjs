// The check before an estimate goes out, and the two-hour clock.   node --test test/desk-qc.test.mjs
import { test } from "node:test"; import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost" });
const { qcFor, CHECKS } = await import("../netlify/functions/lib/desk/qc.mjs"), R = await import("../netlify/functions/lib/desk/rhythm.mjs"), L = await import("../site/portal/desk/logic.js"), B = await import("../netlify/functions/lib/desk/brain.mjs"), { applyPatch, blankJob, land } = await import("../netlify/functions/lib/desk/patch.mjs");
const job = (items, transcript = "") => { const j = { ...blankJob("job123456"), transcript }; land(j, "items", { items: items.map(([room, action, item], i) => ({ id: "i" + (i + 1), room, action, item, qty: "", unit: "SF", section: "Misc" })) }); return j; };
const flood = { id: "mflood", name: "Flood cut", cues: ["flood cut"] }, asked = (j, m, js) => qcFor(j, m, js).asks.map((x) => x.id), of = (j, id, m) => qcFor(j, m).asks.find((x) => x.id === id);

test("it asks what a flood cut leaves out, in the rooms that need it, and nothing about other trades", () => {
  const j = job([["Kitchen", "Take out and replace", "Drywall, two feet up"], ["Den", "Take out and replace", "Drywall, two feet up"], ["Den", "Detach and reset", "Baseboard"]]), a = asked(j, [flood]);
  for (const id of ["base", "paint", "debris", "insulation"]) assert.ok(a.includes(id), id); for (const id of ["counter", "roofparts", "toilet", "pad", "permit", "clearance", "odor", "supervision", "testing"]) assert.ok(!a.includes(id), id);
  assert.deepEqual(of(j, "base").rooms, ["Kitchen"], "the den has its baseboard"); assert.deepEqual(of(j, "paint").rooms, ["Kitchen", "Den"]); assert.ok(a.length <= 12);
  assert.deepEqual(asked(job([])), []); assert.deepEqual(asked(blankJob("x")), []);
});
test("a macro that puts it in is believed, and one tap teaches it", () => {
  const j = job([["Kitchen", "Take out and replace", "Drywall, two feet up"]], "We'll flood cut this wall."), r = { ...R.blankRhythm(), macros: [{ ...flood }] }; assert.equal(of(j, "primer", r.macros).macros[0].name, "Flood cut");
  for (const c of CHECKS.filter((x) => x.have)) assert.ok(c.have(c.name.toLowerCase()) && c.have(`${c.add[0]} ${c.add[1]}`.toLowerCase()), c.id + " knows its own name, so an answer sticks");
  R.patchRhythm(r, { cover: { id: "mflood", text: "Priming the new drywall" } }); assert.equal(of(j, "primer", r.macros), undefined); assert.ok(of(j, "paint", r.macros)); assert.equal(of({ ...j, macroMarks: { mflood: "no" } }, "primer", r.macros).macros.length, 0, "not run on this job, so it covers nothing");
  R.patchRhythm(r, { cover: { id: "mflood", text: "Priming the new drywall", off: true } }); assert.ok(of(j, "primer", r.macros));
});
test("what a macro puts in is typed after a bar and survives an edit", () => {
  const r = R.blankRhythm(); R.patchRhythm(r, { macros: "Flood cut: flood cut, cut it two feet up | drywall, insulation" }); const [m] = r.macros; assert.deepEqual([m.cues, m.covers], [["flood cut", "cut it two feet up"], ["drywall", "insulation"]]);
  assert.equal(L.macroLine(m), "Flood cut: flood cut, cut it two feet up | drywall, insulation"); R.patchRhythm(r, { macros: "Flood cut: flood cut" }); assert.equal(m.covers.length, 2, "pasted again without them, they're kept"); R.patchRhythm(r, { macro: { id: m.id, text: L.macroLine(m) + ", texture" } }); assert.deepEqual(m.covers, ["drywall", "insulation", "texture"]);
  assert.deepEqual(R.rhythmFor(r).macros[0].already_puts_in, m.covers);
});
test("an answer sticks, goes on the list, and can be taken back", () => {
  const j = job([["Kitchen", "Take out and replace", "Drywall, two feet up"], ["Den", "Take out and replace", "Drywall, two feet up"]]), p = of(j, "paint"); applyPatch(j, { qc: { id: "paint", v: "add", items: p.add } });
  assert.deepEqual(j.itemsAdded.map((x) => [x.room, x.action, x.qc]), [["Kitchen", "Paint", "paint"], ["Den", "Paint", "paint"]]); assert.equal(of(j, "paint"), undefined); assert.equal(qcFor(j).done, 1);
  applyPatch(j, { numbers: { usedQC: true, qcAdded: "$1,250" } }); assert.equal(j.numbers.qcAdded, 1250); applyPatch(j, { qc: { id: "paint", v: "" } }); assert.equal(j.itemsAdded.length, 0); assert.equal(j.numbers.usedQC, undefined); assert.ok(of(j, "paint"));
  applyPatch(j, { qc: { id: "__proto__", v: "no" } }); assert.deepEqual(Object.keys(j.qc), []); applyPatch(j, { qc: { id: "base", v: "no" } }); applyPatch(j, { transcript: "A new walk of the house." }); assert.equal(j.qc, undefined);
});
test("anything already ruled out isn't asked again, and what they always skip goes last", () => {
  const j = job([["Kitchen", "Take out and replace", "Drywall, two feet up"]]); j.scope = { lines: [], missing: [{ id: "m1", room: "Kitchen", work: "Insulation in the outside wall" }], unknown: [] }; j.marks = { m1: "no" }; assert.equal(of(j, "insulation"), undefined);
  const others = [1, 2, 3, 4].map((n) => ({ id: "o" + n, qc: { base: "no" } })); assert.equal(asked(j, [])[0], "base"); assert.equal(asked(j, [], others).at(-1), "base");
});
test("the clock starts at the door, stops when it's sent, and never counts a night", () => {
  const t = Date.parse("2026-12-29T16:00:00Z"), j = { hereAt: new Date(t).toISOString(), did: { scope: new Date(t + 50 * 6e4).toISOString() } }, at = (m) => t + m * 6e4;
  assert.deepEqual(L.clockOf(j, at(75)), { min: 75, left: 45 }); assert.equal(L.clockOf(j, at(135)).left, -15); assert.equal(L.clockOf(j, at(20 * 60)), null); assert.equal(L.clockOf({ ...j, sentAt: "x" }, at(5)), null); assert.equal(L.clockOf({}, t), null);
  assert.deepEqual(L.clocked(j, at(110)), { siteMin: 50, writeMin: 60 }); assert.deepEqual(L.clocked(j, at(110), 35), { siteMin: 35, writeMin: 75 }); assert.equal(L.spell(108), "1 hr 48 min"); assert.equal(L.spell(120), "2 hr"); assert.equal(L.spell(0), "0 min");
  const k = blankJob("job123456"); applyPatch(k, { here: true }); const first = k.hereAt; applyPatch(k, { here: true }); assert.equal(k.hereAt, first); assert.equal(L.isBlank(k), false); applyPatch(k, { here: false }); assert.equal(L.isBlank(k), true);
});
test("on the site, each company only gets its own questions, and the list behind them stays on the server", async () => {
  const { createClient, saveClient } = await import("../netlify/functions/lib/clients.mjs"), { signToken, COOKIE } = await import("../netlify/functions/lib/portal-auth.mjs"), { default: api } = await import("../netlify/functions/desk-api.mjs"), J = await import("../netlify/functions/lib/desk/jobs.mjs");
  const make = async (email) => { const { client } = await createClient({ email, company: email }); client.desk = { on: true, until: null }; await saveClient(client); return client; }, a = await make("qc-a@shop.test"), b = await make("qc-b@shop.test");
  const j = await J.createJob(a.id, a, a.email); await J.editJob(a.id, j.id, (x) => void Object.assign(x, { items: job([["Den", "Take out and replace", "Drywall, two feet up"]]).items }));
  const get = async (email) => { const r = await api(new Request("http://localhost/api/desk/qc?id=" + j.id, { headers: { "x-edify": "1", ...(email ? { cookie: `${COOKIE}=${signToken({ email, role: "client", purpose: "session", ttlSeconds: 99 })}` } : {}) } })); return { status: r.status, ...(await r.json()) }; };
  const mine = await get(a.email); assert.equal(mine.status, 200); assert.ok(mine.asks.some((x) => x.id === "base")); assert.ok(mine.asks.every((x) => !("w" in x) && !("when" in x))); assert.equal((await get(b.email)).status, 404); assert.equal((await get("")).status, 401);
});
