// Runs automatically on every Netlify Forms submission.
// For the "calculator" form it: builds the custom PDF, emails it via Brevo,
// saves/updates the lead as a Brevo contact, and emails EDIFY a copy.
//
// Netlify environment variables:
//   BREVO_API_KEY   (required)  Brevo > SMTP & API > API keys
//   SENDER_EMAIL    (required)  a sender verified in Brevo, e.g. hello@edifyconstructionservices.com
//   SENDER_NAME     (optional)  default "EDIFY"
//   BREVO_LIST_ID   (optional)  numeric id of the Brevo list for calculator leads
//   NOTIFY_EMAIL    (optional)  where EDIFY gets a copy of each lead + report
//   BOOK_URL        (optional)  booking link used in the email and PDF
import { buildReport, score } from "./lib/report.mjs";

const BREVO = "https://api.brevo.com/v3";
const n = (v, d = 0) => { const x = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return Number.isFinite(x) ? x : d; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function brevo(path, body) {
  const res = await fetch(BREVO + path, {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

const NUM_ATTRS = new Set(["ESTIMATORS", "ESTIMATES_PER_MONTH", "REVENUE_5K_100K", "HOURS_TO_SUBMIT", "CLOSE_RATE", "GROSS_MARGIN", "SCORE"]);
async function ensureAttributes(keys) {
  try {
    const res = await fetch(BREVO + "/contacts/attributes", { headers: { "api-key": process.env.BREVO_API_KEY, accept: "application/json" } });
    if (!res.ok) return;
    const have = new Set(((await res.json()).attributes || []).map((a) => a.name));
    for (const k of keys) {
      if (have.has(k)) continue;
      const r = await brevo(`/contacts/attributes/normal/${k}`, { type: NUM_ATTRS.has(k) ? "float" : "text" });
      if (!r.ok) console.error("Brevo attribute create failed", k, r.status, r.text);
    }
  } catch (e) { console.error("ensureAttributes", e); }
}

export function parseLead(d) {
  return {
    name: String(d.first_name || "").trim().slice(0, 80),
    email: String(d.email || "").trim().toLowerCase(),
    company: String(d.company || "").trim().slice(0, 120),
    phone: String(d.phone || "").trim(),
    city: String(d.city_state || "").trim(),
    role: String(d.role || "").trim(),
    estimators: n(d.estimators),
    volume: Math.max(0, n(d.estimates_per_month)),
    revenue: Math.max(0, n(d.annual_revenue_5k_100k)),
    software: String(d.software || "").trim(),
    insurance: String(d.insurance_share || "").trim(),
    bottleneck: String(d.biggest_bottleneck || "").trim().slice(0, 2000),
    hours: Math.max(1, Math.min(720, n(d.hours_to_submit, 48))),
    close: Math.max(0, Math.min(100, n(d.close_rate, 0))),
    margin: Math.max(0, Math.min(80, n(d.gross_margin, 0))),
  };
}

export const handler = async (event) => {
  let payload;
  try { payload = JSON.parse(event.body).payload; } catch { return { statusCode: 400, body: "bad payload" }; }
  if (!payload || payload.form_name !== "calculator") return { statusCode: 200, body: "ignored" };
  const L = parseLead(payload.data || {});
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(L.email)) return { statusCode: 200, body: "no valid email" };
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) { console.error("Missing BREVO_API_KEY or SENDER_EMAIL"); return { statusCode: 500, body: "not configured" }; }

  const sc = score(L);
  const bookUrl = process.env.BOOK_URL || "https://calendly.com/edifyconstructionservices/30min";
  const pdf = await buildReport({ ...L, bookUrl });
  const fileName = `EDIFY_Estimating_Report_${(L.company || "Your_Shop").replace(/[^A-Za-z0-9]+/g, "_")}.pdf`;
  const sender = { email: process.env.SENDER_EMAIL, name: process.env.SENDER_NAME || "EDIFY" };
  const hi = L.name ? `Hi ${esc(L.name)},` : "Hi,";

  // 1) email the lead their report
  const mail = await brevo("/smtp/email", {
    sender, to: [{ email: L.email, name: L.name || undefined }],
    replyTo: sender,
    subject: `Your estimating grade: ${sc.g}`,
    htmlContent: `<p>${hi}</p><p>Thanks for running the EDIFY estimating health check. Your grade is <b>${sc.g}</b> (${Math.round(sc.s)} out of 100).</p>
<p>Your full report is attached. It covers your score, why each metric matters, and how to bring each one up to the EDIFY standard: 2 hours from site visit to submitted estimate, 95% close rate, and 43% margin.</p>
<p>Want to walk through it together? <a href="${esc(bookUrl)}">Book a 30-minute call</a>.</p><p>EDIFY<br>Better systems. Stronger relationships.</p>`,
    attachment: [{ name: fileName, content: pdf.toString("base64") }],
    tags: ["calculator-report"],
  });
  if (!mail.ok) console.error("Brevo email failed", mail.status, mail.text);

  // 2) save the contact (custom attributes must exist in Brevo; fall back to basics if they don't)
  const attrs = {
    FIRSTNAME: L.name, COMPANY: L.company, PHONE: L.phone, CITY_STATE: L.city, ROLE: L.role,
    ESTIMATORS: L.estimators || undefined, ESTIMATES_PER_MONTH: L.volume || undefined, REVENUE_5K_100K: L.revenue || undefined,
    SOFTWARE: L.software, INSURANCE_SHARE: L.insurance, BOTTLENECK: L.bottleneck,
    HOURS_TO_SUBMIT: L.hours, CLOSE_RATE: L.close, GROSS_MARGIN: L.margin,
    GRADE: sc.g, SCORE: Math.round(sc.s), SOURCE: "Calculator",
  };
  for (const k of Object.keys(attrs)) if (attrs[k] === undefined || attrs[k] === "") delete attrs[k];
  const listIds = process.env.BREVO_LIST_ID ? [parseInt(process.env.BREVO_LIST_ID, 10)] : undefined;
  // Brevo silently drops unknown attributes, so make sure ours exist first.
  await ensureAttributes(Object.keys(attrs));
  let contact = await brevo("/contacts", { email: L.email, attributes: attrs, listIds, updateEnabled: true });
  if (!contact.ok) {
    console.error("Brevo contact (full) failed, retrying basic", contact.status, contact.text);
    contact = await brevo("/contacts", { email: L.email, attributes: { FIRSTNAME: L.name }, listIds, updateEnabled: true });
    if (!contact.ok) console.error("Brevo contact (basic) failed", contact.status, contact.text);
  }

  // 3) copy to EDIFY
  if (process.env.NOTIFY_EMAIL) {
    const rows = Object.entries({ Name: L.name, Email: L.email, Company: L.company, Phone: L.phone, City: L.city, Role: L.role,
      Estimators: L.estimators, "Estimates/month": L.volume, "Revenue $5K-$100K": L.revenue, Software: L.software,
      "Insurance share": L.insurance, Bottleneck: L.bottleneck, Hours: L.hours, "Close %": L.close, "Margin %": L.margin,
      Grade: sc.g, Score: Math.round(sc.s) }).map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join("");
    const note = await brevo("/smtp/email", {
      sender, to: [{ email: process.env.NOTIFY_EMAIL }], replyTo: { email: L.email, name: L.name || undefined },
      subject: `New calculator lead: ${L.company || L.email} (${sc.g})`,
      htmlContent: `<p>Report email: ${mail.ok ? "sent" : "FAILED, send manually"}. Contact saved: ${contact.ok ? "yes" : "NO"}.</p><table>${rows}</table>`,
      attachment: [{ name: fileName, content: pdf.toString("base64") }],
    });
    if (!note.ok) console.error("Brevo notify failed", note.status, note.text);
  }
  return { statusCode: 200, body: JSON.stringify({ email: mail.ok, contact: contact.ok }) };
};
