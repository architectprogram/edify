import test from "node:test";
import assert from "node:assert/strict";
import { sendBalanceInvoice, sendFinalInvoice } from "../netlify/functions/lib/stripe-balance.mjs";

async function run(lookup_key, send = () => sendBalanceInvoice({ id: "cs_1", customer: "cus_1" })) {
  process.env.STRIPE_SECRET_KEY = "rk_test_x";
  const real = globalThis.fetch; const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const body = /sessions\/cs_1$/.test(url) ? { id: "cs_1", customer: "cus_1" } : /line_items/.test(url) ? { data: [{ price: { lookup_key } }] } : /\/prices/.test(url) ? { data: [{ id: "price_b" }] } : { id: "in_1" };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  try { return { r: await send(), urls }; } finally { globalThis.fetch = real; delete process.env.STRIPE_SECRET_KEY; }
}
const billed = (urls) => new URL(urls.find((u) => u.includes("/prices"))).searchParams.get("lookup_keys[]");

test("each deposit is billed its own balance", async () => {
  assert.equal(billed((await run("transformation_deposit_2500")).urls), "transformation_balance_2500");
  assert.equal(billed((await run("transformation_deposit")).urls), "transformation_balance");
  const other = await run("something_else");
  assert.equal(other.r.ok, false); assert.equal(other.urls.length, 1);
});

test("the $1,250 balance waits for completion, then the admin button bills it", async () => {
  const atCheckout = await run("transformation_deposit_1250");
  assert.equal(atCheckout.r.ok, false); assert.match(atCheckout.r.skipped, /due on completion/);
  assert.equal(atCheckout.urls.some((u) => u.includes("/invoices")), false);
  const done = await run("transformation_deposit_1250", () => sendFinalInvoice("cs_1"));
  assert.equal(done.r.ok, true); assert.equal(billed(done.urls), "transformation_balance_1250");
  assert.equal((await run("transformation_deposit_1250", () => sendFinalInvoice("manual"))).r.ok, false);
});
