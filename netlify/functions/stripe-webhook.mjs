// Stripe webhook: the post-payment trigger.
// On checkout.session.completed it emails the buyer the welcome packet
// (link to /welcome with their details prefilled), saves them as a Brevo
// client contact, and emails EDIFY a "new client" alert. The $1,250 balance is invoiced on completion,
// from /portal/admin/ (lib/stripe-balance.mjs); only deposits on older prices are billed here.
//
// Stripe setup: Developers > Webhooks > Add endpoint
//   URL:    https://edifyconstructionservices.com/.netlify/functions/stripe-webhook
//   Events: checkout.session.completed
// Then copy the endpoint's signing secret into Netlify as STRIPE_WEBHOOK_SECRET.
//
// It also creates the client's portal account (Netlify Blobs) and puts a sign-in link in the welcome email.
// Buyers sign the agreement first on /start/ (sign-agreement.mjs), which sends them here with client_reference_id.
// Netlify environment variables used: STRIPE_WEBHOOK_SECRET (required), PORTAL_SECRET,
// STRIPE_SECRET_KEY (balance invoice, see lib/stripe-balance.mjs), BREVO_API_KEY,
// SENDER_EMAIL, SENDER_NAME, NOTIFY_EMAIL, BOOK_URL, BREVO_CLIENT_LIST_ID.
import crypto from "node:crypto";
import { brevo, brevoReason, upsertContact, sender as getSender, listIds as getListIds, rowsTable } from "./lib/brevo.mjs";
import { welcomeEmail } from "./lib/onboarding.mjs";
import { sendBalanceInvoice } from "./lib/stripe-balance.mjs";
import { connect } from "./lib/store.mjs";
import { createClient, saveClient, getClient, startClock, tasksFor } from "./lib/clients.mjs";
import { tellClock } from "./lib/build.mjs";
import { store } from "./lib/store.mjs";
import { setupLink, portalLinkFor } from "./portal-api.mjs";
import { subOf, sync } from "./lib/chair.mjs";

const TOLERANCE_S = 300;

