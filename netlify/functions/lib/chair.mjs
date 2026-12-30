// Second Chair sold by the month: who is subscribed, and whether it's on.
// Stripe is the truth. Every webhook makes us ask Stripe for the subscription as it stands now, so late or repeated events can't leave someone on or off by mistake.
// chairsignups/<id> = one filled-in sign-up form. chairsubs/<subscription id> = { client }.
import { store } from "./store.mjs";
import { createClient, getClient, saveClient, clientForEmail } from "./clients.mjs";
import { brevo, sender, esc, rowsTable, brevoReason } from "./brevo.mjs";
import { shell, btn, SITE } from "./onboarding.mjs";
import { aiReady } from "./desk/ai.mjs";
import { stripe } from "./stripe-balance.mjs";
import { SEATS } from "./seats.mjs";

// $499 a month, or $299 for a company that went through the estimating program. Seats after the third cost the same for both.
export const CHAIR = { lookup: "second_chair_monthly", cents: 49900, program: { lookup: "second_chair_program", cents: 29900 }, seatLookup: "second_chair_seat", seatCents: 10000, graceDays: 7, terms: "draft-4" };
// EDIFY's owner hasn't approved the terms yet. While this is true nobody can be charged, whatever the settings say.
export const TERMS_DRAFT = true;
const MARK = "second-chair";
const day = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
const iso = (s) => (s ? new Date(s * 1000).toISOString() : null);
export const isDraft = () => TERMS_DRAFT && !(process.env.CHAIR_TEST_TERMS === "1" && process.env.PORTAL_LOCAL_STORE === "1");

// Everything that has to be in place before the buy button works. The answer names what's missing, never a value.
export function missing() {
  const out = []; if (process.env.CHAIR_OPEN !== "1") out.push("CHAIR_OPEN"); if (isDraft()) out.push("approved terms");
  for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "PORTAL_SECRET", "BREVO_API_KEY", "SENDER_EMAIL"]) if (!process.env[k]) out.push(k);
  if (!aiReady()) out.push("ANTHROPIC_API_KEY"); return out;
}
// Someone who only has Second Chair, with none of the 30-day program around it.
export const chairOnly = (c) => (!!c?.chair || !!c?.byHand) && !c.deposit?.paid && c.agreement?.status !== "signed";
export const planFor = (c) => (c?.deposit?.paid ? CHAIR.program : { lookup: CHAIR.lookup, cents: CHAIR.cents });
// Second Chair is part of the program's 30 days, so signing up early never bills those days: the first charge is the morning after Day 30.
// Seconds since 1970, or null to charge today. Stripe won't take a start less than 48 hours out.
export function firstCharge(c, now = Date.now()) { const u = c?.desk?.on && c.desk.plan === "program" && Date.parse(c.desk.until), at = u && u + 36 * 36e5; return at && at - now > 49 * 36e5 ? at / 1000 : null; }
// What this company pays before extra seats: what their subscription says, or what they would be offered.
export const baseOf = (c) => c?.chair?.base || planFor(c).cents;
const LIVE = ["active", "trialing", "past_due"];
export const subscribed = (c) => LIVE.includes(c?.chair?.status);

async function price(lookup, cents) {
  const p = (await stripe("GET", `/prices?lookup_keys[]=${lookup}&active=true`)).data?.[0];
  if (!p) throw new Error(`no active price with lookup_key ${lookup}`);
  // A price that doesn't match what the page says must never be charged.
  if (p.unit_amount !== cents || p.currency !== "usd" || p.recurring?.interval !== "month" || (p.recurring.interval_count || 1) !== 1) throw new Error(`the Stripe price ${lookup} isn't $${cents / 100} a month`);
  return p;
}
export async function checkout(signup, origin, plan = planFor(null), start = null) {
  const more = signup.seats - SEATS.included, base = await price(plan.lookup, plan.cents), seat = more > 0 ? await price(CHAIR.seatLookup, CHAIR.seatCents) : null, meta = { product: MARK, signup: signup.id };
  const s = await stripe("POST", "/checkout/sessions", { mode: "subscription", payment_method_types: ["card"], line_items: [{ price: base.id, quantity: 1 }, ...(seat ? [{ price: seat.id, quantity: more }] : [])], customer_email: signup.email, client_reference_id: `chair_${signup.id}`, metadata: meta, subscription_data: { metadata: meta, ...(start ? { trial_end: start } : {}) }, ...(process.env.STRIPE_AUTOMATIC_TAX === "on" ? { automatic_tax: { enabled: true } } : {}), success_url: `${origin}/second-chair/?welcome=1`, cancel_url: `${origin}/second-chair/#start` }, `chair-${signup.id}`);
  return s.url;
}
export const billing = async (c, origin) => (await stripe("POST", "/billing_portal/sessions", { customer: c.chair.customer, return_url: `${origin}/portal/desk/#setup` })).url;

