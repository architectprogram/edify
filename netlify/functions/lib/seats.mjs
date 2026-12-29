// A company's people. c.email is the owner, c.team is everyone else, in the order they were added. emails/<email> says which company a sign-in belongs to.
// Taking someone off removes that pointer and signs their devices out, so their very next click is refused.
import { edit, store } from "./store.mjs";
import { getClient, normEmail } from "./clients.mjs";
import { sessionsOf, closeAll } from "./sessions.mjs";

export const SEATS = { included: 3, most: 25, program: 11 }; // Either monthly price covers three people. During the 30-day program it's the owner and up to ten, as the portal has always allowed.
const no = (message, status = 400) => Object.assign(new Error(message), { status });
const okEmail = (e) => /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(e) && e.length < 200;
const MONTHLY = ["active", "trialing", "past_due"];

// EDIFY can give a company more than it pays for (c.seats). Otherwise it's what they pay for.
export const seatsOf = (c) => Math.max(c.seats || 0, MONTHLY.includes(c.chair?.status) ? c.chair.seats || SEATS.included : c.desk?.plan === "monthly" ? SEATS.included : c.seats || SEATS.program);
export const everyone = (c) => [c.email, ...(c.team || [])];
// The first people in keep their seats if a company has more people than seats.
export const seated = (c, email) => { const i = everyone(c).indexOf(normEmail(email)); return i >= 0 && i < seatsOf(c); };

async function claim(email, id) {
  const r = await edit(`emails/${email}`, (cur) => (cur && cur.id !== id ? false : { id }));
  if (r.id !== id) throw no(`${email} is already on another company's account.`, 409);
}
async function release(email, id) { if ((await store().get(`emails/${email}`, { type: "json" }))?.id === id) await store().delete(`emails/${email}`); await closeAll(email); }

export async function addPerson(id, raw) {
  const email = normEmail(raw); if (!okEmail(email)) throw no("That email doesn't look right.");
  const c = await getClient(id); if (everyone(c).includes(email)) throw no(`${email} already has a seat.`);
  await claim(email, id); let full = false;
  const next = await edit(`clients/${id}`, (cur) => { full = everyone(cur).length >= seatsOf(cur); if (full) return false; if (!cur.team.includes(email)) cur.team.push(email); return cur; });
  if (full) { await release(email, id); throw no(`All ${seatsOf(next)} seats are taken.`, 409); }
  return next;
}
export async function removePerson(id, raw) {
  const email = normEmail(raw), c = await getClient(id); if (email === c.email) throw no("The owner's seat can't be removed. Turn the company off instead."); if (!c.team.includes(email)) throw no("They aren't on this account.", 404);
  await release(email, id); // the door closes first
  return edit(`clients/${id}`, (cur) => ({ ...cur, team: cur.team.filter((e) => e !== email) }));
}
// The program's 30 days: opens on Day 1, last works on Day 30. No Day 1 yet means it's closed. Call it when Day 1 is set, moved or cleared, then save the client.
// A company that pays by the month, or that EDIFY switched by hand to monthly or off, is left alone.
export function programAccess(c, dayOne) {
  if (MONTHLY.includes(c.chair?.status) || c.desk?.held || (c.desk?.on && c.desk.plan === "monthly")) return c;
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(dayOne || "") && !isNaN(Date.parse(dayOne)); if (!ok && !c.desk) return c;
  c.desk = { on: ok, held: false, chair: false, plan: "program", from: ok ? dayOne : null, until: ok ? new Date(Date.parse(dayOne) + 29 * 864e5).toISOString().slice(0, 10) : null, setAt: new Date().toISOString() };
  return c;
}
// The whole list at once, from the portal's account page.
export async function setTeam(id, list) {
  const want = [...new Set(list.map(normEmail).filter(okEmail))]; let c = await getClient(id);
  for (const e of c.team) if (!want.includes(e)) c = await removePerson(id, e);
  for (const e of want) if (!everyone(c).includes(e)) c = await addPerson(id, e);
  return c;
}
export async function peopleOf(c) {
  return Promise.all(everyone(c).map(async (email, i) => {
    const [on, pw] = await Promise.all([sessionsOf(email), store().get(`passwords/${email}`, { type: "json" })]);
    return { email, owner: !i, seat: i < seatsOf(c), ready: !!pw, devices: on.map((x) => x.ua), seen: on.map((x) => x.seen).sort().at(-1) || null };
  }));
}
