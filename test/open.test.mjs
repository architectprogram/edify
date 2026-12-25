import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test" });
const { signToken } = await import("../netlify/functions/lib/portal-auth.mjs");
const { createClient } = await import("../netlify/functions/lib/clients.mjs");
const { default: api } = await import("../netlify/functions/open-api.mjs");
const { CATALOG, ROOMS, OPENED, WISHES, MENU_MAX, suggest, pickRates, shopMath, feeOn, results } = await import("../site/open/core.js");
const { demoApi } = await import("../site/open/local.js");

const cookie = (email, role = "client") => { const t = signToken({ email, role, purpose: "session", ttlSeconds: 600 }); return `edify_portal=${t}`; };
const call = async (path, { as, role, body } = {}) => {
  const r = await api(new Request("https://x.test/api/open/" + path, { method: body ? "POST" : "GET", headers: { ...(as ? { cookie: cookie(as, role) } : {}), ...(body ? { "x-edify": "1" } : {}) }, body: body && JSON.stringify(body) }));
  return { status: r.status, d: await r.json() };
};
const own = { prices: CATALOG.map((i) => ({ id: i.id, price: i.price, cost: i.cost })) };
const bath = { first: "Maria", from: "Sam", rooms: [{ type: "bath", opened: ["wall", "tile", "floor"] }], wishes: ["safe"] };
await createClient({ email: "a@shop.test", company: "A Shop" }); await createClient({ email: "b@shop.test", company: "B Shop" });
const make = async (as, body = bath) => { await call("prices", { as, body: own }); return (await call("create", { as, body })).d; };
const ready = async (as, j) => (await call("save", { as, body: { id: j.id, approved: true, lines: j.lines.map((l) => ({ ...l, cleared: true })) } })).d;

