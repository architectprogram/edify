// Runs automatically on every Netlify Forms submission.
// "calculator": builds the custom PDF, emails it via Brevo, saves/updates the
//   lead as a Brevo contact, and emails EDIFY a copy.
// "onboarding" (the /welcome page after payment): emails the client a copy of
//   their signed intake, marks the Brevo contact "Intake received", and emails
//   EDIFY every answer plus the signature record.
//
// Netlify environment variables:
//   BREVO_API_KEY   (required)  Brevo > SMTP & API > API keys
//   SENDER_EMAIL    (required)  a sender verified in Brevo, e.g. hello@edifyconstructionservices.com
//   SENDER_NAME     (optional)  default "EDIFY"
//   BREVO_LIST_ID   (optional)  numeric id of the Brevo list for calculator leads
//   NOTIFY_EMAIL    (optional)  where EDIFY gets a copy of each lead + report
//   BOOK_URL        (optional)  booking link used in the emails and PDF
//   BREVO_CLIENT_LIST_ID (optional) numeric id of the Brevo list for paying clients
import { buildReport, score } from "./lib/report.mjs";

import { brevo, esc, upsertContact, sender as getSender, listIds as getListIds, rowsTable } from "./lib/brevo.mjs";
import { intakeConfirmEmail, AGREEMENT_VERSION } from "./lib/onboarding.mjs";

const n = (v, d = 0) => { const x = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return Number.isFinite(x) ? x : d; };
const NUM_ATTRS = new Set(["ESTIMATORS", "ESTIMATES_PER_MONTH", "REVENUE_5K_100K", "HOURS_TO_SUBMIT", "CLOSE_RATE", "GROSS_MARGIN", "SCORE"]);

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
  if (payload && payload.form_name === "onboarding") return onboarding(payload);
  if (!payload || payload.form_name !== "calculator") return { statusCode: 200, body: "ignored" };
  const L = parseLead(payload.data || {});
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(L.email)) return { statusCode: 200, body: "no valid email" };
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) { console.error("Missing BREVO_API_KEY or SENDER_EMAIL"); return { statusCode: 500, body: "not configured" }; }

  const sc = score(L);
  const bookUrl = process.env.BOOK_URL || "https://calendly.com/edifyconstructionservices/30min";
  const pdf = await buildReport({ ...L, bookUrl });
  const fileName = `EDIFY_Estimating_Report_${(L.company || "Your_Shop").replace(/[^A-Za-z0-9]+/g, "_")}.pdf`;
  const sender = getSender();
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

  // 2) save the contact (missing custom attributes are created first)
  const attrs = {
    FIRSTNAME: L.name, COMPANY: L.company, PHONE: L.phone, CITY_STATE: L.city, ROLE: L.role,
    ESTIMATORS: L.estimators || undefined, ESTIMATES_PER_MONTH: L.volume || undefined, REVENUE_5K_100K: L.revenue || undefined,
    SOFTWARE: L.software, INSURANCE_SHARE: L.insurance, BOTTLENECK: L.bottleneck,
    HOURS_TO_SUBMIT: L.hours, CLOSE_RATE: L.close, GROSS_MARGIN: L.margin,
    GRADE: sc.g, SCORE: Math.round(sc.s), SOURCE: "Calculator",
  };
  const contact = await upsertContact(L.email, attrs, getListIds("BREVO_LIST_ID"), NUM_ATTRS);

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

// ---------- onboarding (post-payment audit intake + agreement signature) ----------
const clip = (v, max = 2000) => String(v ?? "").trim().slice(0, max);

async function onboarding(payload) {
  const d = Object.fromEntries(Object.entries(payload.data || {}).map(([k, v]) => [k, clip(v)]));
  d.email = d.email.toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return { statusCode: 200, body: "no valid email" };
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) { console.error("Missing BREVO_API_KEY or SENDER_EMAIL"); return { statusCode: 500, body: "not configured" }; }
  const sender = getSender();
  const signedAt = payload.created_at || new Date().toISOString();

  // 1) client's copy
  const m = intakeConfirmEmail(d);
  const mail = await brevo("/smtp/email", { sender, replyTo: sender, to: [{ email: d.email, name: d.name || undefined }], subject: m.subject, htmlContent: m.html, tags: ["onboarding-confirm"] });
  if (!mail.ok) console.error("Brevo onboarding email failed", mail.status, mail.text);

  // 2) contact record
  const contact = await upsertContact(d.email, {
    FIRSTNAME: d.name.split(/\s+/)[0], COMPANY: d.company, PHONE: d.phone, SOFTWARE: d.software,
    ESTIMATES_PER_MONTH: n(d.estimates_per_month, NaN), HOURS_TO_SUBMIT: n(d.hours_to_submit, NaN),
    CLOSE_RATE: n(d.close_rate, NaN), GROSS_MARGIN: n(d.gross_margin, NaN),
    CLIENT_STAGE: "Intake received", AGREEMENT_SIGNED: `v${AGREEMENT_VERSION} by ${d.signature_name}, ${d.signature_title}, ${signedAt}`,
    BOOTCAMP_REQUEST: [d.bootcamp_choice_1, d.bootcamp_choice_2].filter(Boolean).join(" or "),
  }, getListIds("BREVO_CLIENT_LIST_ID"), NUM_ATTRS);

  // 3) EDIFY's copy, including the signature record
  if (process.env.NOTIFY_EMAIL) {
    const note = await brevo("/smtp/email", {
      sender, to: [{ email: process.env.NOTIFY_EMAIL }], replyTo: { email: d.email, name: d.name || undefined },
      subject: `Onboarding in: ${d.company || d.email}. Confirm bootcamp dates within 1 business day`,
      htmlContent: `<p>Client copy: ${mail.ok ? "sent" : "FAILED, send manually"}. Contact updated: ${contact.ok ? "yes" : "NO"}.</p>
<p><b>To do:</b> confirm bootcamp dates, open the jobs folder, check the $1,500 balance invoice was paid (Stripe sent it at checkout), order the Disto.</p>
${rowsTable({
  "Signed": `Client Services Agreement v${AGREEMENT_VERSION}, agreed checkbox: ${d.agree || "NO"}`,
  "Signature": `${d.signature_name}, ${d.signature_title}`, "Signed at (UTC)": signedAt, "Signer IP": d.ip || "(not recorded)", "Browser": d.user_agent || "", "Stripe session": d.stripe_session || "(none)",
  Company: d.company, Name: d.name, Email: d.email, Phone: d.phone, "Office address": d.office_address,
  Estimators: d.estimators, "Project manager": d.project_manager,
  "Estimates/month": d.estimates_per_month, "Hours to send": d.hours_to_submit, "Close %": d.close_rate, "Margin %": d.gross_margin, "Estimator $/hr": d.estimator_hourly_cost, "Monthly gross $": d.monthly_gross_profit,
  Software: d.software, Licenses: d.licenses, "Job types": d.job_types, Headache: d.headache,
  "Jobs folder": d.jobs_folder || (d.jobs_later ? "Sending within 7 days" : "(none)"), "PII removed": d.pii_removed || "no",
  "Bootcamp 1st": d.bootcamp_choice_1, "Bootcamp 2nd": d.bootcamp_choice_2, "Time of day": d.bootcamp_time,
})}`,
    });
    if (!note.ok) console.error("Brevo onboarding notify failed", note.status, note.text);
  }
  return { statusCode: 200, body: JSON.stringify({ email: mail.ok, contact: contact.ok }) };
}
