// EDIFY Clock API (Netlify Functions v2), served at /api/clock/*. Rules live in site/clock/core.js and service.js.
// Contractors use their portal sign-in. Homeowners and adjusters use an unguessable link. Records and badges are public.
import crypto from "node:crypto";
import { store } from "./lib/store.mjs";
import { verifyToken, readCookie, isAdminEmail } from "./lib/portal-auth.mjs";
import { clientIdForEmail, getClient } from "./lib/clients.mjs";
import { makeClock, ClockError } from "../../site/clock/service.js";
import { badgeSvg } from "../../site/clock/core.js";

export const config = { path: "/api/clock/*" };
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (m, s = 400) => json({ error: m }, s);
const rand = (n) => { let s = ""; while (s.length < n) s += crypto.randomBytes(n * 2).toString("base64url").replace(/[-_]/g, ""); return s.slice(0, n); };
let clockNow = () => Date.now();
export const setNow = (f) => { clockNow = f; }; // tests only
// Keyed hash of the connection, so a contractor confirming their own job can be spotted without keeping anyone's IP.
const device = (ip) => (ip ? crypto.createHmac("sha256", process.env.PORTAL_SECRET).update("clock:" + ip).digest("base64url").slice(0, 16) : "");

export default async (req, ctx = {}) => {
  const url = new URL(req.url), route = url.pathname.replace(/^\/api\/clock\/?/, "").replace(/\/$/, ""), post = req.method === "POST";
  if (!process.env.PORTAL_SECRET) return err("Not configured yet (PORTAL_SECRET).", 500);
  if (!post && req.method !== "GET") return err("Bad request", 405);
  if (post && req.headers.get("x-edify") !== "1") return err("Bad request");
  const clock = makeClock({ store: store(), now: () => clockNow(), rand });
  try {
    const body = post ? await req.json().catch(() => ({})) : {};
    let m;
    if ((m = route.match(/^badge\/([a-z0-9-]+)\.svg$/)) && !post) {
      const r = await clock.publicRecord(m[1]);
      return new Response(badgeSvg(r?.name, r?.record), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=900", "content-security-policy": "default-src 'none'", "x-content-type-options": "nosniff" } });
    }
    if ((m = route.match(/^record\/([a-z0-9-]+)$/)) && !post) { const r = await clock.publicRecord(m[1]); return r ? json(r) : err("No public record at this address.", 404); }
    if ((m = route.match(/^home\/(\w+)$/))) return json(post ? await clock.homeConfirm(m[1], body, device(ctx.ip)) : await clock.homeView(m[1]));
    if ((m = route.match(/^adjuster\/(\w+)$/))) return json(post ? await clock.adjAct(m[1], body, device(ctx.ip)) : await clock.adjView(m[1]));

    const who = verifyToken(readCookie(req), "session");
    if (!who) return err("Please sign in.", 401);
    const admin = who.role === "admin" && isAdminEmail(who.email);
    if (route === "admin" && !post) return admin ? json(await clock.admin()) : err("Not allowed.", 403);
    const asked = admin && url.searchParams.get("client");
    const c = asked ? (await getClient(asked))?.id : await clientIdForEmail(who.email);
    if (!c) return err(admin ? "Pick a client." : "We couldn't find your account.", 404);
    if (route === "me" && !post) return json(await clock.home(c));
    if (post && route === "start") return json(await clock.start(c, who.email, body));
    if (post && route === "sent") return json(await clock.sent(c, body, device(ctx.ip)));
    if (post && ["save", "stop", "answer", "outcome", "publish"].includes(route)) return json(await clock[route](c, body));
    return err("Not found", 404);
  } catch (e) {
    if (e instanceof ClockError) return err(e.message, e.status);
    console.error("clock-api", e); return err("Something went wrong. Please try again.", 500);
  }
};
