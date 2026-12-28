// Online agreement signing (replaces DocuSign), served at /api/sign.
// The buyer signs on /start/ BEFORE paying: company details, typed name + title, "I agree" box.
// This records who signed, when, from which IP and which exact agreement (version + SHA-256),
// creates their portal account with the agreement task marked signed, emails the signed PDF to
// the client and to EDIFY, and returns the Stripe deposit link (tagged with the signature id so
// the Stripe webhook can tie the payment to this signature).
//
// Founding clients (the first three) pay after results: /start/?founding=<FOUNDING_CODE> shows and signs the
// v1.3F agreement, with no deposit. Off unless FOUNDING_CODE (12+ characters) is set, and closed after three companies.
// Netlify env: FOUNDING_CODE (optional), BREVO_API_KEY, SENDER_EMAIL (emails), NOTIFY_EMAIL (EDIFY copy; falls back to the
// EDIFY inbox), STRIPE_DEPOSIT_LINK (optional; defaults to the live link), EDIFY_SIGNER_NAME / _TITLE.
import crypto from "node:crypto";
import { store, listKeys } from "./lib/store.mjs";
import { createClient, saveClient, clientForEmail, newId, normEmail } from "./lib/clients.mjs";
import { AGREEMENT, FOUNDING_AGREEMENT, unsignedPdf, consentText, initialsOf, sameName, signedPdf, pdfName, EDIFY_SIGNER, fmtDate } from "./lib/agreement.mjs";
import { brevo, brevoReason, sender, esc, rowsTable, upsertContact } from "./lib/brevo.mjs";
import { shell, SITE, welcomeEmail } from "./lib/onboarding.mjs";
import foundingHtml from "./docs/agreement-founding-html.mjs";
import { setupLink } from "./portal-api.mjs";

export const config = { path: "/api/sign" };

export const DEPOSIT_LINK = () => process.env.STRIPE_DEPOSIT_LINK || "https://buy.stripe.com/9B6bJ3gse6UC41JcdX2VG01";
export const EDIFY_INBOX = "edifyconstructionservices@gmail.com";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const str = (v, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

export const FOUNDING_SPOTS = 3;
export function foundingCodeOk(code) {
  const want = process.env.FOUNDING_CODE || "";
  if (want.length < 12 || !code) return false;
  const h = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(h(code), h(want));
}
// Companies already signed as founding clients. Signing again with the same email doesn't use a second spot.
async function foundingFull(email) {
  const sigs = (await Promise.all((await listKeys("signatures/")).map((k) => store().get(k, { type: "json" })))).filter((s) => s?.founding);
  const others = new Set(sigs.map((s) => s.email).filter((e) => e !== email));
  return others.size >= FOUNDING_SPOTS;
}

export function payLink(sig) {
  const u = new URL(DEPOSIT_LINK());
  u.searchParams.set("prefilled_email", sig.email);
  u.searchParams.set("client_reference_id", sig.id);
  return u.toString();
}

export function checkSignature(b, agreement = AGREEMENT) {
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
  if (b.version && String(b.version) !== agreement.version) return { error: "The agreement was updated while this page was open. Reload the page and sign again." };
  return { fields: f };
}

async function mailSigned(sig, pdf) {
  if (process.env.PORTAL_DEV_LINKS === "1") { console.log(`[dev mail] signed agreement ${sig.id} to ${sig.email} + EDIFY (${pdf.length} bytes)`); return { client: true, edify: true }; }
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) { console.error("Signing mail:", brevoReason({ missing: !process.env.BREVO_API_KEY ? "BREVO_API_KEY" : "SENDER_EMAIL" })); return { client: false, edify: false }; }
  const attachment = [{ name: pdfName(sig), content: Buffer.from(pdf).toString("base64") }];
  const first = sig.name.split(/\s+/)[0];
  const toClient = await brevo("/smtp/email", {
    sender: sender(), replyTo: { email: EDIFY_INBOX, name: "EDIFY" }, to: [{ email: sig.email, name: sig.name }],
    subject: "Your signed EDIFY Client Services Agreement",
    htmlContent: shell(`<p>${esc(first)},</p>
<p>Thank you for signing. Your signed copy of the <b>EDIFY Client Services Agreement (version ${esc(sig.version)})</b> is attached, signed by you and by EDIFY. Keep it for your records; it's also in your client portal.</p>
${sig.founding ? `<p><b>Next step:</b> nothing is due today. Look for a second email from us with the link to set up your client portal.</p>` : `<p><b>Next step:</b> pay your $2,500 deposit at secure Stripe checkout. If you closed that page, use this link:</p>
<p><a href="${esc(payLink(sig))}">Pay my $2,500 deposit</a></p>
<p>Once it's paid, you'll get a welcome email to set up your client portal.</p>`}
<p style="color:#5d6169;font-size:14px">Signed ${esc(fmtDate(sig.signedAt, true))} by ${esc(sig.name)} (${esc(sig.title)}) for ${esc(sig.company)}. Didn't sign this? Reply to this email right away.</p>`),
    attachment, tags: ["agreement-signed"],
  });
  if (!toClient.ok) console.error("Signed agreement mail (client) failed:", brevoReason(toClient), toClient.text);
  const toEdify = await brevo("/smtp/email", {
    sender: sender(), replyTo: { email: sig.email, name: sig.name }, to: [{ email: process.env.NOTIFY_EMAIL || EDIFY_INBOX }],
    subject: `SIGNED: ${sig.company} signed ${sig.founding ? "as a founding client (pays after results)" : "the agreement (deposit next)"}`,
    htmlContent: `<p>${esc(sig.name)} signed agreement v${esc(sig.version)} for ${esc(sig.company)}. Signed PDF attached. ${sig.founding ? "No deposit is due. They pay $5,000 only if the confirmed Payback Score is $5,000 or more; send that invoice from Stripe then. Call them today to welcome them." : "They were sent to Stripe for the deposit; you'll get a NEW CLIENT email when it's paid. If no deposit within 24 hours, call them."}</p>
${rowsTable({ Company: sig.company, Address: sig.address, Signer: `${sig.name}, ${sig.title}`, Email: sig.email, Phone: sig.phone, "Signed at": fmtDate(sig.signedAt, true), IP: sig.ip, "Signature ID": sig.id })}
<p>Portal: ${SITE}/portal/admin/</p>`,
    attachment, tags: ["agreement-signed-edify"],
  });
  if (!toEdify.ok) console.error("Signed agreement mail (EDIFY) failed:", brevoReason(toEdify), toEdify.text);
  return { client: toClient.ok, edify: toEdify.ok };
}

