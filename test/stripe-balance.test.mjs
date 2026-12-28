import test from "node:test";
import assert from "node:assert/strict";
import { sendBalanceInvoice } from "../netlify/functions/lib/stripe-balance.mjs";

async function run(lookup_key) {
  process.env.STRIPE_SECRET_KEY = "rk_test_x";
  const real = globalThis.fetch; const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const body = /line_items/.test(url) ? { data: [{ price: { lookup_key } }] } : /\/prices/.test(url) ? { data: [{ id: "price_b" }] } : { id: "in_1" };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  try { return { r: await sendBalanceInvoice({ id: "cs_1", customer: "cus_1" }), urls }; } finally { globalThis.fetch = real; delete process.env.STRIPE_SECRET_KEY; }
}
const billed = (urls) => new URL(urls.find((u) => u.includes("/prices"))).searchParams.get("lookup_keys[]");

test("each deposit is billed its own balance", async () => {
  assert.equal(billed((await run("transformation_deposit_2500")).urls), "transformation_balance_2500");
  assert.equal(billed((await run("transformation_deposit")).urls), "transformation_balance");
  const other = await run("something_else");
  assert.equal(other.r.ok, false); assert.equal(other.urls.length, 1);
});
