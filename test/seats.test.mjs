// One company, several people, several devices: seats, sign-ins, taking access away, and working at the same time.   node --test test/seats.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost", STRIPE_SECRET_KEY: "sk_test_x", BREVO_API_KEY: "x", SENDER_EMAIL: "hello@edify.test", ANTHROPIC_API_KEY: "x", DESK_INLINE: "1" });
const L = await import("../netlify/functions/lib/clients.mjs"), C = await import("../netlify/functions/lib/chair.mjs"), P = await import("../netlify/functions/portal-api.mjs"), S = await import("../netlify/functions/lib/store.mjs"), N = await import("../netlify/functions/lib/seats.mjs"), J = await import("../netlify/functions/lib/desk/jobs.mjs");
const { default: desk } = await import("../netlify/functions/desk-api.mjs"), { default: gate } = await import("../netlify/edge-functions/desk-gate.js");
const mails = [], calls = []; let sub, decline = false; const real = globalThis.fetch;
const prices = { second_chair_monthly: 49900, second_chair_program: 29900, second_chair_seat: 10000 };
before(() => { globalThis.fetch = async (url, o = {}) => {
  const u = String(url), ok = (d, status = 200) => new Response(JSON.stringify(d), { status });
  if (u.includes("brevo.com")) { if (u.includes("/smtp/email")) mails.push(JSON.parse(o.body)); return ok({}); }
  if (u.endsWith("/api/desk/pass")) return desk(new Request(u, { headers: o.headers }));
  if (u.includes("api.anthropic.com")) return ok({ error: { message: "not in tests" } }, 500);
  const p = u.slice(25), b = Object.fromEntries(new URLSearchParams(o.body || "")); calls.push({ p, b, post: o.method === "POST" });
  if (p.startsWith("/prices")) { const k = p.match(/lookup_keys\[\]=(\w+)/)[1]; return ok({ data: [{ id: "price_" + k, unit_amount: prices[k], currency: "usd", recurring: { interval: "month", interval_count: 1 } }] }); }
  if (p === "/checkout/sessions") return ok({ url: "https://checkout.test/" + b.client_reference_id });
  if (o.method === "POST") { if (decline) return ok({ error: { message: "declined" } }, 402); const q = +b["items[0][quantity]"] || 0, it = { id: "si_seat", price: { lookup_key: "second_chair_seat" }, quantity: q }; sub.items.data = [sub.items.data[0], ...(b["items[0][deleted]"] === "true" ? [] : [it])]; }
  return ok(sub);
}; });
after(() => { globalThis.fetch = real; });

