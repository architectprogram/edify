// The email a teammate gets when the owner gives them a seat.
import { mail } from "./chair.mjs";
import { esc } from "./brevo.mjs";
import { shell, btn } from "./onboarding.mjs";

export async function invite(to, { from, company, link }) {
  if (process.env.PORTAL_DEV_LINKS === "1") { console.log(`[dev mail] seat for ${to}\n${link}`); return true; }
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) return false;
  const who = esc(from || company || "Your company");
  return mail(to, `${from || company || "Your company"} saved you a seat in Second Chair`, shell(`<p>Hi,</p>
<p>${who} added you to ${from && company ? `${esc(company)}'s` : "the company's"} Second Chair. It's where your team's job walks, scopes, budgets and PM handoffs live. You'll all be working on the same jobs, each with your own sign-in.</p>
${btn(link, "Pick my password")}
<p style="color:#5d6169;font-size:14px">This is your own seat, so don't share it. The button works once, for 7 days.</p>`), "chair-seat");
}
