// node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.PORTAL_LOCAL_STORE = "1";
process.env.PORTAL_SECRET = "test-secret-test-secret-test";
process.env.ADMIN_EMAILS = "boss@edify.test";
const { brevoReason } = await import("../netlify/functions/lib/brevo.mjs");
const { default: portal } = await import("../netlify/functions/portal-api.mjs");
const post = (path, body) => portal(new Request(`http://localhost/api/portal/${path}`, { method: "POST", headers: { "x-edify": "1" }, body: JSON.stringify(body) }));

test("brevo failure reasons are plain English", () => {
  assert.match(brevoReason({ status: 401, text: '{"code":"unauthorized","message":"We have detected you are using an unrecognised IP address 1.2.3.4."}' }), /Authorized IPs/);
  assert.match(brevoReason({ status: 401, text: '{"code":"unauthorized","message":"Key not found"}' }), /API key/);
  assert.match(brevoReason({ missing: "BREVO_API_KEY" }), /not set/);
});

test("health shows what is missing; forgot-password reports a failed send", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{"code":"unauthorized","message":"We have detected you are using an unrecognised IP address"}', { status: 401 });
  try {
    delete process.env.BREVO_API_KEY; delete process.env.SENDER_EMAIL;
    let h = await (await portal(new Request("http://localhost/api/portal/health"))).json();
    assert.equal(h.checks.BREVO_API_KEY, "MISSING");
    assert.match(h.checks.email, /NOT WORKING/);
    Object.assign(process.env, { BREVO_API_KEY: "k", SENDER_EMAIL: "hello@edify.test" });
    h = await (await portal(new Request("http://localhost/api/portal/health"))).json();
    assert.match(h.checks.email, /Authorized IPs/);
    // admin forgot: failure is shown with the reason
    const r = await post("password/forgot", { email: "boss@edify.test", admin: true });
    assert.equal(r.status, 502);
    assert.match((await r.json()).error, /Authorized IPs/);
    // admin page with a non-admin email says so
    const r2 = await post("password/forgot", { email: "someone@else.test", admin: true });
    assert.equal(r2.status, 403);
    // client page with an unknown email stays neutral
    const r3 = await post("password/forgot", { email: "someone@else.test" });
    assert.equal(r3.status, 200);
  } finally { globalThis.fetch = realFetch; }
});

test("restricted Brevo key: health says not checked, ?send=1 proves sending", async () => {
  const realFetch = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, o = {}) => { calls.push(String(url)); return String(url).endsWith("/account") ? new Response('{"code":"permission_denied","message":"api key is not authorized for resource \\"account\\""}', { status: 403 }) : new Response('{"messageId":"x"}', { status: 201 }); };
  try {
    Object.assign(process.env, { BREVO_API_KEY: "k", SENDER_EMAIL: "hello@edify.test" });
    let h = await (await portal(new Request("http://localhost/api/portal/health"))).json();
    assert.match(h.checks.email, /NOT CHECKED/);
    h = await (await portal(new Request("http://localhost/api/portal/health?send=1"))).json();
    assert.match(h.checks.testEmail, /SENT/);
    assert.match(h.checks.email, /working/);
    assert.equal(h.ok, true);
    h = await (await portal(new Request("http://localhost/api/portal/health?send=1"))).json();
    assert.match(h.checks.testEmail, /skipped/);
  } finally { globalThis.fetch = realFetch; }
});