// Verifies the Stripe-Signature header (scheme v1 = HMAC-SHA256 of "t.rawBody").
export function verifyStripe(rawBody, header, secret, now = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  let t = null; const v1 = [];
  for (const kv of String(header).split(",")) {
    const [k, v] = kv.split("=");
    if (k === "t") t = v; else if (k === "v1") v1.push(v);
  }
  if (!t || !v1.length || Math.abs(now - Number(t)) > TOLERANCE_S) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`, "utf8").digest("hex");
  return v1.some((sig) => sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
}

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "POST only" };
  const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : event.body || "";
  const sig = event.headers["stripe-signature"] || event.headers["Stripe-Signature"];
  if (!verifyStripe(raw, sig, process.env.STRIPE_WEBHOOK_SECRET)) return { statusCode: 400, body: "bad signature" };

  let evt; try { evt = JSON.parse(raw); } catch { return { statusCode: 400, body: "bad json" }; }
  // Second Chair by the month has its own path (lib/chair.mjs). It never touches the program's welcome or balance invoice.
  const sub = subOf(evt);
  if (sub) { try { connect(event); return { statusCode: 200, body: JSON.stringify(await sync(sub, { link: (e) => setupLink(e, "client"), first: evt.type === "checkout.session.completed" })) }; } catch (e) { console.error("Second Chair webhook", evt.type, e.message); return { statusCode: 500, body: "try again" }; } }
  if (evt.type === "checkout.session.completed" && evt.data?.object?.mode === "subscription") return { statusCode: 200, body: "ignored" };
  if (evt.type !== "checkout.session.completed") return { statusCode: 200, body: "ignored" };
  const s = evt.data?.object || {};
  if (s.payment_status && s.payment_status !== "paid" && s.payment_status !== "no_payment_required") return { statusCode: 200, body: "not paid yet" };

  const email = String(s.customer_details?.email || s.customer_email || "").trim().toLowerCase();
  const name = String(s.customer_details?.name || "").trim();
  const company = (s.custom_fields || []).find((f) => /company|business/i.test(f.key || f.label?.custom || ""))?.text?.value || "";
  const amount = s.amount_total || 0;
  if (!email) { console.error("checkout without email", s.id); return { statusCode: 200, body: "no email" }; }
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) { console.error("Missing BREVO_API_KEY or SENDER_EMAIL"); return { statusCode: 500, body: "not configured" }; }
  const sender = getSender();

  // 0) client portal account (idempotent per email). A buyer who signed on /start/ comes back with
  // client_reference_id = their signature id, which ties this payment to that signed agreement.
  let portalLink = null, newPassword = true, portalOk = false, signed = null;
  try {
    connect(event);
    const ref = String(s.client_reference_id || "");
    signed = /^[A-Za-z0-9]{8,40}$/.test(ref) ? await store().get(`signatures/${ref}`, { type: "json" }) : null;
    if (signed && !signed.payment) { signed.payment = { session: s.id, at: new Date((s.created || Date.now() / 1000) * 1000).toISOString(), email }; await store().setJSON(`signatures/${signed.id}`, signed); }
    const signedClient = signed?.clientId ? await getClient(signed.clientId) : null;
    const { client } = signedClient ? { client: signedClient } : await createClient({ email, name, company, phone: s.customer_details?.phone || "" });
    if (!client.deposit.paid) {
      client.deposit = { paid: true, at: new Date((s.created || Date.now() / 1000) * 1000).toISOString(), amount, session: s.id };
      const started = startClock(client);
      await saveClient(client);
      if (started) await tellClock(client, tasksFor(client).clock);
    }
    if (process.env.PORTAL_SECRET) { ({ link: portalLink, isNew: newPassword } = await portalLinkFor(client.email)); portalOk = true; }
  } catch (e) { console.error("Portal account failed", e); }

  // 1) welcome email to the client
  const w = welcomeEmail({ name, amount, portalLink, newPassword });
  const mail = await brevo("/smtp/email", { sender, replyTo: sender, to: [{ email, name: name || undefined }], subject: w.subject, htmlContent: w.html, tags: ["client-welcome"] });
  if (!mail.ok) console.error("Brevo welcome failed", mail.status, mail.text);

  // 1b) balance invoice, older deposits only (Stripe emails it; idempotent per session)
  const bal = await sendBalanceInvoice(s);
  const balLine = bal.ok ? `sent <a href="${bal.url}">${bal.url}</a>` : bal.skipped ? `not sent (${bal.skipped})` : `FAILED, send from Dashboard (${bal.error})`;

  // 2) client contact
  const paidDate = new Date((s.created || Date.now() / 1000) * 1000).toISOString().slice(0, 10);
  const contact = await upsertContact(email, {
    FIRSTNAME: name.split(/\s+/)[0] || undefined, COMPANY: company || undefined,
    CLIENT_STAGE: "Paid, intake pending", PAID_AMOUNT: amount / 100, PAID_DATE: paidDate, SOURCE: "Stripe",
  }, getListIds("BREVO_CLIENT_LIST_ID"), new Set(["PAID_AMOUNT"]));

  // 3) alert EDIFY
  if (process.env.NOTIFY_EMAIL) {
    const note = await brevo("/smtp/email", {
      sender, to: [{ email: process.env.NOTIFY_EMAIL }], replyTo: { email, name: name || undefined },
      subject: `NEW CLIENT: ${company || name || email} paid $${(amount / 100).toLocaleString("en-US")}`,
      htmlContent: `<p>Welcome email: ${mail.ok ? "sent" : `FAILED (${brevoReason(mail)}). In /portal/admin/ use "Copy password link" and text it to them`}. Contact saved: ${contact.ok ? "yes" : "NO"}. Portal account: ${portalOk ? "created" : "FAILED, add them in /portal/admin/"}.<br>Balance invoice: ${balLine}</p>
<p>Agreement: ${signed ? `signed online by ${signed.name} (${signed.title}) for ${signed.company} on ${signed.signedAt.slice(0, 10)}, signature ${signed.id}. The signed PDF went to you when they signed.` : `<b>NOT SIGNED ON FILE</b>. They paid without signing first. Send them https://edifyconstructionservices.com/start/ to sign before anything else.`}</p>
<p>Next: watch their tasks at https://edifyconstructionservices.com/portal/admin/. If nothing moves within 24 hours, call them.</p>
${rowsTable({ Name: name, Email: email, Company: company, Phone: s.customer_details?.phone || "", Amount: `$${(amount / 100).toLocaleString("en-US")}`, "Stripe session": s.id, "Paid date": paidDate })}`,
    });
    if (!note.ok) console.error("Brevo client notify failed", note.status, note.text);
  }
  return { statusCode: 200, body: JSON.stringify({ email: mail.ok, contact: contact.ok, balance: bal.ok }) };
};
