// Buying and managing Second Chair by itself, served at /api/chair/*.
//   GET  status   is it for sale yet?
//   POST signup   save the form, answer with a Stripe Checkout link
//   POST billing  (signed in, owner only) a link to change the card or cancel
// Netlify env: CHAIR_OPEN=1 opens it, and only once everything in lib/chair.mjs missing() is there.
import { store } from "./lib/store.mjs";
import { newId, normEmail, clientForEmail } from "./lib/clients.mjs";
import { whoIs } from "./lib/sessions.mjs";
import { SEATS } from "./lib/seats.mjs";
import { CHAIR, missing, checkout, billing, subscribed, planFor, firstCharge } from "./lib/chair.mjs";
import { SITE } from "./lib/onboarding.mjs";

export const config = { path: "/api/chair/*" };
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (m, status = 400) => json({ error: m }, status);
const str = (v, max = 160) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// The price and first charge date for one company, as the page shows them.
const deal = (c) => ({ base: planFor(c).cents / 100, starts: firstCharge(c) });

export default async (req, context) => {
  const url = new URL(req.url), route = url.pathname.replace(/^\/api\/chair\/?/, "").replace(/\/$/, "");
  const origin = /(^|\.)edifyconstructionservices\.com$|\.netlify\.app$|^localhost$/.test(url.hostname) ? url.origin : SITE;
  if (route === "status" && req.method === "GET") { const who = await whoIs(req), c = who && (await clientForEmail(who.email)); return json({ open: !missing().length, terms: CHAIR.terms, ...deal(c) }); }
  if (req.method !== "POST" || req.headers.get("x-edify") !== "1") return err("Bad request");
  let b = {}; try { b = (await req.json()) || {}; } catch {}

  if (route === "signup") {
    if (missing().length) { console.error("Second Chair isn't open. Missing:", missing().join(", ")); return err("Second Chair isn't open for sign-ups yet.", 503); }
    if (b.website) return err("Bad request"); // honeypot
    const f = { name: str(b.name, 120), company: str(b.company), email: normEmail(str(b.email, 200)), phone: str(b.phone, 40), seats: Math.round(Number(b.seats)) || SEATS.included };
    if (!f.name) return err("Add your name."); if (!f.company) return err("Add your company."); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return err("That email doesn't look right.");
    if (f.seats < SEATS.included || f.seats > SEATS.most) return err(`Pick ${SEATS.included} to ${SEATS.most} seats. For more, message us.`);
    if (b.agree !== true) return err("Check the box about the terms first."); if (b.terms !== CHAIR.terms) return err("The terms changed while this page was open. Reload it and try again.");
    const had = await clientForEmail(f.email); // a teammate's email would put this plan on someone else's company
    if (had && had.email !== f.email) return err("That email is already on a company's team. Use the owner's email, or a different one.", 409);
    if (subscribed(had)) return err("That email already has Second Chair. Sign in instead.", 409);
    // What they ticked has to be what they'll pay. The price goes by the email typed, so the page may have shown the other one.
    const d = deal(had); if (Number(b.base) !== d.base || (Number(b.starts) || null) !== d.starts) return json({ error: `For that email it's $${d.base} a month. Check the total and the date above, then tick the box again.`, ...d }, 409);
    const s = { id: newId(16), ...f, terms: { version: CHAIR.terms, at: new Date().toISOString(), ip: context?.ip || req.headers.get("x-nf-client-connection-ip") || "" } };
    await store().setJSON(`chairsignups/${s.id}`, s);
    try { return json({ go: await checkout(s, origin, planFor(had), d.starts) }); } catch (e) { console.error("Second Chair checkout", e.message); return err("The payment page didn't open. You haven't been charged. Try again in a minute.", 502); }
  }
  if (route === "billing") {
    const who = await whoIs(req);
    if (!who) return err("Please sign in.", 401);
    const c = await clientForEmail(who.email); if (!c?.chair?.customer) return err("There's no monthly plan on this account.", 404);
    if (who.email !== c.email) return err("Only the owner's sign-in can change the plan.", 403);
    try { return json({ go: await billing(c, origin) }); } catch (e) { console.error("Second Chair billing", e.message); return err("The billing page didn't open. Try again in a minute.", 502); }
  }
  return err("Not found", 404);
};
