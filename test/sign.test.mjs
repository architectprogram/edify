// node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
process.env.PORTAL_LOCAL_STORE = "1";
process.env.PORTAL_DEV_LINKS = "1";
process.env.PORTAL_SECRET = "test-secret-test-secret-test";
process.env.PORTAL_URL = "http://localhost";
process.env.ADMIN_EMAILS = "boss@edify.test";
const A = await import("../netlify/functions/lib/agreement.mjs");
const S = await import("../netlify/functions/sign-agreement.mjs");
const L = await import("../netlify/functions/lib/clients.mjs");
const { store } = await import("../netlify/functions/lib/store.mjs");
const { signToken } = await import("../netlify/functions/lib/portal-auth.mjs");
const { default: portal } = await import("../netlify/functions/portal-api.mjs");

const good = { company: "Acme Restoration LLC", address: "1 Main St, Austin, TX 78701", name: "Dana  Smith", title: "Owner", email: "Dana@Acme.test", phone: "555-0100", agree: true, signature: "dana smith", version: A.AGREEMENT.version };

test("signature checks", () => {
  assert.ok(S.checkSignature(good).fields);
  assert.match(S.checkSignature({ ...good, agree: false }).error, /box/);
  assert.match(S.checkSignature({ ...good, signature: "D. Smith" }).error, /exactly/);
  assert.match(S.checkSignature({ ...good, email: "nope" }).error, /email/);
  assert.match(S.checkSignature({ ...good, version: "0.9" }).error, /updated/);
  assert.equal(A.initialsOf("Dana Lee Smith"), "DLS");
});

test("sign: records, marks portal agreement signed, returns tagged Stripe link, builds PDF", async () => {
  const req = new Request("http://localhost/api/sign", { method: "POST", headers: { "content-type": "application/json", "x-edify": "1", "user-agent": "test" }, body: JSON.stringify(good) });
  const r = await S.default(req, { ip: "203.0.113.9" });
  assert.equal(r.status, 200);
  const d = await r.json();
  const u = new URL(d.pay);
  assert.equal(u.searchParams.get("client_reference_id"), d.id);
  assert.equal(u.searchParams.get("prefilled_email"), "dana@acme.test");
  const sig = await store().get(`signatures/${d.id}`, { type: "json" });
  assert.equal(sig.ip, "203.0.113.9");
  assert.equal(sig.sha256, A.AGREEMENT.sha256);
  assert.equal(sig.name, "Dana Smith");
  const c = await L.clientForEmail("dana@acme.test");
  assert.equal(c.agreement.status, "signed");
  assert.equal(c.agreement.signatureId, d.id);
  const t = L.tasksFor(c).onboarding.find((x) => x.id === "agreement");
  assert.ok(t.done);

  // client downloads the signed PDF from the portal
  const tok = signToken({ email: "dana@acme.test", role: "client", purpose: "session", ttlSeconds: 600 });
  const pr = await portal(new Request("http://localhost/api/portal/agreement.pdf", { headers: { cookie: `edify_portal=${encodeURIComponent(tok)}` } }));
  assert.equal(pr.status, 200);
  const bytes = new Uint8Array(await pr.arrayBuffer());
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), A.AGREEMENT.pages + 1);
  // the unsigned source is the exact file the record names
  const { createHash } = await import("node:crypto");
  const { readFile } = await import("node:fs/promises");
  assert.equal(createHash("sha256").update(await readFile("netlify/functions/docs/" + A.AGREEMENT.file)).digest("hex"), sig.sha256);
});

test("a v1.2 signature still rebuilds on the v1.2 PDF", async () => {
  const bytes = await A.signedPdf({ id: "old", version: "1.2", sha256: "x", company: "Old Co", name: "Pat Lee", title: "Owner", email: "pat@old.test", signedAt: "2026-12-20T12:00:00Z" });
  assert.ok((await PDFDocument.load(bytes)).getPageCount() > 1);
  await assert.rejects(A.signedPdf({ version: "0.9" }), /No PDF/);
});

test("sign: rejects missing header and bad signature", async () => {
  const r1 = await S.default(new Request("http://localhost/api/sign", { method: "POST", body: JSON.stringify(good) }), {});
  assert.equal(r1.status, 400);
  const r2 = await S.default(new Request("http://localhost/api/sign", { method: "POST", headers: { "x-edify": "1" }, body: JSON.stringify({ ...good, signature: "someone else" }) }), {});
  assert.equal(r2.status, 400);
});

