// Who is signed in, and on what. sessions/<email> = { on: [{ id, at, seen, ua }] }, newest last.
// A signed cookie alone isn't enough: its device has to still be on this list. Taking it off the list signs that device out on its next click.
import { edit, store } from "./store.mjs";
import { newId, normEmail } from "./clients.mjs";
import { signToken, verifyToken, readCookie, SESSION_DAYS } from "./portal-auth.mjs";

export const DEVICES = 3; // one person's computer, phone and tablet. A fourth signs the oldest out, so one sign-in can't be passed around the office.
const key = (e) => `sessions/${normEmail(e)}`;
const kind = (ua) => (/iPad|Tablet/i.test(ua) ? "Tablet" : /Mobi|iPhone|Android/i.test(ua) ? "Phone" : "Computer");

export async function openSession(email, role, req) {
  let was = null; try { was = req && verifyToken(readCookie(req), "session"); } catch {} // signing in again on the same device takes its old place, not another one
  const id = newId(16), at = new Date().toISOString(), live = Date.now() - SESSION_DAYS * 864e5;
  await edit(key(email), (r) => ({ ...r, on: [...(r?.on || []).filter((x) => Date.parse(x.at) > live && x.id !== was?.s), { id, at, seen: at, ua: kind(req?.headers.get("user-agent") || "") }].slice(-DEVICES) }));
  return signToken({ email, role, purpose: "session", ttlSeconds: SESSION_DAYS * 86400, s: id });
}
export async function whoIs(req) {
  let who = null; try { who = verifyToken(readCookie(req), "session"); } catch (e) { console.error(e.message); }
  if (!who) return null;
  if (!who.s) return process.env.PORTAL_LOCAL_STORE === "1" ? who : null; // tests can skip the sign-in. A real site never can.
  const mine = (await sessionsOf(who.email)).find((x) => x.id === who.s); if (!mine) return null;
  if (Date.now() - Date.parse(mine.seen) > 10 * 60e3) await edit(key(who.email), (r) => { const x = r?.on.find((y) => y.id === who.s); if (!x) return null; x.seen = new Date().toISOString(); return r; });
  return who;
}
export const sessionsOf = async (email) => (await store().get(key(email), { type: "json" }))?.on || [];
export const closeAll = (email) => edit(key(email), (r) => r && { ...r, on: [] });
export async function closeSession(req) {
  let who = null; try { who = verifyToken(readCookie(req), "session"); } catch {}
  if (who?.s) await edit(key(who.email), (r) => r && { ...r, on: r.on.filter((x) => x.id !== who.s) });
}