const H = { "x-edify": "1", "user-agent": "Mozilla/5.0 (Windows NT 10.0)" };
const portal = (path, body, ck, ua) => P.default(new Request("http://localhost/api/portal/" + path, { method: body ? "POST" : "GET", headers: { ...H, ...(ua ? { "user-agent": ua } : {}), ...(ck ? { cookie: ck } : {}) }, body: body && JSON.stringify(body) }), { ip: "203.0.113." + Math.floor(Math.random() * 250) });
const api = async (ck, path, body) => { const r = await desk(new Request("http://localhost/api/desk/" + path, { method: body ? "POST" : "GET", headers: { ...H, cookie: ck }, body: body && JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
// A real sign-in: a password set from the emailed link, then signing in on a device.
const signIn = async (email, role = "client", ua) => { let set = null; if (!(await S.store().get(`passwords/${email}`))) set = (await portal("password/set", { t: new URL(await P.setupLink(email, role)).searchParams.get("t"), password: "correct horse" })).headers.get("set-cookie").split(";")[0]; const r = await portal("login", { email, password: "correct horse" }, set, ua); assert.equal(r.status, 200, email); return r.headers.get("set-cookie").split(";")[0]; };
let co, dana, sam, boss;

test("the monthly price covers three people, and the fourth is refused until there's a seat", async () => {
  sub = { id: "sub_1", customer: "cus_1", status: "active", current_period_end: Date.now() / 1000 + 30 * 86400, items: { data: [{ id: "si_base", price: { lookup_key: "second_chair_monthly" }, quantity: 1 }] } };
  ({ client: co } = await L.createClient({ email: "dana@reyes.test", name: "Dana Reyes", company: "Reyes Restoration" })); await L.saveClient(C.applySub(co, sub)); dana = await signIn("dana@reyes.test");
  assert.equal((await api(dana, "home")).seats.of, 3);
  for (const add of ["Sam@reyes.test", "lee@reyes.test"]) assert.equal((await api(dana, "people", { add })).sent, true);
  assert.match(mails.at(-1).htmlContent, /password\/\?t=/); assert.equal((await api(dana, "people", { add: "kim@reyes.test" })).status, 409); assert.equal(await L.clientIdForEmail("kim@reyes.test"), null);
  assert.equal((await api(dana, "people", { add: "sam@reyes.test" })).status, 400); assert.equal((await api(dana, "people", { add: "a/b@x.test" })).status, 400);
  sam = await signIn("sam@reyes.test"); assert.equal((await api(sam, "people", { add: "x@reyes.test" })).status, 403); const h = await api(sam, "home"); assert.equal(h.seats, null); assert.equal(h.seat, true);
  await L.createClient({ email: "own@other.test", name: "O", company: "Other" }); assert.equal((await api(dana, "people", { remove: "lee@reyes.test" })).seats.people.length, 2); assert.equal((await api(dana, "people", { add: "own@other.test" })).status, 409);
  const both = await Promise.all(["a1@reyes.test", "a2@reyes.test", "a3@reyes.test"].map((add) => api(dana, "people", { add }))); assert.deepEqual(both.map((x) => x.status).sort(), [200, 409, 409], "one seat left, so one of three gets it"); 
});
test("a fourth seat is $100 a month, a declined card changes nothing, and dropping one lowers the bill", async () => {
  decline = true; let r = await api(dana, "people", { seats: 4 }); assert.equal(r.status, 502); assert.match(r.error, /declined/); assert.equal((await api(dana, "home")).seats.of, 3); decline = false;
  r = await api(dana, "people", { seats: 4 }); assert.equal(r.seats.of, 4); const up = calls.at(-1).b; assert.equal(up["items[0][price]"], "price_second_chair_seat"); assert.equal(up["items[0][quantity]"], "1"); assert.equal(up.proration_behavior, "always_invoice"); assert.equal(up.payment_behavior, "error_if_incomplete");
  assert.equal((await api(dana, "people", { add: "kim@reyes.test" })).seats.people.length, 4); assert.equal((await api(dana, "people", { seats: 3 })).status, 400);
  await api(dana, "people", { remove: "kim@reyes.test" }); r = await api(dana, "people", { seats: 3 }); assert.equal(r.seats.of, 3); assert.equal(calls.at(-1).b["items[0][deleted]"], "true"); assert.equal(calls.at(-1).b.proration_behavior, "none");
  assert.equal((await api(sam, "people", { seats: 9 })).status, 403); assert.equal((await api(dana, "people", { seats: 99 })).status, 400);
  await C.checkout({ id: "x", email: "n@x.test", seats: 5, company: "N", name: "N" }, "http://localhost").catch(() => {}); const ck = calls.findLast((c) => c.p === "/checkout/sessions").b; assert.equal(ck["line_items[1][price]"], "price_second_chair_seat"); assert.equal(ck["line_items[1][quantity]"], "2");
});
test("taking one person off shuts every device they have, right away", async () => {
  const phone = await signIn("sam@reyes.test", "client", "Mozilla/5.0 (iPhone) Mobile"); assert.equal((await api(phone, "home")).status, 200);
  assert.deepEqual((await api(dana, "home")).seats.people.find((p) => p.email === "sam@reyes.test").devices, ["Computer", "Phone"]);
  await api(dana, "people", { remove: "sam@reyes.test" }); for (const ck of [sam, phone]) assert.equal((await api(ck, "home")).status, 401);
  assert.equal((await api(dana, "home")).status, 200); await api(dana, "people", { add: "sam@reyes.test" }); sam = await signIn("sam@reyes.test"); assert.equal((await api(sam, "home")).open, true);
});
test("a fourth device signs the oldest out, signing out ends that sign-in, and a new password ends the rest", async () => {
  const [a, b, c, d] = [await signIn("sam@reyes.test"), await signIn("sam@reyes.test"), await signIn("sam@reyes.test"), await signIn("sam@reyes.test")]; assert.equal((await api(a, "home")).status, 401); assert.equal((await api(b, "home")).status, 200);
  await portal("logout", {}, b); assert.equal((await api(b, "home")).status, 401, "a copied cookie is no good after signing out"); assert.equal((await api(c, "home")).status, 200);
  await portal("password/set", { t: new URL(await P.setupLink("sam@reyes.test", "client")).searchParams.get("t"), password: "correct horse" }); for (const x of [c, d]) assert.equal((await api(x, "home")).status, 401); sam = await signIn("sam@reyes.test");
});
test("EDIFY can turn a company off and on, and sees who's in it", async () => {
  boss = await signIn("boss@edify.test", "admin"); assert.equal((await api(dana, "companies")).status, 403); let me = (await api(boss, "companies")).companies.find((x) => x.id === co.id); assert.equal(me.open, true); assert.equal(me.people.length, 3);
  const { job } = await api(dana, "new", {}); await api(boss, `access?client=${co.id}`, { on: false }); for (const ck of [dana, sam]) { assert.equal((await api(ck, `job?id=${job.id}`)).status, 403); assert.equal((await api(ck, "pulse")).status, 403); const h = await api(ck, "home"); assert.equal(h.open, false); assert.deepEqual(h.jobs, []); }
  await L.saveClient(C.applySub(await L.getClient(co.id), sub)); assert.equal((await api(dana, "home")).open, false, "a payment doesn't undo EDIFY's off");
  await api(boss, `access?client=${co.id}`, { on: true, plan: "monthly" }); assert.equal((await api(sam, `job?id=${job.id}`)).status, 200);
  assert.equal((await api(boss, `people?client=${co.id}`, { give: 5 })).seats.of, 5); assert.equal((await api(boss, `people?client=${co.id}`, { give: 0 })).seats.of, 3); assert.equal((await api(dana, "people", { give: 9 })).status, 403);
});
test("EDIFY sets a company up by hand, and its owner lands in Second Chair", async () => {
  assert.equal((await api(dana, "start", { email: "new@olson.test", company: "Olson" })).status, 403); assert.equal((await api(boss, "start", { email: "nope", company: "Olson" })).status, 400);
  const r = await api(boss, "start", { email: "New@Olson.test", company: "Olson" }); assert.match(r.link, /\/portal\/password\/\?t=/); assert.equal((await api(boss, "start", { email: "new@olson.test", company: "Again" })).status, 409);
  await portal("password/set", { t: new URL(r.link).searchParams.get("t"), password: "correct horse" }); const ck = await signIn("new@olson.test"), h = await api(ck, "home"); assert.equal(h.open, true); assert.equal(h.only, true); assert.equal(h.seats.of, 3); assert.equal(h.desk.until, null);
});
test("a company over its seats keeps the first people in", async () => {
  const c = await L.getClient(co.id), last = c.team.at(-1); c.team = [...c.team, "extra@reyes.test"]; await L.saveClient(c); await L.indexEmail("extra@reyes.test", co.id); const ck = await signIn("extra@reyes.test");
  const h = await api(ck, "home"); assert.equal(h.seat, false); assert.deepEqual(h.jobs, []); assert.equal((await api(ck, "new", {})).status, 403); assert.ok(N.seated(await L.getClient(co.id), last)); await api(dana, "people", { remove: "extra@reyes.test" });
});
test("a slow save can't bring back someone who was just removed", async () => {
  const slow = await L.getClient(co.id); await N.removePerson(co.id, "sam@reyes.test"); slow.phone = "555-0199"; await L.saveClient(slow); const c = await L.getClient(co.id); assert.equal(c.phone, "555-0199"); assert.ok(!c.team.includes("sam@reyes.test")); await N.addPerson(co.id, "sam@reyes.test"); sam = await signIn("sam@reyes.test");
});

test("two people on the same job at the same second both get saved", async () => {
  const { job: j } = await api(dana, "new", {}), n = 10;
  const rs = await Promise.all(Array.from({ length: n }, (_, i) => api(i % 2 ? dana : sam, "save", { id: j.id, from: j.rev, patch: { log: { text: "note " + i } } }))); assert.ok(rs.every((r) => r.status === 200)); assert.equal((await api(dana, `job?id=${j.id}`)).job.log.length, n);
  await Promise.all([api(dana, "save", { id: j.id, patch: { price: "24000" } }), api(sam, "save", { id: j.id, patch: { notes: "Attic hatch is painted shut" } })]); const now = (await api(sam, `job?id=${j.id}`)).job; assert.equal(+now.price, 24000); assert.equal(now.notes, "Attic hatch is painted shut");
});
test("typing over someone's words tells you first, and only then takes yours", async () => {
  const { job: j } = await api(dana, "new", {}), at = (await api(sam, `job?id=${j.id}`)).job.rev; await api(dana, "save", { id: j.id, from: at, patch: { price: "30000" } });
  let r = await api(sam, "save", { id: j.id, from: at, patch: { price: "28000" } }); assert.equal(r.status, 409); assert.deepEqual([r.clash.by, r.clash.name, +r.job.price], ["dana@reyes.test", "price", 30000]);
  assert.equal((await api(sam, "save", { id: j.id, from: at, patch: { price: "30,000" } })).status, 200, "the same number is no fight"); assert.equal((await api(sam, "save", { id: j.id, from: at, patch: { notes: "x" } })).status, 200, "neither is a different box");
  r = await api(sam, "save", { id: j.id, from: r.job.rev, patch: { price: "28000" } }); assert.equal(+r.job.price, 28000); assert.equal((await api(sam, "save", { id: j.id, from: at, patch: { price: "27500" } })).status, 200, "nobody argues with themselves");
});
test("the same button pressed by two people is read, and paid for, once", async () => {
  const { job: j } = await api(dana, "new", {}); const ids = await Promise.all([J.claimRun(co.id, j.id, "scope"), J.claimRun(co.id, j.id, "scope"), J.claimRun(co.id, j.id, "scope")]);
  assert.equal(ids.filter((x) => x.mine).length, 1); assert.equal(new Set(ids.map((x) => x.id)).size, 1); await J.dropRun(co.id, j.id, "scope", ids[0].id); assert.equal((await J.claimRun(co.id, j.id, "scope")).mine, true);
  assert.equal("asking" in (await api(dana, "home")).jobs.find((x) => x.id === j.id), false);
});
test("an open screen hears about changes and who's here, and a deleted job stays deleted", async () => {
  const { job: j } = await api(dana, "new", {}), a = await api(sam, `pulse?job=${j.id}`), d = await api(dana, "pulse"); assert.deepEqual(d.here, [{ who: "sam@reyes.test", job: j.id }]); assert.equal((await api(dana, "home")).board, d.board);
  await api(dana, "save", { id: j.id, patch: { price: "1" } }); const b = await api(sam, `pulse?job=${j.id}`); assert.notEqual(a.board, b.board); assert.ok(b.job > a.job); assert.equal((await api(sam, `pulse?job=${j.id}`)).board, b.board);
  await api(dana, "delete", { id: j.id }); assert.equal((await api(sam, `pulse?job=${j.id}`)).job, null); assert.equal((await api(sam, "save", { id: j.id, patch: { price: "2" } })).status, 404); assert.equal(await J.editJob(co.id, j.id, () => {}), null);
});
test("one company can't reach another's jobs", async () => {
  const other = await L.clientForEmail("own@other.test"); other.desk = { on: true, plan: "monthly", until: null }; await L.saveClient(other); const ck = await signIn("own@other.test"), { job } = await api(dana, "new", {});
  assert.equal((await api(ck, `job?id=${job.id}`)).status, 404); assert.equal((await api(ck, "save", { id: job.id, patch: { price: "1" } })).status, 404); assert.equal((await api(ck, `home?client=${co.id}`)).jobs.length, 0); assert.equal((await api(ck, "pulse")).here.length, 0);
});

test("the screens and the code behind them need a sign-in that still works", async () => {
  const open = (path, ck) => gate(new Request("http://localhost" + path, { headers: ck ? { cookie: "x=1; " + ck } : {} }), { next: async () => new Response("the code", { headers: { "content-type": "text/javascript" } }) });
  let r = await open("/portal/desk/"); assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "/second-chair/in/"); assert.equal((await open("/portal/desk/logic.js")).status, 403); assert.equal((await open("/portal/desk/desk.js", "edify_portal=made.up")).status, 403);
  r = await open("/portal/desk/desk.js", dana); assert.equal(await r.text(), "the code"); assert.match(r.headers.get("cache-control"), /private/); assert.equal((await open("/portal/desk/", boss)).status, 200);
  const none = await L.createClient({ email: "no@desk.test", name: "N", company: "No Desk" }); assert.ok(none); r = await open("/portal/desk/", await signIn("no@desk.test")); assert.equal(r.headers.get("location"), "/portal/");
  const f = globalThis.fetch; globalThis.fetch = async () => { throw new Error("down"); }; assert.equal((await open("/portal/desk/desk.js", sam)).status, 503, "if it can't check, it stays shut"); globalThis.fetch = f;
});
test("what makes it work never leaves the server", async () => {
  const { BASE } = await import("../netlify/functions/lib/desk/rhythm.mjs"), text = JSON.stringify(await api(dana, "home")), files = await Promise.all(["desk.js", "logic.js", "money.js", "moneyview.js", "portal.js"].map((f) => readFile(new URL("../site/portal/desk/" + f, import.meta.url), "utf8")));
  for (const b of BASE) for (const t of [text, ...files]) assert.ok(!t.includes(b.text), b.id); for (const f of files) assert.ok(!/shopMemory|export function brief|netlify\/functions\/lib/.test(f));
  assert.ok(!/portal\/desk/.test((await readFile(new URL("../site/second-chair/index.html", import.meta.url), "utf8")).replace(/<a [^>]*>/g, "")));
});
test("the sales page's math is the product's math", async () => {
  const A = await import("../site/second-chair/sum.js"), M = await import("../site/portal/desk/money.js"), { cash } = await import("../site/portal/desk/logic.js");
  for (const v of ["", "24,000", "$28.8k", "1m", "abc", "-5", "0"]) assert.equal(A.cash(v), cash(v), v);
  for (const [cost, price, sales, over] of [[24000, 28800, 1e6, 236000], [10000, 15000, 5e5, 2e5], [5000, 4000, 1e5, 1e5], [1, 2, 3, 0]]) { const books = { books: { sales, over } }, a = A.yourNumber(books), m = M.yourNumber(books); assert.equal(a.share, m.share); for (const k of ["leftOf"]) assert.equal(A[k](price, cost, a), M[k](price, cost, m)); assert.equal(A.floorOf(cost, a), M.floorOf(cost, m)); assert.equal(A.markupOf(price, cost), M.markupOf(price, cost)); }
  assert.equal(A.yourNumber({ books: { sales: 0, over: 5 } }), null); assert.equal(A.upTo(10.2), M.upTo(10.2));
});
