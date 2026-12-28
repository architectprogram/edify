// Sends the balance invoice through Stripe.
// Current program ($2,500): the $1,250 balance is due on completion, so EDIFY sends it from /portal/admin/ after the
// Final Review (sendFinalInvoice). Older deposits were billed right away by stripe-webhook.mjs on checkout.session.completed.
//
// Netlify env:
//   STRIPE_SECRET_KEY     (required) restricted key: Invoices write, Invoice items write,
//                         Prices read, Checkout Sessions read, Customers read
//   BALANCE_DUE_DAYS      (optional) default 14, older deposits only
//   STRIPE_AUTOMATIC_TAX  (optional) "on" once Stripe Tax has a head office address
//
// Identifies the deposit by its price lookup_key and bills the matching balance price below,
// so the same code works in test and live. The first pair is the $3,000 program sold before
// December 27, 2026: anyone who paid that $1,500 deposit still gets a $1,500 balance. The second is the $5,000 program
// sold December 27 to 28, 2026.
// Every write uses an idempotency key from the session id, so webhook retries are safe.
const API = "https://api.stripe.com/v1";
const BALANCE_FOR = {
  transformation_deposit: "transformation_balance",
  transformation_deposit_2500: "transformation_balance_2500",
  transformation_deposit_1250: "transformation_balance_1250",
};
const DUE_ON_COMPLETION = new Set(["transformation_balance_1250"]);

function form(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === "object" ? form(x, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x))));
    else if (typeof v === "object") form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe(method, path, body, idem) {
  const headers = { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` };
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idem) headers["Idempotency-Key"] = idem;
  const res = await fetch(API + path, { method, headers, body: body ? form(body).toString() : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe ${method} ${path} ${res.status}: ${json.error?.message || ""}`);
  return json;
}

// The admin button: looks the deposit checkout up by id, then bills its balance.
export async function sendFinalInvoice(sessionId) {
  if (!process.env.STRIPE_SECRET_KEY) return { ok: false, skipped: "no STRIPE_SECRET_KEY" };
  if (!/^cs_/.test(sessionId || "")) return { ok: false, skipped: "no Stripe deposit on file" };
  try { return await sendBalanceInvoice(await stripe("GET", `/checkout/sessions/${sessionId}`), { completed: true }); }
  catch (e) { console.error("Final invoice failed", e.message); return { ok: false, error: e.message }; }
}

export async function sendBalanceInvoice(session, { completed = false } = {}) {
  if (!process.env.STRIPE_SECRET_KEY) return { ok: false, skipped: "no STRIPE_SECRET_KEY" };
  try {
    if (!session?.id || !session.customer) return { ok: false, skipped: "no session customer" };
    const items = await stripe("GET", `/checkout/sessions/${session.id}/line_items?expand[]=data.price`);
    const balanceKey = (items.data || []).map((li) => BALANCE_FOR[li.price?.lookup_key]).find(Boolean);
    if (!balanceKey) return { ok: false, skipped: "not a deposit checkout" };
    const onCompletion = DUE_ON_COMPLETION.has(balanceKey);
    if (onCompletion && !completed) return { ok: false, skipped: "due on completion: send it from /portal/admin/ after the Final Review" };

    const prices = await stripe("GET", `/prices?lookup_keys[]=${balanceKey}&active=true`);
    const balance = prices.data?.[0];
    if (!balance) throw new Error(`no active price with lookup_key ${balanceKey}`);

    const days = onCompletion ? 7 : parseInt(process.env.BALANCE_DUE_DAYS || "14", 10);
    const company = (session.custom_fields || []).find((f) => /company/i.test(f.key || ""))?.text?.value || "";
    const inv = await stripe("POST", "/invoices", {
      customer: session.customer,
      collection_method: "send_invoice",
      days_until_due: days,
      pending_invoice_items_behavior: "exclude",
      auto_advance: true,
      automatic_tax: { enabled: process.env.STRIPE_AUTOMATIC_TAX === "on" },
      description: `Balance (50%) for The 30-Day Estimating Transformation. ${onCompletion ? "Due on completion of the Program, within 7 days." : "Due within 14 days, before your first virtual training day."}`,
      footer: "Edify Construction Services · edifyconstructionservices.com",
      metadata: { offer: "30-day-transformation", part: "balance", deposit_session: session.id, company },
    }, `bal-inv-${session.id}`);
    await stripe("POST", "/invoiceitems", { customer: session.customer, invoice: inv.id, pricing: { price: balance.id } }, `bal-item-${session.id}`);
    await stripe("POST", `/invoices/${inv.id}/finalize`, { auto_advance: true }, `bal-fin-${session.id}`);
    const sent = await stripe("POST", `/invoices/${inv.id}/send`, {}, `bal-send-${session.id}`);
    return { ok: true, id: sent.id, url: sent.hosted_invoice_url, due: sent.due_date };
  } catch (e) {
    console.error("Balance invoice failed", e.message);
    return { ok: false, error: e.message };
  }
}
