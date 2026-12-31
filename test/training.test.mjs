import test from "node:test"; import assert from "node:assert/strict";
import { answered, FIRST, RULES, MACROS, QUESTIONS, CHECKS, TRAINING, train, settle } from "../netlify/functions/lib/desk/training.mjs";
import { ask, finish, inOrder } from "../netlify/functions/lib/desk/brain.mjs";
import { qcFor, CHECKS as LIVE } from "../netlify/functions/lib/desk/qc.mjs";
import { shipCheck } from "../netlify/functions/lib/desk/starter.mjs";
import { readFile, readdir } from "node:fs/promises";

const job = { transcript: "In the kitchen the ceiling is popcorn and water came through it. We cut out two sheets. The chandelier comes down.", notes: "" };
test("the training draft is off unless a call turns it on, and nothing in the product does", async () => {
  for (const step of ["scope", "items"]) { const q = ask(step, { ...job, inEstimate: [] }, {}); assert.ok(!q.user.includes("estimator_training")); assert.ok(!("asks" in q.schema.properties)); }
  assert.ok(ask("scope", job, train()).user.includes("estimator_training"));
  assert.ok(!ask("scope", job, { training: "yes" }).user.includes("estimator_training"));
  const dir = new URL("../netlify/functions/", import.meta.url), files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith(".mjs") && !/desk\/(?:training|brain)\.mjs$/.test(f));
  for (const f of files) assert.doesNotMatch(await readFile(new URL(f, dir), "utf8"), /training\.mjs"|training: ?true|\btrain\(/, f);
  assert.doesNotMatch(await readFile(new URL("../preview/desk/preview.js", import.meta.url), "utf8"), /training/);
});
test("nothing private, priced or licensed is in the draft, and every rule says who stands behind it", () => {
  const all = [...RULES.map((r) => r.text), ...MACROS.flatMap((m) => [m.name, ...m.cues, ...m.covers, m.qc]), ...QUESTIONS.flatMap((q) => [q.when, q.ask]), ...CHECKS.flatMap((c) => [c.name, c.why, c.watch || "ok", ...(c.add || [])])];
  for (const t of all) assert.deepEqual(shipCheck(t), [], t);
  for (const x of [...RULES, ...MACROS, ...QUESTIONS, ...CHECKS]) assert.ok(["confirmed", "suggested"].includes(x.sure), x.id);
  assert.ok(MACROS.every((m) => m.sure === "suggested")); assert.equal(MACROS.length, 25); assert.equal(QUESTIONS.length, 20);
  const ids = [...LIVE, ...CHECKS].map((c) => c.id); assert.equal(new Set(ids).size, ids.length);
  assert.ok(TRAINING.indexOf(RULES[0].text) < TRAINING.indexOf("not confirmed yet"));
});
test("the read-back only adds what the walk calls for, and sets aside what it takes out", () => {
  const lines = [{ id: "s1", room: "Kitchen", section: "Ceiling", work: "Scrape the popcorn", quote: "" }, { id: "s2", room: "Kitchen", section: "Ceiling", work: "Paint the popcorn", quote: "" }];
  const q = ask("readback", { ...job, lines, asked: [] }, train()); assert.ok(q.user.includes("scope_so_far") && q.user.includes("estimator_training"));
  const line = (work, quote) => ({ room: "Kitchen", section: "Electrical", work, from: "said", quote });
  const back = finish("readback", { rooms: [{ room: "Kitchen", quote: "In the kitchen", groups: [] }], add: [line("Chandelier off and on", "The chandelier comes down"), line("New sink", "the sink is cracked")], drop: [{ id: "s2", why: "Popcorn isn't painted." }, { id: "s9", why: "x" }], asks: [] }, { ...job, lines });
  assert.deepEqual(back.add.map((l) => l.work), ["Chandelier off and on"]); assert.deepEqual(back.drop.map((d) => d.id), ["s2"]);
  const s = settle({ lines, missing: [], unknown: [] }, back, inOrder);
  assert.deepEqual(s.lines.map((l) => l.work), ["Scrape the popcorn", "Chandelier off and on"]); assert.equal(s.dropped[0].why, "Popcorn isn't painted.");
});
test("the extra checks fit the job and stay quiet without a reason", () => {
  const scope = (work) => ({ transcript: job.transcript, scope: { lines: work.map((w, i) => ({ id: "s" + (i + 1), room: "Kitchen", section: "Ceiling", work: w })), missing: [], unknown: [] } });
  const has = (w, x) => { const r = qcFor(scope(w), [], [], x); return [...r.asks.map((a) => a.name), ...r.rest].join("|"); };
  assert.doesNotMatch(has(["Replace the ceiling drywall"]), /Stain-blocking|Tape joint/);
  assert.match(has(["Replace the ceiling drywall"], CHECKS), /Stain-blocking primer/); assert.match(has(["Replace the ceiling drywall"], CHECKS), /Tape joint/);
  assert.doesNotMatch(has(["Paint the walls"], CHECKS), /Dustless|Anchors|Corner trim|leveling/);
});
test("the practice score is counted by code, and a made-up match counts as missed", async () => {
  const src = (await readFile(new URL("../preview/practice/score.js", import.meta.url), "utf8")).match(/export function tally[\s\S]*?\n}\n/)[0], { tally } = await import("data:text/javascript," + encodeURIComponent(src));
  const c = { key: [1, 2, 3, 4].map((n) => ({ n, room: "Kitchen", work: "w" })) }, w = { lines: [{ id: "s1" }, { id: "s2" }], raised: [{ id: "r1" }] };
  const t = tally(c, w, { key: [{ n: "1", match: "full", by: ["s1"], raised: "" }, { n: "2", match: "full", by: ["s99"], raised: "" }, { n: "3", match: "none", by: [], raised: "r1" }], extra: [] });
  assert.deepEqual([t.total, t.full, t.part, t.none, t.raised, t.unneeded], [4, 1, 0, 3, 1, 1]);
});
test("it asks before it writes, and a room nobody wrote work for is asked about", () => {
  const story = { transcript: "The kitchen ceiling is wet. The water ran into the hall closet too.", notes: "" }, q = ask("questions", story, train());
  assert.ok(q.user.includes(FIRST) && q.user.includes("estimator_training") && !q.user.includes("undefined"));
  const f = finish("questions", { rooms: [{ room: "Kitchen", quote: "The kitchen ceiling is wet" }, { room: "Attic", quote: "the attic is wet" }], asks: Array.from({ length: 14 }, (_, i) => ({ question: `Q${i}?`, why: "", quote: "" })) }, story);
  assert.deepEqual(f.rooms.map((r) => r.room), ["Kitchen"]); assert.equal(f.asks.length, 10);
  assert.match(answered(f.asks.slice(0, 2), ["Yes"]), /Answer: Yes[\s\S]*haven't answered/);
  const lines = [{ id: "s1", room: "Kitchen", section: "Ceiling", work: "Scrape", quote: "" }], back = finish("readback", { rooms: [{ room: "Kitchen", quote: "The kitchen ceiling is wet", groups: [] }, { room: "Hall closet", quote: "ran into the hall closet too", groups: [] }], add: [], drop: [], asks: [] }, { ...story, lines, rooms: ["Kitchen", "Stairs"] });
  const s = settle({ lines, missing: [], unknown: [] }, back, inOrder); assert.deepEqual(s.asks.map((a) => a.question), ["What happens in the Hall closet? It has no work written yet.", "What happens in the Stairs? It has no work written yet."]);
});
test("the AI steps in the draft aren't ones a client can call", async () => {
  for (const f of await readdir(new URL("../netlify/functions/", import.meta.url), { recursive: true })) if (f.endsWith(".mjs") && !/desk\/(?:training|brain|ai)\.mjs$/.test(f)) assert.doesNotMatch(await readFile(new URL("../netlify/functions/" + f, import.meta.url), "utf8"), /STEPS\s*=[^;]*"(?:readback|questions)"/, f);
});