// Founding clients skip Stripe, so the webhook never welcomes them; this does. The link goes only to the inbox.
async function mailFoundingWelcome(sig) {
  const w = welcomeEmail({ name: sig.name, email: sig.email, founding: true, portalLink: await setupLink(sig.email, "client") });
  if (process.env.PORTAL_DEV_LINKS === "1") { console.log(`[dev mail] founding welcome to ${sig.email}`); return true; }
  const r = await brevo("/smtp/email", { sender: sender(), replyTo: { email: EDIFY_INBOX, name: "EDIFY" }, to: [{ email: sig.email, name: sig.name }], subject: w.subject, htmlContent: w.html, tags: ["client-welcome"] });
  if (!r.ok) console.error("Founding welcome failed:", brevoReason(r), r.text);
  return r.ok;
}

export default async (req, context) => {
  const q = new URL(req.url).searchParams;
  if (req.method === "GET" && q.has("founding")) {
    if (!foundingCodeOk(q.get("founding"))) return json({ error: "This founding client link isn't active." }, 404);
    if (q.has("pdf")) return new Response(await unsignedPdf(FOUNDING_AGREEMENT), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${FOUNDING_AGREEMENT.file}"`, "cache-control": "no-store" } });
    return json({ version: FOUNDING_AGREEMENT.version, sha256: FOUNDING_AGREEMENT.sha256, html: foundingHtml });
  }
  if (req.method === "GET") return json({ version: AGREEMENT.version, sha256: AGREEMENT.sha256, deposit: DEPOSIT_LINK() });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (req.headers.get("x-edify") !== "1") return json({ error: "Bad request" }, 400);
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  if (b.website) return json({ error: "Bad request" }, 400); // honeypot
  const founding = !!b.founding;
  if (founding && !foundingCodeOk(b.founding)) return json({ error: "This founding client link isn't active. Email us and we'll sort it out." }, 403);
  const agreement = founding ? FOUNDING_AGREEMENT : AGREEMENT;
  const { error, fields: f } = checkSignature(b, agreement);
  if (error) return json({ error }, 400);
  if (founding && await foundingFull(f.email)) return json({ error: "All three founding spots are taken. Email us and we'll talk through your options." }, 409);
  if (founding && (await clientForEmail(f.email))?.deposit?.paid) return json({ error: "This email already has a paid account. Email us and we'll sort it out." }, 409);

  const now = new Date().toISOString();
  const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "";
  const sig = {
    id: newId(16), version: agreement.version, sha256: agreement.sha256, founding, ...f, initials: initialsOf(f.name),
    consent: consentText(f.company, agreement.version), ip, userAgent: str(req.headers.get("user-agent"), 300), signedAt: now,
    edify: { ...EDIFY_SIGNER(), at: now }, clientId: null, payment: null,
  };

  // Portal account (or the existing one for this email) with the agreement marked signed.
  const { client } = await createClient({ email: f.email, name: f.name, company: f.company, phone: f.phone });
  client.name ||= f.name; client.company ||= f.company; client.phone ||= f.phone; client.address ||= f.address; client.title ||= f.title;
  client.agreement = { status: "signed", at: now, signatureId: sig.id, version: sig.version, by: `${f.name}, ${f.title}` };
  client.founding = founding;
  await saveClient(client);
  sig.clientId = client.id;
  await store().setJSON(`signatures/${sig.id}`, sig);

  let mailed = { client: false, edify: false };
  try { mailed = await mailSigned(sig, await signedPdf(sig)); } catch (e) { console.error("Signed PDF failed", e); }
  if (process.env.BREVO_API_KEY) {
    try {
      await upsertContact(f.email, { FIRSTNAME: f.name.split(/\s+/)[0], COMPANY: f.company, CLIENT_STAGE: founding ? "Founding, intake pending" : "Signed, deposit pending", SOURCE: "Agreement" });
    } catch (e) { console.error("Brevo contact failed", e); }
  }
  if (founding) {
    let welcomed = false;
    try { welcomed = await mailFoundingWelcome(sig); } catch (e) { console.error("Founding welcome failed", e); }
    return json({ ok: true, id: sig.id, emailed: mailed.client, welcomed, founding: true });
  }
  return json({ ok: true, id: sig.id, emailed: mailed.client, pay: payLink(sig) });
};
