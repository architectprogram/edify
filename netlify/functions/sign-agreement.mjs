// Online agreement signing (replaces DocuSign), served at /api/sign.
// The buyer signs on /start/ BEFORE paying: company details, typed name + title, "I agree" box.
// This records who signed, when, from which IP and which exact agreement (version + SHA-256),
// creates their portal account with the agreement task marked signed, emails the signed PDF to
// the client and to EDIFY, and returns the Stripe deposit link (tagged with the signature id so
// the Stripe webhook can tie the payment to this signature).
// Netlify env: BREVO_API_KEY, SENDER_EMAIL (emails), NOTIFY_EMAIL (EDIFY copy; falls back to the
// EDIFY inbox), STRIPE_DEPOSIT_LINK (optional; defaults to the live link), EDIFY_SIGNER_NAME / _TITLE.
import { store } from "./lib/store.mjs";
import { createClient, saveClient, newId, normEmail } from "./lib/clients.mjs";
import { AGREEMENT, consentText, initialsOf, sameName, signedPdf, pdfName, EDIFY_SIGNER, fmtDate } from "./lib/agreement.mjs";
import { brevo, brevoReason, sender, esc, rowsTable, upsertContact } from "./lib/brevo.mjs";
import { shell, btn, SITE } from "./lib/onboarding.mjs";
import { clientForEmail, startClock, tasksFor } from "./lib/clients.mjs";
import { tellClock } from "./lib/build.mjs";
import { verifyToken } from "./lib/portal-auth.mjs";
import { portalLinkFor } from "./portal-api.mjs";

export const config = { path: "/api/sign" };

export const DEPOSIT_LINK = () => process.env.STRIPE_DEPOSIT_LINK || "https://buy.stripe.com/7sY5kF7VIfr82XFfq92VG02";
export const EDIFY_INBOX = "edifyconstructionservices@gmail.com";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const str = (v, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

export function payLink(sig) {
  const u = new URL(DEPOSIT_LINK());
  u.searchParams.set("prefilled_email", sig.email);
  u.searchParams.set("client_reference_id", sig.id);
  return u.toString();
}

export function checkSignature(b) {
  const f = {
    company: str(b.company, 160), address: str(b.address, 240), name: str(b.name, 120), title: str(b.title, 120),
    email: normEmail(b.email), phone: str(b.phone, 40), signature: str(b.signature, 120),
  };
  if (!f.company) return { error: "Enter your company's legal name." };
  if (!f.address) return { error: "Enter your business address." };
  if (!f.name) return { error: "Enter your full name." };
  if (!f.title) return { error: "Enter your title." };
  if (!validEmail(f.email)) return { error: "Enter a valid email." };
  if (!f.phone) return { error: "Enter a phone number." };
  if (b.agree !== true) return { error: "Check the box to agree to the Client Services Agreement." };
  if (!sameName(f.signature, f.name)) return { error: "Type your full name exactly as above to sign." };
  if (b.version && String(b.version) !== AGREEMENT.version) return { error: "The agreement was updated while this page was open. Reload the page and sign again." };
  return { fields: f };
}

// A link EDIFY sent (?for=...) belongs to one client. It signs for that account whatever email the signer types.
const invited = async (t) => { const who = process.env.PORTAL_SECRET ? verifyToken(t, "start") : null; return who ? clientForEmail(who.email) : null; };

async function mailSigned(sig, pdf, { paid = false, portal = null } = {}) {
  if (process.env.PORTAL_DEV_LINKS === "1") { console.log(`[dev mail] signed agreement ${sig.id} to ${sig.email} + EDIFY (${pdf.length} bytes)`); return { client: true, edify: true }; }
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) { console.error("Signing mail:", brevoReason({ missing: !process.env.BREVO_API_KEY ? "BREVO_API_KEY" : "SENDER_EMAIL" })); return { client: false, edify: false }; }
  const attachment = [{ name: pdfName(sig), content: Buffer.from(pdf).toString("base64") }];
  const first = sig.name.split(/\s+/)[0];
  const toClient = await brevo("/smtp/email", {
    sender: sender(), replyTo: { email: EDIFY_INBOX, name: "EDIFY" }, to: [{ email: sig.email, name: sig.name }],
    subject: "Your signed EDIFY Client Services Agreement",
    htmlContent: shell(`<p>${esc(first)},</p>
<p>Thank you for signing. Your signed copy of the <b>EDIFY Client Services Agreement (version ${esc(sig.version)})</b> is attached, signed by you and by EDIFY. Keep it for your records; it's also in your client portal.</p>
${paid ? "" : `<p><b>Next:</b> pay your $1,250 deposit at secure Stripe checkout. If you closed that page, here it is again:</p>
${btn(payLink(sig), "Pay my $1,250 deposit")}`}
<p><b>${paid ? "Next:" : "Then:"}</b> ${portal?.isNew ? "choose your portal password" : "open your portal"} and start on your 20 best estimates and your scorecard. Those two start our seven-day build.</p>
<p><a href="${esc(portal?.link || `${SITE}/portal/`)}">${portal?.isNew ? "Set up my portal" : "Open my portal"}</a></p>
<p style="color:#5d6169;font-size:14px">Signed ${esc(fmtDate(sig.signedAt, true))} by ${esc(sig.name)} (${esc(sig.title)}) for ${esc(sig.company)}. Didn't sign this? Reply to this email right away.</p>`),
    attachment, tags: ["agreement-signed"],
  });
  if (!toClient.ok) console.error("Signed agreement mail (client) failed:", brevoReason(toClient), toClient.text);
  const toEdify = await brevo("/smtp/email", {
    sender: sender(), replyTo: { email: sig.email, name: sig.name }, to: [{ email: process.env.NOTIFY_EMAIL || EDIFY_INBOX }],
    subject: `SIGNED: ${sig.company} signed the agreement${paid ? "" : " (deposit next)"}`,
    htmlContent: `<p>${esc(sig.name)} signed agreement v${esc(sig.version)} for ${esc(sig.company)}. Signed PDF attached. ${paid ? "Their deposit was already paid." : "They were sent to Stripe for the deposit; you'll get a NEW CLIENT email when it's paid. If no deposit within 24 hours, call them."}</p>
${rowsTable({ Company: sig.company, Address: sig.address, Signer: `${sig.name}, ${sig.title}`, Email: sig.email, Phone: sig.phone, "Signed at": fmtDate(sig.signedAt, true), IP: sig.ip, "Signature ID": sig.id })}
<p>Portal: ${SITE}/portal/admin/</p>`,
    attachment, tags: ["agreement-signed-edify"],
  });
  if (!toEdify.ok) console.error("Signed agreement mail (EDIFY) failed:", brevoReason(toEdify), toEdify.text);
  return { client: toClient.ok, edify: toEdify.ok };
}