const seatItem = (sub) => sub.items?.data?.find((i) => i.price?.lookup_key === CHAIR.seatLookup);
const baseIn = (sub) => [CHAIR.program, CHAIR].find((x) => sub.items?.data?.some((i) => i.price?.lookup_key === x.lookup))?.cents;
export const seatsIn = (sub) => SEATS.included + (seatItem(sub)?.quantity || 0);
// Changes how many seats a company pays for. More: the card is charged now for the rest of this month, and if it's declined nothing changes. Fewer: the next bill is lower.
export async function setSeats(c, n) {
  const sub = await stripe("GET", `/subscriptions/${encodeURIComponent(c.chair.subscription)}`), it = seatItem(sub), more = n - SEATS.included, up = n > seatsIn(sub);
  if (n === seatsIn(sub)) return applySub(c, sub);
  const item = it ? (more > 0 ? { id: it.id, quantity: more } : { id: it.id, deleted: true }) : { price: (await price(CHAIR.seatLookup, CHAIR.seatCents)).id, quantity: more };
  return applySub(c, await stripe("POST", `/subscriptions/${encodeURIComponent(sub.id)}`, { items: [item], ...(up ? { proration_behavior: "always_invoice", payment_behavior: "error_if_incomplete" } : { proration_behavior: "none" }) }));
}

// What a subscription's status means for the screen. Pure, so it can be tested without Stripe.
export function applySub(c, sub, now = Date.now()) {
  const was = c.chair || {}, end = sub.current_period_end || sub.items?.data?.[0]?.current_period_end, late = sub.status === "past_due";
  c.chair = { ...was, base: baseIn(sub) || baseOf(c), seats: seatsIn(sub), customer: typeof sub.customer === "string" ? sub.customer : sub.customer?.id, subscription: sub.id, status: sub.status, paidThrough: iso(end), ending: !!(sub.cancel_at_period_end || sub.cancel_at), endsAt: iso(sub.cancel_at) || (sub.cancel_at_period_end ? iso(end) : null), lateSince: late ? was.lateSince || new Date(now).toISOString() : null };
  if (["incomplete"].includes(sub.status)) return c; // first payment not finished: nothing changes yet
  // What they had before they subscribed (the 30 days, say) comes back if they stop paying while it still has time on it.
  if (!subscribed({ chair: was }) && c.desk?.on && !c.desk.chair) c.chair.before = { ...c.desk };
  const held = !!c.desk?.held; // EDIFY turned this one off by hand
  if (LIVE.includes(sub.status)) c.desk = { on: !held, held, plan: "monthly", chair: true, until: late ? day(Date.parse(c.chair.lateSince) + CHAIR.graceDays * 864e5) : null, setAt: new Date(now).toISOString() };
  else { const b = c.chair.before, good = b?.on && (!b.until || b.until >= day(now)); c.desk = good ? b : { on: false, held, plan: "monthly", chair: true, until: null, setAt: new Date(now).toISOString() }; delete c.chair.before; }
  return c;
}

