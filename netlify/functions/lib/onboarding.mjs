// Client onboarding emails: the welcome email sent on payment, and the
// confirmation sent when the client submits the onboarding (audit intake) form.
import { esc } from "./brevo.mjs";

export const SITE = "https://edifyconstructionservices.com";
export const AGREEMENT_VERSION = "1.0";
const bookUrl = () => process.env.BOOK_URL || "https://calendly.com/edifyconstructionservices/30min";

const shell = (inner) => `<div style="font:16px/1.55 Arial,Helvetica,sans-serif;color:#1E2024;max-width:580px">
<div style="background:#1E2024;padding:18px 22px;border-radius:12px 12px 0 0"><span style="display:inline-block;background:#E3262F;color:#fff;font-weight:700;border-radius:6px;padding:2px 9px;margin-right:8px">E</span><b style="color:#fff;font-size:18px;letter-spacing:.04em">EDIFY</b></div>
<div style="border:1px solid #dfe1e5;border-top:0;border-radius:0 0 12px 12px;padding:22px">${inner}
<p style="margin-top:28px">EDIFY<br><span style="color:#5d6169">Edify Construction Services · Better systems. Stronger relationships.</span></p></div></div>`;
const btn = (href, label) => `<p style="margin:22px 0"><a href="${esc(href)}" style="background:#E3262F;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:10px;display:inline-block">${esc(label)}</a></p>`;

export function welcomeEmail({ name, email, amount, sessionId }) {
  const first = String(name || "").trim().split(/\s+/)[0];
  const q = new URLSearchParams({ email: email || "", name: name || "" });
  if (sessionId) q.set("session_id", sessionId);
  const link = `${SITE}/welcome/?${q}`;
  const paid = amount ? `your $${(amount / 100).toLocaleString("en-US")} ${amount < 300000 ? "deposit" : "payment"}` : "your deposit";
  return {
    subject: "You're in. Start your Pre-30-Day Audit",
    html: shell(`<p>${first ? `${esc(first)},` : "Hi,"}</p>
<p>Welcome to <b>The 30-Day Estimating Transformation</b>. We received ${esc(paid)}, and your Pre-30-Day Audit starts the moment you finish step 1.</p>
<p><b>Your next 3 steps (about 15 minutes total):</b></p>
<ol>
<li><b>Fill in the audit form</b>: your team, your baseline numbers, your bootcamp dates, and your signature on the agreement.</li>
<li><b>Send your last 25 jobs</b> (estimate plus the approved version) with homeowner info removed. Drop a shared folder link in the form.</li>
<li><b>Book your 30-minute audit call</b>: <a href="${esc(bookUrl())}">${esc(bookUrl())}</a></li>
</ol>
${btn(link, "Start my audit")}
<p><b>What happens next</b></p>
<ul>
<li>Within 1 business day of your form: we confirm your 3 bootcamp dates.</li>
<li>Before bootcamp: we build up to 25 custom macros from your jobs.</li>
<li>Today: Stripe emails you a separate invoice for the $1,500 balance, due in 14 days (and before bootcamp Day 1).</li>
<li>Bootcamp Day 1: your Leica Disto D2 is handed over.</li>
<li>Days 4 to 30: weekly end-of-week check-ins on your Time, Quality and Profit numbers.</li>
</ul>
<p>Your agreement is here: <a href="${SITE}/legal/agreement/">Client Services Agreement</a>. You can cancel for a full refund within 3 business days of purchase.</p>
<p>Questions? Just reply to this email.</p>`),
  };
}

export function intakeConfirmEmail(d) {
  const first = String(d.name || "").trim().split(/\s+/)[0];
  const jobs = d.jobs_folder ? `Received your folder link. We'll confirm we can open it.` : `Please send your last 25 jobs within 7 days. Reply to this email with a shared folder link.`;
  return {
    subject: "Audit started: here's your copy",
    html: shell(`<p>${first ? `${esc(first)},` : "Hi,"}</p>
<p>Your Pre-30-Day Audit has started. Here's where things stand:</p>
<ul>
<li><b>Agreement:</b> signed by ${esc(d.signature_name)} (${esc(d.signature_title)}) for ${esc(d.company)}, version ${AGREEMENT_VERSION}. <a href="${SITE}/legal/agreement/">Read it any time</a>.</li>
<li><b>Past jobs:</b> ${esc(jobs)}</li>
<li><b>Bootcamp:</b> you asked for ${esc(d.bootcamp_choice_1)}${d.bootcamp_choice_2 ? ` or ${esc(d.bootcamp_choice_2)}` : ""} (${esc(d.bootcamp_time)}). We'll confirm within 1 business day.</li>
</ul>
<p>If you haven't yet, book your 30-minute audit call:</p>
${btn(bookUrl(), "Book my audit call")}
<p>To get ready for bootcamp Day 1, have each estimator bring their laptop with Xactimate open and one recent job they found hard to write.</p>
<p>Questions? Just reply to this email.</p>`),
  };
}
