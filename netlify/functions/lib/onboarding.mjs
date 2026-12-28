// Client onboarding emails: the welcome email sent on payment, and the
// confirmation sent when the client submits the onboarding (audit intake) form.
import { esc } from "./brevo.mjs";

export const SITE = "https://edifyconstructionservices.com";
export const AGREEMENT_VERSION = "1.3";
const bookUrl = () => process.env.BOOK_URL || "https://calendly.com/edifyconstructionservices/30min";

export const shell = (inner) => `<div style="font:16px/1.55 Arial,Helvetica,sans-serif;color:#1E2024;max-width:580px">
<div style="background:#1E2024;padding:10px 12px;border-radius:12px 12px 0 0"><img src="https://edifyconstructionservices.com/assets/brand/edify-logo-horizontal-on-dark.png" width="176" height="59" alt="EDIFY Construction Services" style="display:block;border:0"></div>
<div style="border:1px solid #dfe1e5;border-top:0;border-radius:0 0 12px 12px;padding:22px">${inner}
<p style="margin-top:28px">EDIFY<br><span style="color:#5d6169">Edify Construction Services · Better systems. Stronger relationships.</span></p></div></div>`;
export const btn = (href, label) => `<p style="margin:22px 0"><a href="${esc(href)}" style="background:#E3262F;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:10px;display:inline-block">${esc(label)}</a></p>`;

export function welcomeEmail({ name, email, amount, sessionId, portalLink, founding = false }) {
  const first = String(name || "").trim().split(/\s+/)[0];
  const link = portalLink || `${SITE}/portal/`;
  const paid = amount ? `your $${(amount / 100).toLocaleString("en-US")} ${amount < 500000 ? "deposit" : "payment"}` : "your deposit";
  return {
    subject: "You're in. Set up your EDIFY client portal",
    html: shell(`<p>${first ? `${esc(first)},` : "Hi,"}</p>
<p>Welcome to <b>The 30-Day Estimating Transformation</b>. ${founding ? "You're one of our first three founding clients, so there's nothing to pay today" : `We received ${esc(paid)}`}, and we're genuinely excited to build this with you and your team.</p>
<p>Everything happens in your <b>client portal</b>. Tap the button below to choose your password; after that you sign in at ${SITE}/portal/ with your email and password. Inside you'll find three quick tasks:</p>
<ol>
<li><b>Upload your 20 best jobs</b> as .esx files. They set your baseline, and we build up to 25 custom macros from them.</li>
<li><b>Fill in your Key Metric Scorecard</b>: the numbers for those same 20 jobs.</li>
<li><b>Schedule your Day 1</b>: three live virtual training days in a row, one hour a day.</li>
</ol>
${btn(link, "Set up my portal")}
<p style="color:#5d6169;font-size:14px">This link works once, for 7 days. If it expires, tap "First time or forgot password?" at ${SITE}/portal/</p>
<p><b>What happens next</b></p>
<ul>
<li>Your signed client agreement was emailed to you when you signed. A copy is in your portal under Documents.</li>
<li>${founding ? "You pay the $5,000 fee after your 30-day Payback Score shows at least $5,000. If you do the work and it doesn't, you owe nothing. Sections 4 to 6 of your agreement have the details." : "Stripe emails you a separate invoice for the $2,500 balance, due before training Day 1."}</li>
<li>Before Day 1: we build your macros and your personal plan.</li>
<li>Your free Leica DISTO D2G laser ships to you before Day 1.</li>
<li>Days 1 to 3: live virtual training by video call (Quality, Profit, Speed). Then 30 days of practice with weekly video reviews.</li>
</ul>
<p>Questions? Just reply to this email.</p>`),
  };
}

export function inviteEmail({ name, link }) {
  const first = String(name || "").trim().split(/\s+/)[0];
  return {
    subject: "Your EDIFY client portal is ready",
    html: shell(`<p>${first ? `${esc(first)},` : "Hi,"}</p>
<p>Your EDIFY client portal is ready. It's where you upload your jobs, fill in your scorecard, schedule your training, and log your numbers during the 30 days.</p>
${btn(link, "Set my password")}
<p>After that, sign in any time at ${SITE}/portal/ with your email and password.</p>
<p style="color:#5d6169;font-size:14px">This link works once, for 7 days. If it expires, tap "First time or forgot password?" on the sign-in page.</p>`),
  };
}

export function resetEmail({ link, admin = false }) {
  return {
    subject: admin ? "Set your EDIFY admin password" : "Set your EDIFY portal password",
    html: shell(`<p>Tap the button to choose a new password${admin ? " for the EDIFY admin view" : " for your EDIFY client portal"}. You'll be signed in right after.</p>
${btn(link, "Choose my password")}
<p style="color:#5d6169;font-size:14px">The link works once. Didn't ask for this? You can ignore this email; your password stays the same.</p>`),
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
<p>To get ready for bootcamp Day 1, have each estimator join the video call from a computer with Xactimate open and one recent job they found hard to write.</p>
<p>Questions? Just reply to this email.</p>`),
  };
}
