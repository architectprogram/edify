// EDIFY Open Wall API (Netlify Functions v2), served at /api/open/*. Rules live in site/open/core.js and service.js.
// Contractors use their portal sign-in. Homeowners use an unguessable link.
import crypto from "node:crypto";
import { store } from "./lib/store.mjs";
import { verifyToken, readCookie, isAdminEmail } from "./lib/portal-auth.mjs";
import { clientIdForEmail, getClient } from "./lib/clients.mjs";
import { makeOpen, OpenError } from "../../site/open/service.js";

export const config = { path: "/api/open/*" };
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (m, s = 400) => json({ error: m }, s);
const rand = (n) => { let s = ""; while (s.length < n) s += crypto.randomBytes(n * 2).toString("base64url").replace(/[-_]/g, ""); return s.slice(0, n); };

export default async (req) => {
  const url = new URL(req.url), route = url.pathname.replace(/^\/api\/open\/?/, "").replace(/\/$/, ""), post = req.method === "POST";
  if (!process.env.PORTAL_SECRET) return err("Not configured yet (PORTAL_SECRET).", 500);
  if (!post && req.method !== "GET") return err("Bad request", 405);
  if (post && req.headers.get("x-edify") !== "1") return err("Bad request");
  const open = makeOpen({ store: store(), rand });
  try {
    const body = post ? (await req.json().catch(() => null)) || {} : {};
    const m = route.match(/^menu\/(\w+)$/);
    if (m) return json(post ? await open.choose(m[1], body) : await open.menu(m[1]));

    const who = verifyToken(readCookie(req), "session");
    if (!who) return err("Please sign in.", 401);
    const admin = who.role === "admin" && isAdminEmail(who.email);
    if (route === "admin" && !post) return admin ? json(await open.admin()) : err("Not allowed.", 403);
    const asked = admin && url.searchParams.get("client");
    const c = asked ? (await getClient(asked))?.id : await clientIdForEmail(who.email);
    if (!c) return err(admin ? "Pick a client." : "We couldn't find your account.", 404);
    if (route === "me" && !post) return json(await open.me(c));
    if (post && ["prices", "create", "save", "send", "signed", "collected", "cancel"].includes(route)) return json(await open[route](c, body));
    return err("Not found", 404);
  } catch (e) {
    if (e instanceof OpenError) return err(e.message, e.status);
    console.error("open-api", e); return err("Something went wrong. Please try again.", 500);
  }
};
