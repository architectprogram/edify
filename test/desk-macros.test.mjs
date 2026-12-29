// Each company's macros, the program's 30 days, and the two prices.   node --test test/desk-macros.test.mjs
import { test } from "node:test"; import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test" });
const L = await import("../site/portal/desk/logic.js"), N = await import("../netlify/functions/lib/desk/memory.mjs"), R = await import("../netlify/functions/lib/desk/rhythm.mjs"), B = await import("../netlify/functions/lib/desk/brain.mjs"), { applyPatch, blankJob } = await import("../netlify/functions/lib/desk/patch.mjs");
const { programAccess } = await import("../netlify/functions/lib/seats.mjs"), { deskOpen } = await import("../netlify/functions/desk-api.mjs"), C = await import("../netlify/functions/lib/chair.mjs");
const macros = [{ id: "mflood", name: "Flood cut", cues: ["flood cut", "cut it two feet up"] }, { id: "mpopc", name: "Popcorn ceiling", cues: ["popcorn"] }], on = (t, m = macros) => L.macrosFor({ transcript: t }, m).map((x) => x.id);

test("a macro is heard when they say it, said a little differently or not", () => {
  assert.deepEqual(on("Okay so we'll flood cut this whole wall."), ["mflood"]); assert.deepEqual(on("We're doing flood cuts in here."), ["mflood"]); assert.deepEqual(on("I'm cutting it 2 feet up all the way around."), ["mflood"]);
  assert.deepEqual(on("The flood came in and we cut the grass."), []); assert.deepEqual(on("You don't need a flood cut in here. Dry it."), []); assert.deepEqual(on("No, flood cut it."), ["mflood"]);
  assert.deepEqual(on("No flood cut in the den. In the hall we flood cut everything."), ["mflood"], "ruled out in one room, called for in another");
  assert.deepEqual(on("Cut that wall at 4' high.", [{ id: "mfour", name: "Four foot", cues: ["at four foot"] }]), ["mfour"]);
  assert.match(L.macrosFor({ transcript: "Story first. We'll scrape the popcorn off this ceiling and skim it. Then paint." }, macros)[0].quote, /^We'll scrape the popcorn off this ceiling and skim it$/);
});
test("macros are pasted one to a line, changed, and removed", () => {
  const r = R.blankRhythm(); R.patchRhythm(r, { macros: "1. Flood cut: flood cut, cut it two feet up\n- Popcorn ceiling\n\nDRY 1/2 + 120" }); assert.deepEqual(r.macros.map((m) => [m.name, m.cues.length]), [["Flood cut", 2], ["Popcorn ceiling", 1]], "a pasted estimate line is not a macro");
  R.patchRhythm(r, { macros: "flood cut: rip out the bottom" }); assert.equal(r.macros.length, 2); assert.deepEqual(r.macros[0].cues, ["rip out the bottom"]);
  const { id } = r.macros[0]; R.patchRhythm(r, { cue: { id, text: "take the bottom off" } }); assert.equal(r.macros[0].cues.length, 2); R.patchRhythm(r, { macro: { id, text: "Flood cut 2 ft: flood cut" } }); assert.equal(r.macros[0].name, "Flood cut 2 ft"); assert.equal(L.macroLine(r.macros[0]), "Flood cut 2 ft: flood cut");
  R.patchRhythm(r, { dropMacro: id }); assert.equal(r.macros.length, 1); assert.equal(R.rhythmView(r).macros.length, 1); assert.deepEqual(R.shape({ rules: [] }).macros, [], "a company from before macros still opens");
});
test("the AI is only told names and spoken words, and only its proven answers count", () => {
  const r = { ...R.blankRhythm(), macros }, j = blankJob("job123456"); applyPatch(j, { transcript: "In the den the bottom of the drywall is soaked, so that comes off knee high." });
  const shop = N.shopMemory([j], "", j.id, R.rhythmFor(r, j.id), {}), q = B.ask("scope", N.brief(j), shop); assert.match(q.user, /their_macros/); assert.ok(q.schema.required.includes("macros")); assert.ok(!("macros" in B.ask("items", N.brief(j), shop).schema.properties)); assert.doesNotMatch(B.ask("scope", N.brief(j), {}).user, /their_macros/);
  const raw = { lines: [], missing: [], unknown: [], macros: [{ id: "mflood", room: "Den", quote: "that comes off knee high" }, { id: "mpopc", room: "Den", quote: "scrape the popcorn ceiling" }] }, s = B.finish("scope", raw, N.brief(j)); assert.deepEqual(s.macros.map((m) => m.id), ["mflood"]);
  assert.equal(B.finish("scope", { lines: [], missing: [], unknown: [] }, N.brief(j)).macros, undefined);
  j.scope = s; const [m] = L.macrosFor(j, macros); assert.deepEqual([m.id, m.rooms, m.mark], ["mflood", ["Den"], ""]); applyPatch(j, { macroMark: { mflood: "in", mpopc: "add", "../x": "in" } }); assert.deepEqual(L.macrosFor(j, macros).map((x) => x.mark), ["in", ""]); assert.deepEqual(Object.keys(j.macroMarks), ["mflood", "mpopc"]);
});
test("it opens on Day 1, works through Day 30, and closes by itself", () => {
  const day = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(Date.now() + n * 864e5), go = (n) => programAccess({}, day(n));
  assert.equal(programAccess({}, "2027-01-11").desk.until, "2027-02-09"); assert.equal(deskOpen(go(3)), false); assert.equal(deskOpen(go(0)), true); assert.equal(deskOpen(go(-28)), true); assert.equal(deskOpen(go(-31)), false);
  const c = go(3); programAccess(c, day(-1)); assert.equal(deskOpen(c), true); programAccess(c, ""); assert.equal(deskOpen(c), false); assert.equal(programAccess({}, "").desk, undefined);
  for (const desk of [{ on: true, plan: "monthly", until: null }, { on: false, held: true, plan: "program" }]) assert.deepEqual(programAccess({ desk: { ...desk } }, day(0)).desk, desk); assert.equal(programAccess({ chair: { status: "active" }, desk: { on: true, plan: "monthly" } }, day(0)).desk.until, undefined);
});
test("$299 after the program, $499 without it, and a subscription keeps the price it was sold at", () => {
  assert.equal(C.planFor(null).cents, 49900); assert.equal(C.planFor({ deposit: { paid: false } }).cents, 49900); assert.equal(C.planFor({ deposit: { paid: true } }).cents, 29900);
  const c = C.applySub({ deposit: { paid: false } }, { id: "s", status: "active", items: { data: [{ price: { lookup_key: "second_chair_program" }, quantity: 1 }] } }); assert.equal(C.baseOf(c), 29900);
});