export const mail = async (to, subject, html, tag) => { const r = await brevo("/smtp/email", { sender: sender(), replyTo: sender(), to: [{ email: to }], subject, htmlContent: html, tags: [tag] }); if (!r.ok) console.error("Second Chair mail failed", tag, brevoReason(r)); return r.ok; };
const tellUs = (subject, html) => (process.env.NOTIFY_EMAIL ? mail(process.env.NOTIFY_EMAIL, subject, html, "chair-edify") : Promise.resolve(true));
const monthly = (c) => baseOf(c) / 100 + Math.max(0, (c.chair?.seats || SEATS.included) - SEATS.included) * (CHAIR.seatCents / 100);
const nice = (v) => new Date(v).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const hi = (c) => { const f = String(c.name || "").trim().split(/\s+/)[0]; return `<p>${f ? esc(f) + "," : "Hi,"}</p>`; };
export const welcomeMail = (c, link) => ({ subject: "Your seat's ready. Set up Second Chair", html: shell(`${hi(c)}
<p>You're in. Pick a password and Second Chair opens on your company. It takes about two minutes to get to know you, then you can walk your first job.</p>
${btn(link, "Open Second Chair")}
<p>Start with <b>Money</b>. Three numbers from last year's books and it checks every price you put out.</p>
<p><b>Your plan:</b> $${monthly(c)} a month for ${c.chair?.seats || SEATS.included} seats, plus any tax, charged to your card every month until you cancel. ${c.chair?.paidThrough ? `The next charge is ${nice(c.chair.paidThrough)}. ` : ""}To cancel or change your card, open <b>Your way</b>, then <b>Your plan</b>. You keep it through the month you've paid for.</p>
<p style="color:#5d6169;font-size:14px">The button works once, for 7 days. After that, tap "First time or forgot password?" at ${SITE}/portal/. Questions? Just reply.</p>`) });
const lateMail = (c) => ({ subject: "Your card didn't go through", html: shell(`${hi(c)}
<p>This month's payment for Second Chair didn't go through. It stays on through <b>${nice(c.desk.until)}</b> while you sort it out, and your jobs are safe either way.</p>
${btn(`${SITE}/portal/desk/#setup`, "Update my card")}
<p>Open <b>Your plan</b> there. If you already fixed it, you're all set.</p>`) });
const goneMail = (c) => ({ subject: "Second Chair is off", html: shell(`${hi(c)}
<p>Your Second Chair plan has ended and you won't be charged again. Your jobs are saved in case you come back. If you'd rather we delete them, reply and we will.</p>
<p>If something didn't work the way you needed, I'd like to hear it. Just reply.</p>`) });

// Brings one subscription up to date and tells people what changed. Safe to run any number of times.
// first: a finished checkout. Only that opens an account, because Stripe sends several events at the same moment and two of them could each make one.
export async function sync(subId, { link, first = false } = {}) {
  const sub = await stripe("GET", `/subscriptions/${encodeURIComponent(subId)}`);
  if (sub.metadata?.product !== MARK) return { skipped: "not second chair" };
  const seen = await store().get(`chairsubs/${sub.id}`, { type: "json" }), signup = await store().get(`chairsignups/${sub.metadata.signup}`, { type: "json" });
  let c = seen ? await getClient(seen.client) : null;
  if (!c) {
    if (!first) return { skipped: "waiting for checkout" };
    if (!signup) throw new Error("no sign-up on file for this subscription");
    if (!LIVE.includes(sub.status)) return { skipped: "never started" };
    const had = await clientForEmail(signup.email);
    c = had || (await createClient({ email: signup.email, name: signup.name, company: signup.company, phone: signup.phone })).client;
  }
  // A second subscription for the same company: leave the first one alone and have a person sort it out.
  if (c.chair?.subscription && c.chair.subscription !== sub.id && subscribed(c)) {
    if (LIVE.includes(sub.status) && !seen?.told) { await tellUs(`Second Chair: ${c.company || c.email} is paying twice`, rowsTable({ Company: c.company, Email: c.email, "First subscription": c.chair.subscription, "Second subscription": sub.id })); await store().setJSON(`chairsubs/${sub.id}`, { client: c.id, told: true }); }
    return { skipped: "already subscribed" };
  }
  if (c.chair?.subscription && c.chair.subscription !== sub.id && !LIVE.includes(sub.status)) return { skipped: "an old subscription" };
  const was = c.chair?.subscription === sub.id ? { ...c.chair } : {};
  if (c.chair?.subscription !== sub.id) c.chair = { terms: signup?.terms || null, told: {} };
  applySub(c, sub); c.chair.told ||= {};
  await saveClient(c); await store().setJSON(`chairsubs/${sub.id}`, { client: c.id });
  const T = c.chair.told, note = async (k, on, who) => { if (!on) { delete T[k]; return; } if (!T[k] && (await who())) T[k] = new Date().toISOString(); };
  let ok = true;
  if (subscribed(c) && !T.welcome) { const w = welcomeMail(c, link ? await link(c.email) : `${SITE}/portal/`); if (await mail(c.email, w.subject, w.html, "chair-welcome")) T.welcome = new Date().toISOString(); else ok = false; }
  await note("new", subscribed(c), () => tellUs(`NEW SECOND CHAIR: ${c.company || c.name || c.email}, $${monthly(c)} a month`, `<p>${ok ? "They have their sign-in email." : "Their sign-in email FAILED. Use Copy password link in /portal/admin/ and text it to them."}</p>${rowsTable({ Name: c.name, Company: c.company, Email: c.email, Phone: c.phone, Subscription: sub.id })}`));
  await note("late", c.chair.status === "past_due", async () => { const m = lateMail(c); await tellUs(`Second Chair: ${c.company || c.email}'s card failed`, `<p>It shuts off after ${esc(c.desk.until)} unless they fix it.</p>`); return mail(c.email, m.subject, m.html, "chair-late"); });
  await note("ending", c.chair.ending && subscribed(c), () => tellUs(`Second Chair: ${c.company || c.email} is canceling`, `<p>It ends ${c.chair.endsAt ? esc(nice(c.chair.endsAt)) : "this month"}. A call this week might tell you why.</p>`));
  await note("gone", !subscribed(c) && !!was.subscription, async () => { const m = goneMail(c); await tellUs(`Second Chair: ${c.company || c.email} is off`, `<p>Status in Stripe: ${esc(sub.status)}.</p>`); return mail(c.email, m.subject, m.html, "chair-gone"); });
  const latest = await getClient(c.id); latest.chair = { ...latest.chair, told: T }; await saveClient(latest);
  if (!ok) throw new Error("welcome email failed"); // Stripe tries again, and nobody gets two
  return { client: c.id, status: sub.status };
}

// Which Stripe events are ours. Returns the subscription to look up, or null.
export function subOf(evt) {
  const o = evt.data?.object || {}, id = (v) => (typeof v === "string" ? v : v?.id) || null;
  if (evt.type === "checkout.session.completed") return o.mode === "subscription" ? id(o.subscription) : null;
  if (/^customer\.subscription\.(created|updated|deleted|paused|resumed)$/.test(evt.type)) return o.id;
  if (["invoice.paid", "invoice.payment_failed"].includes(evt.type)) return id(o.subscription) || id(o.parent?.subscription_details?.subscription);
  return null;
}
