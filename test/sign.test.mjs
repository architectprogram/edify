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

test("sign: rejects missing header and bad signature", async () => {
  const r1 = await S.default(new Request("http://localhost/api/sign", { method: "POST", body: JSON.stringify(good) }), {});
  assert.equal(r1.status, 400);
  const r2 = await S.default(new Request("http://localhost/api/sign", { method: "POST", headers: { "x-edify": "1" }, body: JSON.stringify({ ...good, signature: "someone else" }) }), {});
  assert.equal(r2.status, 400);
});
