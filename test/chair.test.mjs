// Second Chair by the month: sign-up, billing, access. Stripe and email are stand-ins.   node --test test/chair.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
Object.assign(process.env, { PORTAL_LOCAL_STORE: "1", PORTAL_SECRET: "test-secret-test-secret-test", ADMIN_EMAILS: "boss@edify.test", PORTAL_URL: "http://localhost", NOTIFY_EMAIL: "us@edify.test" });
const C = await import("../netlify/functions/lib/chair.mjs");
const L = await import("../netlify/functions/lib/clients.mjs");
const { signToken, COOKIE } = await import("../netlify/functions/lib/portal-auth.mjs");
const { default: chair } = await import("../netlify/functions/chair-api.mjs");
const { default: desk } = await import("../netlify/functions/desk-api.mjs");
const { default: portal } = await import("../netlify/functions/portal-api.mjs");
const { handler } = await import("../netlify/functions/stripe-webhook.mjs");
const OPEN = { CHAIR_OPEN: "1", CHAIR_TEST_TERMS: "1", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_t", BREVO_API_KEY: "x", SENDER_EMAIL: "hello@edify.test", ANTHROPIC_API_KEY: "x" };
const subs = {}, mails = [], calls = []; let price = { id: "price_1", unit_amount: 49900, currency: "usd", recurring: { interval: "month", interval_count: 1 } }, mailDown = false;
const real = globalThis.fetch;
before(() => { globalThis.fetch = async (url, o = {}) => {
  const u = String(url), ok = (d, status = 200) => new Response(JSON.stringify(d), { status });
  if (u.includes("brevo.com")) { if (!u.includes("/smtp/email")) return ok({}); if (mailDown) return ok({ message: "down" }, 500); mails.push(JSON.parse(o.body)); return ok({}); }
  if (!u.startsWith("https://api.stripe.com/v1")) throw new Error("unexpected call " + u);
  const p = u.slice(25), b = Object.fromEntries(new URLSearchParams(o.body || "")); calls.push({ p, b });
  if (p.startsWith("/prices")) return ok({ data: !price ? [] : /second_chair_program/.test(p) ? [{ ...price, id: "price_pro", unit_amount: 29900 }] : [price] });
  if (p === "/checkout/sessions") return ok({ url: "https://checkout.stripe.test/" + b.client_reference_id });
  if (p === "/billing_portal/sessions") return ok({ url: "https://billing.stripe.test/" + b.customer });
  if (p.startsWith("/subscriptions/")) { const s = subs[p.split("/")[2]]; return s ? ok(s) : ok({ error: { message: "no such sub" } }, 404); }
  throw new Error("unexpected stripe call " + p);
}; });
after(() => { globalThis.fetch = real; });
const post = (path, body) => chair(new Request("http://localhost/api/chair/" + path, { method: "POST", headers: { "x-edify": "1" }, body: JSON.stringify(body) }), { ip: "203.0.113.9" });
const form = { name: "Dana Reyes", company: "Reyes Restoration", email: "Dana@Reyes.test", phone: "555-0100", agree: true, terms: C.CHAIR.terms, base: 499 };
const hook = (type, object) => { const body = JSON.stringify({ type, data: { object } }), t = Math.floor(Date.now() / 1000); return handler({ httpMethod: "POST", body, headers: { "stripe-signature": `t=${t},v1=${crypto.createHmac("sha256", "whsec_t").update(`${t}.${body}`).digest("hex")}` } }); };
const cookie = (email) => ({ cookie: `${COOKIE}=${signToken({ email, role: "client", purpose: "session", ttlSeconds: 600 })}`, "x-edify": "1" });
const home = (email) => desk(new Request("http://localhost/api/desk/home", { headers: cookie(email) })).then((r) => r.json());
const end = Math.floor(Date.now() / 1000) + 30 * 86400;
const buy = async (subId, f = form) => { const { go } = await (await post("signup", f)).json(), signup = go.split("chair_")[1]; subs[subId] = { id: subId, customer: "cus_" + subId, status: "active", items: { data: [{ current_period_end: end }] }, metadata: { product: "second-chair", signup } }; return hook("checkout.session.completed", { id: "cs_1", mode: "subscription", subscription: subId }); };

test("nobody can be charged until it's opened on purpose, with approved terms", async () => {
  assert.equal((await post("signup", form)).status, 503);
  Object.assign(process.env, OPEN); delete process.env.CHAIR_TEST_TERMS; assert.deepEqual(C.missing(), ["approved terms"]); assert.equal((await post("signup", form)).status, 503); assert.equal(calls.length, 0);
  process.env.CHAIR_TEST_TERMS = "1"; assert.deepEqual(C.missing(), []);
});
test("a wrong price in Stripe never reaches a card", async () => {
  const good = price; for (const bad of [null, { ...good, unit_amount: 2990 }, { ...good, recurring: { interval: "year", interval_count: 1 } }]) { price = bad; assert.equal((await post("signup", form)).status, 502); }
  price = good; assert.ok(!calls.some((c) => c.p === "/checkout/sessions"));
});
test("the form is checked before anything is made", async () => {
  for (const bad of [{ name: "" }, { company: " " }, { email: "nope" }, { agree: false }, { terms: "old" }, { website: "x" }]) assert.equal((await post("signup", { ...form, ...bad })).status, 400, JSON.stringify(bad));
});
test("buying opens it, once, with no program tasks or balance invoice", async () => {
  assert.equal((await hook("customer.subscription.created", { id: "sub_1" })).statusCode, 500); // Stripe doesn't know it in this stand-in yet
  assert.equal((await buy("sub_1")).statusCode, 200);
  const c = await L.clientForEmail("dana@reyes.test"); assert.equal(c.company, "Reyes Restoration"); assert.equal(c.desk.on, true); assert.equal(c.desk.until, null); assert.equal(c.chair.terms.version, C.CHAIR.terms); assert.equal(c.chair.terms.ip, "203.0.113.9"); assert.equal(c.deposit.paid, false); assert.ok(C.chairOnly(c));
  await hook("checkout.session.completed", { mode: "subscription", subscription: "sub_1" }); await hook("invoice.paid", { parent: { subscription_details: { subscription: "sub_1" } } }); await hook("customer.subscription.updated", { id: "sub_1" });
  assert.equal(mails.filter((m) => /seat's ready/.test(m.subject)).length, 1); assert.equal(mails.filter((m) => /^NEW SECOND CHAIR/.test(m.subject)).length, 1); assert.ok(!calls.some((x) => /invoice/.test(x.p)));
  const w = mails.find((m) => /seat's ready/.test(m.subject)).htmlContent; assert.match(w, /portal\/password\/\?t=/); assert.match(w, /\$499 a month/); assert.match(w, /cancel/i);
  const h = await home("dana@reyes.test"); assert.equal(h.open, true); assert.equal(h.plan.mine, true); assert.equal(h.only, true);
  assert.equal((await post("signup", form)).status, 409);
});
test("events that arrive before the checkout wait for it", async () => {
  const { go } = await (await post("signup", { ...form, email: "early@x.test" })).json(); subs.sub_e = { id: "sub_e", customer: "cus_e", status: "active", current_period_end: end, metadata: { product: "second-chair", signup: go.split("chair_")[1] } };
  assert.match((await hook("customer.subscription.created", { id: "sub_e" })).body, /waiting/); assert.equal(await L.clientForEmail("early@x.test"), null);
  await hook("checkout.session.completed", { mode: "subscription", subscription: "sub_e" }); assert.ok((await L.clientForEmail("early@x.test")).desk.on);
});
test("a failed card gets a week, then it's off, then paying turns it back on", async () => {
  subs.sub_1.status = "past_due"; await hook("invoice.payment_failed", { subscription: "sub_1" }); await hook("customer.subscription.updated", { id: "sub_1" });
  let c = await L.clientForEmail("dana@reyes.test"); assert.equal(c.desk.on, true); assert.equal(c.desk.until, new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); assert.equal(mails.filter((m) => /didn't go through/.test(m.subject)).length, 1);
  c.chair.lateSince = new Date(Date.now() - 9 * 864e5).toISOString(); await L.saveClient(c); await hook("customer.subscription.updated", { id: "sub_1" });
  let h = await home("dana@reyes.test"); assert.equal(h.open, false); assert.equal(h.plan.on, true); assert.equal((await desk(new Request("http://localhost/api/desk/new", { method: "POST", headers: cookie("dana@reyes.test"), body: "{}" }))).status, 403);
  subs.sub_1.status = "active"; await hook("invoice.paid", { subscription: "sub_1" }); h = await home("dana@reyes.test"); assert.equal(h.open, true); assert.equal(h.desk.until, null);
  subs.sub_1.status = "past_due"; await hook("invoice.payment_failed", { subscription: "sub_1" }); assert.equal(mails.filter((m) => m.to[0].email === "dana@reyes.test" && /didn't go through/.test(m.subject)).length, 2, "a new failure gets a new email"); subs.sub_1.status = "active"; await hook("invoice.paid", { subscription: "sub_1" });
});
test("canceling keeps the month they paid for, then shuts off, and they can come back to the same jobs", async () => {
  const j = await desk(new Request("http://localhost/api/desk/new", { method: "POST", headers: cookie("dana@reyes.test"), body: "{}" })).then((r) => r.json());
  subs.sub_1.cancel_at = end; await hook("customer.subscription.updated", { id: "sub_1" }); let h = await home("dana@reyes.test"); assert.equal(h.open, true); assert.equal(h.plan.ending, true);
  subs.sub_1.status = "canceled"; await hook("customer.subscription.deleted", { id: "sub_1" }); h = await home("dana@reyes.test"); assert.equal(h.open, false); assert.equal(h.plan.on, false); assert.equal(mails.filter((m) => m.subject === "Second Chair is off").length, 1);
  await buy("sub_2"); h = await home("dana@reyes.test"); assert.equal(h.open, true); assert.equal(h.jobs[0].id, j.job.id);
  await hook("customer.subscription.updated", { id: "sub_1" }); assert.equal((await home("dana@reyes.test")).open, true, "a late event about the old plan changes nothing");
});
test("a program client who subscribes keeps their account, and gets the 30 days back if they stop", async () => {
  const { client } = await L.createClient({ email: "pro@x.test", name: "Pro", company: "Pro Co" }); client.deposit.paid = true; client.desk = { on: true, plan: "program", until: "2999-01-01" }; await L.saveClient(client);
  await buy("sub_p", { ...form, email: "pro@x.test", base: 299, starts: C.firstCharge(client) }); let c = await L.getClient(client.id); assert.equal(c.desk.plan, "monthly"); assert.equal(C.chairOnly(c), false); assert.equal(c.company, "Pro Co"); assert.equal(calls.filter((x) => x.p === "/checkout/sessions").at(-1).b["line_items[0][price]"], "price_pro", "the program price"); assert.equal(calls.find((x) => x.p === "/checkout/sessions").b["line_items[0][price]"], "price_1");
  subs.sub_p.status = "canceled"; await hook("customer.subscription.deleted", { id: "sub_p" }); c = await L.getClient(client.id); assert.equal(c.desk.plan, "program"); assert.equal(c.desk.on, true);
});
test("the 30 days are never billed: signing up early starts the charge the morning after Day 30", async () => {
  const at = Date.parse("2027-01-10T18:00:00Z"), on = (until, plan = "program") => C.firstCharge({ desk: { on: true, plan, until } }, at);
  assert.equal(on("2027-01-20"), Date.parse("2027-01-21T12:00:00Z") / 1000); assert.equal(on("2027-01-11"), null, "too close for Stripe, so it charges today"); assert.equal(on("2027-01-01"), null); assert.equal(on("2027-01-20", "monthly"), null); assert.equal(C.firstCharge(null, at), null);
  const { client } = await L.createClient({ email: "soon@x.test", name: "Soon", company: "Soon Co" }); client.deposit.paid = true; client.desk = { on: true, plan: "program", until: new Date(Date.now() + 6 * 864e5).toISOString().slice(0, 10) }; await L.saveClient(client);
  const starts = C.firstCharge(client), s = await (await chair(new Request("http://localhost/api/chair/status", { headers: cookie("soon@x.test") }))).json(); assert.equal(s.base, 299); assert.equal(s.starts, starts);
  assert.equal((await post("signup", { ...form, email: "soon@x.test", base: 299, starts })).status, 200); assert.equal(calls.at(-1).b["subscription_data[trial_end]"], String(starts));
  await post("signup", { ...form, email: "new@x.test" }); assert.equal(calls.at(-1).b["subscription_data[trial_end]"], undefined);
});
test("nobody pays a price or a date the page didn't show them", async () => {
  const n = calls.length, r = await post("signup", { ...form, email: "soon@x.test" }), d = await r.json(); assert.equal(r.status, 409); assert.equal(d.base, 299); assert.ok(d.starts); assert.equal((await post("signup", { ...form, email: "stranger@x.test", base: 299 })).status, 409); assert.equal(calls.length, n, "Stripe is never asked");
});
test("if the welcome email fails, Stripe tries again and they still get one", async () => {
  mailDown = true; assert.equal((await buy("sub_m", { ...form, email: "mail@x.test" })).statusCode, 500); mailDown = false;
  assert.equal((await hook("checkout.session.completed", { mode: "subscription", subscription: "sub_m" })).statusCode, 200); assert.equal(mails.filter((m) => m.to[0].email === "mail@x.test").length, 1);
});
test("only the owner reaches billing, and other subscriptions are left alone", async () => {
  const bill = (email) => chair(new Request("http://localhost/api/chair/billing", { method: "POST", headers: email ? cookie(email) : { "x-edify": "1" }, body: "{}" }));
  const c = await L.clientForEmail("dana@reyes.test"); c.team = ["est@reyes.test"]; await L.saveClient(c); await L.indexEmail("est@reyes.test", c.id);
  assert.equal((await post("signup", { ...form, email: "est@reyes.test" })).status, 409);
  assert.equal((await bill()).status, 401); assert.equal((await bill("est@reyes.test")).status, 403); assert.match((await (await bill("dana@reyes.test")).json()).go, /cus_sub_2/); assert.equal((await home("est@reyes.test")).plan.mine, false);
  subs.sub_o = { id: "sub_o", customer: "c", status: "active", metadata: {} }; assert.match((await hook("checkout.session.completed", { mode: "subscription", subscription: "sub_o" })).body, /not second chair/);
  const me = await portal(new Request("http://localhost/api/portal/me", { headers: cookie("dana@reyes.test") })).then((r) => r.json()); assert.equal(me.chairOnly, true);
});