test("stripe webhook ties the deposit to the signature", async () => {
  const crypto = await import("node:crypto");
  Object.assign(process.env, { STRIPE_WEBHOOK_SECRET: "whsec_test", BREVO_API_KEY: "x", SENDER_EMAIL: "hello@edify.test" });
  const realFetch = globalThis.fetch; const sent = [];
  globalThis.fetch = async (url, o = {}) => { sent.push({ url: String(url), body: o.body }); return new Response(JSON.stringify({ attributes: [] }), { status: 200 }); };
  try {
    const sr = await S.default(new Request("http://localhost/api/sign", { method: "POST", headers: { "x-edify": "1" }, body: JSON.stringify({ ...good, email: "pat@beta.test", name: "Pat Lee", signature: "Pat Lee", company: "Beta Restoration" }) }), { ip: "198.51.100.4" });
    const { id } = await sr.json();
    const { handler } = await import("../netlify/functions/stripe-webhook.mjs");
    const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_test_1", payment_status: "paid", amount_total: 250000, created: 1797000000, client_reference_id: id, customer_details: { email: "pat.other@beta.test", name: "Pat Lee" } } } });
    const t = Math.floor(Date.now() / 1000);
    const v1 = crypto.createHmac("sha256", "whsec_test").update(`${t}.${body}`).digest("hex");
    const r = await handler({ httpMethod: "POST", body, headers: { "stripe-signature": `t=${t},v1=${v1}` } });
    assert.equal(r.statusCode, 200);
    const sig = await store().get(`signatures/${id}`, { type: "json" });
    assert.equal(sig.payment.session, "cs_test_1");
    const c = await L.clientForEmail("pat@beta.test");
    assert.ok(c.deposit.paid);
    assert.equal(await L.clientForEmail("pat.other@beta.test"), null); // no duplicate account for the checkout email
  } finally { globalThis.fetch = realFetch; }
});

const CODE = "founding-test-code";
const founding = (over = {}) => new Request("http://localhost/api/sign", { method: "POST", headers: { "x-edify": "1" }, body: JSON.stringify({ ...good, founding: CODE, version: A.FOUNDING_AGREEMENT.version, ...over }) });

test("founding link: off without FOUNDING_CODE, and a wrong code never shows or signs the terms", async () => {
  delete process.env.FOUNDING_CODE;
  assert.equal((await S.default(new Request(`http://localhost/api/sign?founding=${CODE}`), {})).status, 404);
  assert.equal((await S.default(founding(), {})).status, 403);
  process.env.FOUNDING_CODE = CODE;
  assert.equal((await S.default(new Request("http://localhost/api/sign?founding=wrong-code-here"), {})).status, 404);
  assert.equal((await S.default(founding({ founding: "wrong-code-here" }), {})).status, 403);
  const d = await (await S.default(new Request(`http://localhost/api/sign?founding=${CODE}`), {})).json();
  assert.equal(d.version, "1.3F");
  assert.match(d.html, /Nothing is due when you sign/);
  assert.doesNotMatch(d.html, /deposit/i);
  const pdf = await S.default(new Request(`http://localhost/api/sign?founding=${CODE}&pdf=1`), {});
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
});

test("founding client: signs v1.3F with no deposit, three spots only", async () => {
  process.env.FOUNDING_CODE = CODE;
  assert.equal((await S.default(founding({ version: A.AGREEMENT.version }), {})).status, 400); // can't sign the standard text on this path
  const r = await S.default(founding({ email: "f1@founding.test" }), {});
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.pay, undefined);
  assert.equal(JSON.stringify(d).includes("/portal/password/"), false); // the portal link goes only to the inbox
  const sig = await store().get(`signatures/${d.id}`, { type: "json" });
  assert.equal(sig.sha256, A.FOUNDING_AGREEMENT.sha256);
  assert.match(sig.consent, /version 1\.3F/);
  assert.equal((await PDFDocument.load(await A.signedPdf(sig))).getPageCount(), A.FOUNDING_AGREEMENT.pages + 1);
  const c = await L.clientForEmail("f1@founding.test");
  assert.equal(c.founding, true);
  assert.equal(L.tasksFor(c).onboarding.some((t) => t.id === "deposit"), false);
  assert.equal(L.payback(c, []).conditions.some((x) => x.id === "paid"), false);
  assert.equal((await S.default(founding({ email: "f2@founding.test" }), {})).status, 200);
  assert.equal((await S.default(founding({ email: "f3@founding.test" }), {})).status, 200);
  assert.equal((await S.default(founding({ email: "f4@founding.test" }), {})).status, 409);
  assert.equal((await S.default(founding({ email: "f1@founding.test" }), {})).status, 200); // re-signing keeps their spot
});