test("every catalog item is reachable and sold above cost", () => {
  for (const i of CATALOG) {
    assert.ok(i.price > i.cost, i.id); assert.ok(i.opened.every((o) => OPENED[o]) && i.wishes.every((w) => WISHES[w]) && (i.rooms || []).every((r) => ROOMS[r]), i.id);
    assert.ok(i.opened.some((o) => suggest({ rooms: [{ id: "r", type: i.rooms?.[0] || "bath", opened: [o] }], wishes: i.wishes }, Object.fromEntries(CATALOG.filter((x) => x !== i).map((x) => [x.id, { on: false }]))).some((l) => l.item === i.id)), i.id);
  }
});
test("a menu is short, starts with what they wished for, and skips items the shop turned off", () => {
  const job = { rooms: [{ id: "r", type: "bath", opened: ["wall", "tile", "floor", "plumbing"] }], wishes: ["safe"] }, lines = suggest(job);
  assert.equal(lines.length, MENU_MAX); assert.ok(lines[0].wish);
  assert.ok(!suggest(job, { [lines[0].item]: { on: false } }).some((l) => l.item === lines[0].item));
});
test("nobody gets a menu at example prices", async () => {
  await createClient({ email: "new@shop.test", company: "New" });
  const r = await call("create", { as: "new@shop.test", body: bath }); assert.equal(r.status, 400); assert.match(r.d.error, /your own prices/);
});
test("the claim comes first: no send until it's approved and each risky item is cleared", async () => {
  const as = "a@shop.test", j = await make(as, { ...bath, wishes: ["warm", "safe"] });
  assert.ok(j.lines.some((l) => !l.cleared));
  assert.equal((await call("send", { as, body: { id: j.id } })).status, 400);
  await call("save", { as, body: { id: j.id, approved: true } });
  assert.match((await call("send", { as, body: { id: j.id } })).d.error, /Rule out the claim/);
  assert.equal((await call("menu/" + j.tok)).status, 404);
  await ready(as, j); assert.equal((await call("send", { as, body: { id: j.id } })).d.state, "sent");
  assert.equal((await call("save", { as, body: { id: j.id, note: "x" } })).status, 400);
});
test("a clearing tick can't be skipped by leaving it out", async () => {
  const as = "a@shop.test", j = await make(as, { ...bath, wishes: ["warm"] });
  const r = await call("save", { as, body: { id: j.id, approved: true, lines: j.lines.map(({ cleared, ...l }) => l) } });
  assert.ok(r.d.blocks.length);
});
test("the whole path: pick, sign, get paid, and only then a fee", async () => {
  const as = "b@shop.test", j = await ready(as, await make(as)); await call("send", { as, body: { id: j.id } });
  const v = (await call("menu/" + j.tok)).d; assert.ok(!JSON.stringify(v).includes("cost"));
  assert.equal((await call("signed", { as, body: { id: j.id, amount: 100 } })).status, 400);
  assert.equal((await call("menu/" + j.tok, { body: { picks: ["nope"] } })).status, 400);
  assert.equal((await call("menu/" + j.tok, { body: { picks: [v.lines[0].id] } })).d.state, "picked");
  await call("signed", { as, body: { id: j.id, amount: 1000 } });
  assert.equal((await call("me", { as })).d.results.fee, 0);
  assert.equal((await call("menu/" + j.tok, { body: { none: true } })).status, 400);
  assert.equal((await call("collected", { as, body: { id: j.id, amount: 1001 } })).status, 400);
  await call("collected", { as, body: { id: j.id, amount: 1000 } });
  let r = (await call("me", { as })).d.results; assert.equal(r.fee, 100); assert.equal(r.feeThisMonth, 100);
  assert.equal((await call("cancel", { as, body: { id: j.id } })).status, 400);
  await call("collected", { as, body: { id: j.id, amount: 0 } }); await call("cancel", { as, body: { id: j.id } });
  r = (await call("me", { as })).d.results; assert.equal(r.fee, 0); assert.equal(r.feeThisMonth, 0); assert.equal(r.bought, 0);
});
test("money lands in the month it moved", () => {
  const j = { sentAt: "2026-11-01", signedAt: "2026-11-02", signed: 900, costSigned: 500, collected: 900, log: [{ at: "2026-11-05T00:00:00Z", amount: 400 }, { at: "2026-12-05T00:00:00Z", amount: 900 }] };
  assert.equal(results([j], Date.parse("2026-12-20")).thisMonth, 500); assert.equal(results([j], Date.parse("2026-11-20")).thisMonth, 400);
});
test("one shop can't see another's jobs, and only EDIFY sees the totals", async () => {
  const j = await make("a@shop.test");
  assert.equal((await call("save", { as: "b@shop.test", body: { id: j.id, note: "x" } })).status, 404);
  assert.equal((await call("me")).status, 401); assert.equal((await call("admin", { as: "a@shop.test" })).status, 403);
  assert.equal((await call("admin", { as: "boss@edify.test", role: "admin" })).status, 200);
});
test("pick rates stay private until three companies and thirty showings", () => {
  const jobs = Array.from({ length: 10 }, (_, i) => ({ rooms: [{ id: "r", type: "bath" }], lines: [{ id: "l1", item: "niche", room: "r" }], choice: { picks: i < 4 ? ["l1"] : [] } }));
  assert.equal(pickRates([["a", jobs], ["b", jobs]]).niche.enough, false);
  const r = pickRates([["a", jobs], ["b", jobs], ["c", jobs]]).niche; assert.equal(r.enough, true); assert.equal(r.pct, 40);
});
test("what homeowners picked before moves up the next menu, room by room", () => {
  const job = { rooms: [{ id: "r", type: "bath", opened: ["wall", "tile", "floor", "plumbing"] }], wishes: [] };
  assert.notEqual(suggest(job)[0].item, "niche");
  assert.equal(suggest(job, {}, { "niche.bath": { pct: 60 } })[0].item, "niche");
  assert.notEqual(suggest(job, {}, { niche: { pct: 60 }, "niche.bath": { pct: 0 } })[0].item, "niche");
});
test("shop math", () => {
  assert.deepEqual(shopMath({ jobs: 10, buyPct: 25, average: 4000, marginPct: 40 }), { sold: 30, sales: 120000, gross: 48000, fee: 12000, kept: 36000, feeMonth: 1000 });
  assert.equal(feeOn(2345), 234.5);
});
test("every call the demo's screens make works", async () => {
  const { api: d, seed } = await demoApi(), j = await seed(); assert.equal(j.lines.length, MENU_MAX);
  const v = await d("menu/" + j.tok); await d("menu/" + j.tok, { picks: [v.lines[0].id] }); await d("signed", { id: j.id, amount: 500 }); await d("collected", { id: j.id, amount: 500 });
  const n = await d("create", { ...bath, wishes: [] }); await d("save", { id: n.id, approved: true, lines: n.lines.map((l) => ({ ...l, cleared: true })) }); await d("send", { id: n.id });
  assert.ok((await d("me")).results.collected > 500);
});
