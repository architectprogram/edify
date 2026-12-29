// Client onboarding emails: the welcome email sent on payment, and the
// confirmation sent when the client submits the onboarding (audit intake) form.
import { esc } from "./brevo.mjs";

export const SITE = "https://edifyconstructionservices.com";
export const PROGRAM = "The Two-Hour Estimate";
export const AGREEMENT_VERSION = "1.5";
const bookUrl = () => process.env.BOOK_URL || "https://calendly.com/edifyconstructionservices/30min";

export const shell = (inner) => `<div style="font:16px/1.55 Arial,Helvetica,sans-serif;color:#1E2024;max-width:580px">
<div style="background:#1E2024;padding:10px 12px;border-radius:12px 12px 0 0"><img src="https://edifyconstructionservices.com/assets/brand/edify-logo-horizontal-on-dark.png" width="176" height="59" alt="EDIFY Construction Services" style="display:block;border:0"></div>
<div style="border:1px solid #dfe1e5;border-top:0;border-radius:0 0 12px 12px;padding:22px">${inner}
<p style="margin-top:28px">EDIFY<br><span style="color:#5d6169">Edify Construction Services · Better systems. Stronger relationships.</span></p></div></div>`;
export const btn = (href, label) => `<p style="margin:22px 0"><a href="${esc(href)}" style="background:#E3262F;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:10px;display:inline-block">${esc(label)}</a></p>`;

const hello = (name) => { const first = String(name || "").trim().split(/\s+/)[0]; return `<p>${first ? `${esc(first)},` : "Hi,"}</p>`; };
const small = (t) => `<p style="color:#5d6169;font-size:14px">${t}</p>`;
const TASKS = `<ol>
<li><b>Upload your 20 best estimates</b> as .esx files. In your own Xactimate, make a copy of each one, take out the homeowner and claim info, then export the copy. They set your baseline, and we build your macros from them.</li>
<li><b>Fill in your scorecard</b>: the numbers for those same 20 jobs.</li>
<li><b>Record one job walkthrough</b> on your phone, talking the work out loud, so Second Chair learns your words. Ask everyone there before you record.</li>
</ol>`;

// Everything a new client needs, in one email: the agreement, the 50% deposit and their portal.
export function packetEmail({ name, signUrl, payUrl, portalLink, newPassword = true, signed = false, paid = false }) {
  const step = (n, title, text, href, label) => `<p style="margin:26px 0 4px;font-size:18px"><b>${n}. ${title}</b></p><p style="margin:0">${text}</p>${btn(href, label)}`;
  const steps = [];
  if (!signed) steps.push(["Sign your agreement", "Read it and sign online. It takes about five minutes.", signUrl, "Read and sign"]);
  if (!paid) steps.push(["Pay your 50% deposit", `$1,250 at secure Stripe checkout${signed ? "" : ", right after you sign"}. The other $1,250 is due when we finish.`, payUrl, "Pay my $1,250 deposit"]);
  steps.push(["Set up your portal", `${newPassword ? "Choose your password and you're in." : "Sign in with your email and password."} Your first two tasks are inside: your 20 best estimates and your scorecard.`, portalLink, newPassword ? "Set up my portal" : "Open my portal"]);
  return {
    subject: `Welcome to ${PROGRAM}: everything you need to start`,
    html: shell(`${hello(name)}
<p>We're glad you're in. Here's everything you need for <b>${PROGRAM}</b>, in one place.</p>
${steps.map((x, i) => step(i + 1, ...x)).join("")}
<p>Once your estimates and scorecard are in, we start building. We aim to have your macros and your training ready seven days later.</p>
${newPassword ? small(`The portal link works once, for 7 days. If it expires, tap "First time or forgot password?" at ${SITE}/portal/`) : ""}
<p>Questions? Just reply to this email.</p>`),
  };
}

export function welcomeEmail({ name, amount, portalLink, newPassword = true }) {
  const link = portalLink || `${SITE}/portal/`;
  const paid = amount ? `your $${(amount / 100).toLocaleString("en-US")} ${amount < 250000 ? "deposit" : "payment"}` : "your deposit";
  return {
    subject: "You're in. Here's what we need from you",
    html: shell(`${hello(name)}
<p>Welcome to <b>${PROGRAM}</b>. We received ${esc(paid)}, and we're genuinely excited to build this with you and your team.</p>
<p>Everything happens in your <b>client portal</b>. ${newPassword ? `Tap the button below to choose your password. After that you sign in at ${SITE}/portal/ with your email and password.` : "Sign in with your email and password."} Three tasks are waiting:</p>
${TASKS}
${btn(link, newPassword ? "Set up my portal" : "Open my portal")}
${newPassword ? small(`This link works once, for 7 days. If it expires, tap "First time or forgot password?" at ${SITE}/portal/`) : ""}
<p><b>What happens next</b></p>
<ul>
<li>Once your estimates and scorecard are in, we start building your macros and your three training days. We aim to be ready seven days later, and your portal shows you which day we're on.</li>
<li>Then you pick your Day 1: three live virtual training days in a row, one hour a day (Quality, Profit, Speed).</li>
<li>Second Chair, our AI partner for estimators, is yours from Day 1 through Day 30, already tuned to your macros. It ends by itself. Keeping it is $299 a month, only if you choose to.</li>
<li>Your free Leica DISTO D2G laser ships to you before Day 1.</li>
<li>For 30 days you practice with weekly video reviews.</li>
<li>Your signed agreement was emailed to you when you signed, and it's in your portal. The $1,250 balance is due on completion, after your Final Review.</li>
</ul>
<p>Questions? Just reply to this email.</p>`),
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