export default async (req, context) => {
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams, c = q.get("for") ? await invited(q.get("for")) : null;
    // The deposit button in the start email. Nobody pays before they sign, and nobody pays twice.
    if (q.get("pay")) {
      const go = (to) => new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store" } });
      if (!c) return go("/start/");
      if (c.deposit.paid) return go("/portal/");
      const sig = c.agreement.signatureId ? await store().get(`signatures/${c.agreement.signatureId}`, { type: "json" }) : null;
      return go(sig ? payLink(sig) : `/start/?for=${encodeURIComponent(q.get("for"))}&first=1`);
    }
    if (q.get("for")) return c ? json({ email: c.email, name: c.name, company: c.company, phone: c.phone, title: c.title || "", address: c.address || "", signed: c.agreement.status === "signed", paid: !!c.deposit.paid }) : json({ error: "This link has expired. Sign below, or ask us for a new one." }, 410);
  }
  if (req.method === "GET") return json({ version: AGREEMENT.version, sha256: AGREEMENT.sha256, deposit: DEPOSIT_LINK() });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (req.headers.get("x-edify") !== "1") return json({ error: "Bad request" }, 400);
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  if (b.website) return json({ error: "Bad request" }, 400); // honeypot
  const { error, fields: f } = checkSignature(b);
  if (error) return json({ error }, 400);

  const now = new Date().toISOString();
  const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "";
  const sig = {
    id: newId(16), version: AGREEMENT.version, sha256: AGREEMENT.sha256, ...f, initials: initialsOf(f.name),
    consent: consentText(f.company), ip, userAgent: str(req.headers.get("user-agent"), 300), signedAt: now,
    edify: { ...EDIFY_SIGNER(), at: now }, clientId: null, payment: null,
  };

  // Portal account (or the existing one for this email) with the agreement marked signed.
  const theirs = b.for ? await invited(b.for) : null;
  const client = theirs || (await createClient({ email: f.email, name: f.name, company: f.company, phone: f.phone })).client;
  client.name ||= f.name; client.company ||= f.company; client.phone ||= f.phone; client.address ||= f.address; client.title ||= f.title;
  client.agreement = { status: "signed", at: now, signatureId: sig.id, version: sig.version, by: `${f.name}, ${f.title}` };
  const started = startClock(client), paid = !!client.deposit.paid;
  await saveClient(client);
  if (started) await tellClock(client, tasksFor(client).clock);
  sig.clientId = client.id;
  await store().setJSON(`signatures/${sig.id}`, sig);

  let mailed = { client: false, edify: false };
  // The password link only ever goes to the account's own email.
  try { mailed = await mailSigned(sig, await signedPdf(sig), { paid, portal: process.env.PORTAL_SECRET && client.email === f.email ? await portalLinkFor(client.email) : null }); } catch (e) { console.error("Signed PDF failed", e); }
  if (process.env.BREVO_API_KEY) {
    try {
      await upsertContact(f.email, { FIRSTNAME: f.name.split(/\s+/)[0], COMPANY: f.company, CLIENT_STAGE: paid ? "Signed" : "Signed, deposit pending", SOURCE: "Agreement" });
    } catch (e) { console.error("Brevo contact failed", e); }
  }
  return json({ ok: true, id: sig.id, emailed: mailed.client, paid, pay: paid ? null : payLink(sig) });
};
