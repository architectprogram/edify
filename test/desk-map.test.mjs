// Finding a job on the map, in the browser, from the files that ship with the page.
import { test } from "node:test"; import assert from "node:assert/strict"; import { readFile } from "node:fs/promises";
const { atlas, parts, plainStreet, km } = await import("../site/portal/desk/locate.js"); const { patchCo } = await import("../site/portal/desk/logic.js");
const asked = [], get = async (p) => { asked.push(p); return JSON.parse(await readFile(new URL("../site/portal/desk/map/" + p, import.meta.url), "utf8")); }, map = atlas(get);

test("an address comes apart the way people type it", () => {
  assert.deepEqual(parts("75 Rev. Dr. Martin Luther King Jr. Boulevard, St. Paul, MN 55155"), { zip: "55155", num: 75, state: "MN", street: "REV DR MARTIN LUTHER KING JR BLVD", town: "SAINT PAUL" });
  assert.deepEqual(parts("12045 Lyndale Ave S #204, Bloomington MN"), { zip: "", num: 12045, state: "MN", street: "LYNDALE AVE S", town: "BLOOMINGTON" });
  assert.equal(parts("55104 County Road 9").zip, ""); assert.equal(plainStreet("North 5th Street"), "N 5TH ST"); assert.deepEqual(parts(""), { zip: "", num: 0, state: "", street: "", town: "" });
});
test("public buildings land where they really are", async () => {
  const home = await map.home("55104"); assert.equal(home.state, "MN");
  // places anyone can check on a map, no homes
  for (const [a, lat, lon] of [["350 S 5th St, Minneapolis, MN 55415", 44.9772, -93.2655], ["15 Kellogg Blvd W, Saint Paul, MN 55102", 44.9441, -93.0939], ["121 N LaSalle St, Chicago, IL 60602", 41.8838, -87.6319]]) {
    const p = await map.find(a, home); assert.ok(p?.exact, a); assert.ok(km(p, { lat, lon }) < 0.35, `${a} is ${km(p, { lat, lon }).toFixed(2)} km off`);
  }
});
test("what it can't find, it says it can't find", async () => {
  const home = await map.home("55104"); const p = await map.find("999 Nowhere Such Street, Saint Paul, MN 55104", home); assert.equal(p.exact, false); assert.ok(km(p, home) < 0.01);
  assert.equal((await map.find("214 Birch Lane, Riverside", home))?.exact, false); assert.equal(await map.find("214 Birch Lane, Riverside, IL", home), null);
  assert.equal(await map.find("", home), null); assert.equal(await map.home("00000"), null);
});
test("the address itself is never asked for, only a two digit file", () => { for (const p of asked) assert.match(p, /^addr\/\d\d\.json$/); });
test("the zip code is kept with the company", () => { assert.equal(patchCo({}, { zip: " 55104 " }).zip, "55104"); assert.equal(patchCo({ zip: "55104" }, { zip: "abc" }).zip, "55104"); assert.equal(patchCo({ zip: "55104" }, { zip: "" }).zip, ""); });

test("the welcome saves who they are, and shows the answers they already gave", async () => {
  const { patchCo, shapeCo } = await import("../site/portal/desk/logic.js"), { patchRhythm, rhythmView, blankRhythm } = await import("../netlify/functions/lib/desk/rhythm.mjs");
  assert.equal(shapeCo({ zip: "55110" }).welcomed, false); // someone who only typed a zip before still gets welcomed, and keeps it
  const c = shapeCo(patchCo({ zip: "55110" }, { first: "  Sam ", welcomed: true })); assert.deepEqual([c.first, c.welcomed, c.zip], ["Sam", true, "55110"]);
  const q = (r, id) => rhythmView(r).questions.find((x) => x.id === id), r = patchRhythm(blankRhythm(), { answer: { q: "reader", i: 1 } });
  assert.deepEqual([q(r, "reader").done, q(r, "reader").pick, q(r, "style").pick], [true, 1, -1]);
  // answers to questions that are gone keep their rule, and one that survived is still matched by its words
  const old = rhythmView({ ...blankRhythm(), rules: [{ id: "r1", kind: "scope", text: "Paint every wall.", from: "You answered" }, { id: "r2", kind: "send", text: "Write to homeowners like a friend: loose, warm, a little humor.", from: "You answered" }], answers: { paint: "r1", talk: "r2" } }, true);
  assert.equal(old.rules.length, 2); assert.equal(old.questions.find((x) => x.id === "talk").pick, 0);
  const theirs = rhythmView(patchRhythm(blankRhythm(), { answer: { q: "reader", i: 1 } })); assert.deepEqual([theirs.base, theirs.rules], [[], []]); // our wording never leaves the server
});
