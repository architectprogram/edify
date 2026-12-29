// EDIFY Second Chair API, served at /api/desk/*. Same sign-in as the client portal.
// Off for every client until an EDIFY admin turns it on (POST access). Env: ANTHROPIC_API_KEY, optional DESK_MODEL, DESK_MONTHLY_RUNS.
import { createHash } from "node:crypto";
import { signToken, isAdminEmail } from "./lib/portal-auth.mjs";
import { getClient, saveClient, clientIdForEmail, allClients, createClient } from "./lib/clients.mjs";
import { store, rows, stamps } from "./lib/store.mjs";
import { whoIs, closeAll } from "./lib/sessions.mjs";
import { SEATS, seatsOf, seated, everyone, peopleOf, addPerson, removePerson } from "./lib/seats.mjs";
import { setupLink } from "./portal-api.mjs";
import { invite } from "./lib/people-mail.mjs";
import { SITE } from "./lib/onboarding.mjs";
import { aiReady } from "./lib/desk/ai.mjs";
import { strip, LIMITS } from "./lib/desk/brain.mjs";
import { applyPatch, clash, stamp } from "./lib/desk/patch.mjs";
import { rhythmView, patchRhythm } from "./lib/desk/rhythm.mjs";
import { qcFor } from "./lib/desk/qc.mjs";
import { corrections, itemFixes, find, patchCo } from "../../site/portal/desk/logic.js";
import { yourNumber, hourOf } from "../../site/portal/desk/money.js";
import { chairOnly, subscribed, setSeats, CHAIR, baseOf, missing } from "./lib/chair.mjs";
import { STEPS, allJobs, slim, getJob, editJob, createJob, claimRun, dropRun, logToScorecard, queueRun, getRun, doRun, usage, MONTHLY_RUNS, getRhythm, editRhythm, getCo, editCo, shapeCo } from "./lib/desk/jobs.mjs";

export const config = { path: "/api/desk/*" };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (msg, status = 400) => json({ error: msg }, status);
const body = async (req) => { try { const b = await req.json(); return b && typeof b === "object" ? b : {}; } catch { return {}; } };
// The calendar day somewhere. It opens as soon as the day starts on the East Coast and closes once it has ended on the West Coast, so nobody loses an evening to UTC.
const day = (zone = "America/Los_Angeles") => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());

// { on, from, until, plan }: "program" is the 30 days, "monthly" is paid. from is the first day it works and until is the last, or null.
export const deskOpen = (c) => !!c.desk?.on && (!c.desk.from || c.desk.from <= day("America/New_York")) && (!c.desk.until || c.desk.until >= day());

// One short word that changes whenever anything on a company's board does.
const boardOf = async (id) => createHash("sha256").update((await Promise.all([stamps(`desk/${id}/`), stamps(`deskrhythm/${id}/`)])).join("|")).digest("base64url").slice(0, 16);
const site = (url) => (/^(localhost|127\.0\.0\.1)$|(^|\.)edifyconstructionservices\.com$|\.netlify\.app$/.test(url.hostname) ? url.origin : process.env.URL || SITE);

async function start(clientId, runId, origin) {
  if (process.env.DESK_INLINE === "1") return void doRun(clientId, runId).catch((e) => console.error(e.message));
  const token = signToken({ email: `${clientId}/${runId}`, role: "client", purpose: "desk-run", ttlSeconds: 600 });
  const r = await fetch(`${origin}/api/desk-worker`, { method: "POST", headers: { "x-desk-token": token } });
  if (!r.ok) throw new Error(`worker answered ${r.status}`);
}

export default async (req) => {
  const url = new URL(req.url), route = url.pathname.replace(/^\/api\/desk\/?/, "").replace(/\/$/, ""), post = req.method === "POST";
  if (post && req.headers.get("x-edify") !== "1") return err("Bad request", 400);
  const who = await whoIs(req);
  if (!who) return err("Please sign in.", 401);
  const admin = who.role === "admin" && isAdminEmail(who.email);
  // Every company, for EDIFY's own page: who's on, how many seats, and who's in them.
  if (route === "companies" && !post) {
    if (!admin) return err("Not allowed.", 403);
    const all = await allClients();
    return json({ companies: (await Promise.all(all.map(async (x) => ({ id: x.id, company: x.company || x.name || x.email, desk: x.desk || null, open: deskOpen(x), plan: x.chair ? { status: x.chair.status, ending: x.chair.ending, endsAt: x.chair.endsAt } : null, seats: seatsOf(x), given: x.seats || 0, people: await peopleOf(x), reads: (await usage(x.id)).runs })))).sort((a, b) => b.open - a.open || a.company.localeCompare(b.company)), of: MONTHLY_RUNS() });
  }
  // EDIFY sets a company up by hand: no program, no payment, no end date. Their link comes back too, for when a work inbox eats the email.
  if (route === "start" && post) {
    if (!admin) return err("Not allowed.", 403);
    const b = await body(req), e = String(b.email || "").trim().toLowerCase(), company = String(b.company || "").trim().slice(0, 120);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return err("Enter a valid email."); if (!company) return err("Enter the company name.");
    const { client, created } = await createClient({ email: e, company }); if (!created) return err(`${e} already has an account. Find ${client.company || "it"} in the list below.`, 409);
    await saveClient(Object.assign(client, { byHand: true, desk: { on: true, held: false, chair: false, plan: "monthly", until: null, setAt: new Date().toISOString() } }));
    const role = isAdminEmail(e) ? "admin" : "client", link = await setupLink(e, role, site(url)), sent = await invite(e, { from: "EDIFY", company: "", link }).catch(() => false);
    return json({ id: client.id, sent, link });
  }
  if (route === "pass" && admin) return json({ ok: true });
  const c = admin && url.searchParams.get("client") ? await getClient(url.searchParams.get("client")) : await getClient(await clientIdForEmail(who.email));
  if (!c) return err(admin ? "Pick a client from the admin page first." : "We couldn't find your account.", 404);

  if (route === "access" && post) {
    if (!admin) return err("Not allowed.", 403);
    const b = await body(req);
    c.desk = { ...c.desk, from: null, on: !!b.on, held: !b.on, chair: subscribed(c), plan: b.plan === "monthly" ? "monthly" : "program", until: /^\d{4}-\d{2}-\d{2}$/.test(b.until || "") ? b.until : null, setAt: new Date().toISOString() };
    await saveClient(c);
    return json({ desk: c.desk });
  }
  const open = deskOpen(c), seat = admin || seated(c, who.email);
  // May this person open the files the screens are made of? Asked by netlify/edge-functions/desk-gate.js. An account that was switched off still gets the page that says so.
  if (route === "pass") return open || c.desk || c.chair ? json({ ok: true }) : err("Second Chair isn't on for your account.", 403);
  if (!seat && route !== "home") return err(`Your company has ${seatsOf(c)} seats and they're all taken. Ask ${c.name || "the owner"} for one.`, 403);
  // The totals behind their number (sales, overhead, the owner's pay) are for the owner's sign-in. An estimator gets the share, so the floor still works on every job.
  const owner = admin || String(who.email).toLowerCase() === String(c.email).toLowerCase();
  const coFor = (raw) => { const v = shapeCo(raw, c.company); if (owner) return v; const n = yourNumber(v); const hour = hourOf(v); return { ...v, weeks: [], books: n || hour ? { ...(n ? { share: n.share } : { closed: true }), ...(hour ? { hour } : {}), ...(n ? { want: n.want * 100 } : {}), sort: Object.fromEntries(Object.entries(v.books.sort || {}).map(([k, x]) => [k, { in: x.in }])) } : { closed: true } }; };
  if (route === "home" && !post) {
    const board = open && seat ? await boardOf(c.id) : ""; // read first, so a change made while the rest loads still counts as new
    const [jobs, u, r, co] = (open && seat) || admin ? await Promise.all([allJobs(c.id), usage(c.id), getRhythm(c.id), getCo(c.id)]) : [[], { runs: 0 }, null, null];
    return json({ open, admin, board, me: who.email, seat, seats: owner ? { of: seatsOf(c), given: c.seats || 0, included: SEATS.included, each: CHAIR.seatCents / 100, base: baseOf(c) / 100, paid: subscribed(c), most: SEATS.most, people: await peopleOf(c) } : null, owner: c.name || c.email, desk: c.desk || null, company: c.company, co: coFor(co), plan: c.chair ? { mine: owner && !admin, status: c.chair.status, paidThrough: c.chair.paidThrough, ending: c.chair.ending, endsAt: c.chair.endsAt, on: subscribed(c) } : null, only: chairOnly(c), price: baseOf(c) / 100, sale: !missing().length, ready: aiReady(), jobs: jobs.map(slim), rhythm: r && rhythmView(r, admin), use: { runs: u.runs, of: MONTHLY_RUNS() } });
  }
  // ---------- people ----------
  if (route === "people" && post) {
    if (!owner) return err("Only the owner's sign-in can change who's on the team.", 403);
    const b = await body(req); let next = c, sent = null;
    try {
      if (b.add) { next = await addPerson(c.id, b.add); const e = next.team.find((x) => x === String(b.add).trim().toLowerCase()); sent = await invite(e, { from: c.name || "", company: c.company, link: await setupLink(e, "client", site(url)) }); }
      else if (b.remove) next = await removePerson(c.id, b.remove);
      else if (b.signout) { const e = String(b.signout).toLowerCase(); if (!everyone(c).includes(e)) return err("They aren't on this account.", 404); await closeAll(e); }
      else if ("give" in b) { if (!admin) return err("Not allowed.", 403); c.seats = Math.min(200, Math.max(0, Math.round(Number(b.give)) || 0)); next = await saveClient(c); }
      else if (b.seats) {
        if (admin || !subscribed(c)) return err(admin ? "Only the owner can change what they pay for. You can give them seats instead." : "Message EDIFY to add seats.", 403);
        const n = Math.round(Number(b.seats)), used = everyone(c).length; if (!(n >= SEATS.included && n <= SEATS.most)) return err(`Pick ${SEATS.included} to ${SEATS.most} seats.`); if (n < used) return err(`You have ${used} people. Take someone off first.`);
        try { next = await saveClient(await setSeats(c, n)); } catch (e) { console.error("Second Chair seats", e.message); return err(/ 402:/.test(e.message) ? "Your card was declined, so nothing changed. Update it and try again." : "The seats didn't change and you weren't charged. Try again in a minute.", 502); }
      } else return err("Unknown change");
    } catch (e) { return err(e.message, e.status || 500); }
    return json({ sent, seats: { of: seatsOf(next), given: next.seats || 0, people: await peopleOf(next) } });
  }
  if (!open && !admin) return err("Second Chair isn't on for your account. Message EDIFY to turn it on.", 403);

  // Asked every few seconds by an open screen: has anything changed, and who else is here. Never carries job content.
  if (route === "pulse" && !post) {
    const id = String(url.searchParams.get("job") || ""), [board, j, here] = await Promise.all([boardOf(c.id), id ? getJob(c.id, id) : null, rows(`deskhere/${c.id}/`)]);
    if (!admin) await store().setJSON(`deskhere/${c.id}/${who.email}`, { email: who.email, job: id, at: Date.now() });
    return json({ board, ...(id ? { job: j ? j.rev || 0 : null } : {}), here: here.filter((x) => x.email !== who.email && Date.now() - x.at < 75e3 && seated(c, x.email)).map((x) => ({ who: x.email, job: x.job })) });
  }
  if (route === "job" && !post) { const j = await getJob(c.id, url.searchParams.get("id")); return j ? json({ job: j }) : err("Job not found", 404); }
  // The check before an estimate goes out. The list it asks from never leaves the server, only the questions this job needs.
  if (route === "qc" && !post) { const [all, r] = await Promise.all([allJobs(c.id), getRhythm(c.id)]), j = await getJob(c.id, url.searchParams.get("id")); return j ? json(qcFor(j, r.macros, all)) : err("Job not found", 404); }
  if (route === "find" && !post) return json({ hits: find(await allJobs(c.id), String(url.searchParams.get("q") || "").slice(0, 120)) });
  if (route === "run" && !post) {
    const r = await getRun(c.id, url.searchParams.get("id")); if (!r) return err("Not found", 404);
    if (r.status !== "done" && r.status !== "failed" && Date.now() - Date.parse(r.createdAt) > (r.step === "teach" ? 10 : 6) * 60 * 1000) return json({ status: "failed", error: "That took too long. Your work is saved. Try again." });
    return json({ status: r.status, error: r.error, result: r.result || null, ...(r.status === "done" && r.jobId ? { job: await getJob(c.id, r.jobId) } : {}) });
  }
  if (!post) return err("Not found", 404);
  const b = await body(req);
  if (route === "new") return json({ job: await createJob(c.id, c, who.email) });
  const go = async (jobLike, step, extra, removed = 0) => {
    const { id, mine } = await claimRun(c.id, jobLike.id, step); if (!mine) return json({ run: id, removed });
    let r; try { r = await queueRun(c.id, jobLike, step, extra, id); } catch (e) { await dropRun(c.id, jobLike.id, step, id); return err(e.message, e.status || 500); }
    try { await start(c.id, r.id, site(url)); } catch (e) { await dropRun(c.id, jobLike.id, step, id); console.error("Second Chair start", e.message); return err("Second Chair didn't start. Your work is saved. Try again.", 502); }
    return json({ run: r.id, removed });
  };
  if (route === "company") { const p = b.patch && typeof b.patch === "object" ? { ...b.patch } : {}; if (!owner) { delete p.books; delete p.week; } return json({ co: coFor(await editCo(c.id, (v) => patchCo(v, p))) }); }
  if (route === "rhythm") return json({ rhythm: rhythmView(await editRhythm(c.id, (r) => patchRhythm(r, b.patch && typeof b.patch === "object" ? b.patch : {})), admin) });
  const j = await getJob(c.id, b.id); if (!j) return err("Job not found", 404);

  if (route === "save") {
    const p = b.patch && typeof b.patch === "object" ? b.patch : {};
    let removed = 0, hit = null;
    const saved = await editJob(c.id, j.id, (x) => { hit = clash(x, p, who.email, b.from); if (hit) return false; stamp(x, p, who.email); removed = applyPatch(x, p); });
    if (!saved) return err("Someone deleted this job.", 404); if (hit) return json({ error: "Someone else changed that first.", clash: { ...hit, by: everyone(c).includes(hit.by) ? hit.by : "EDIFY" }, job: saved }, 409);
    if ("sentAt" in p || "outcome" in p || ((("price" in p) || "numbers" in p || "name" in p || "walkedAt" in p) && saved.sentAt)) await logToScorecard(c.id, saved);
    return json({ job: saved, removed });
  }
  if (route === "delete") { await store().delete(`desk/${c.id}/${j.id}`); return json({ ok: true }); } // the scorecard entry stays: it's part of their results
  if (route === "ask") {
    if (!STEPS.includes(b.step)) return err("Unknown step");
    if (!aiReady()) return err("Second Chair isn't connected yet. Your work is saved.", 503);
    if (!j.transcript) return err(j.erased ? "This job's walkthrough was erased, so there's nothing left to read." : "Add the walkthrough first.");
    if (!j.consent) return err("Confirm everyone knew they were being recorded first.");
    if (b.step !== "people" && b.step !== "scope" && !j.scope) return err("Check the scope first.");
    const extra = {}; let removed = 0;
    if (b.step === "reply") { const s = strip(String(b.reply || "").slice(0, LIMITS.reply)); removed = s.removed; if (!s.text) return err(removed ? "That was all estimate lines, which Second Chair can't read. Paste just their message." : "Paste their message first."); extra.reply = s.text; }
    if (b.step === "nudge") Object.assign(extra, { to: b.to === "homeowner" ? "homeowner" : "adjuster", why: String(b.why || "").slice(0, 300), daysSinceSent: j.sentAt ? Math.max(0, Math.round((Date.now() - Date.parse(j.sentAt)) / 864e5)) : 0 });
    if (b.step === "teach" && !(j.mine || "").trim()) return err("Paste the scope you wrote first.");
    if (b.step === "learn" && b.part === "items") extra.part = "items";
    if (b.step === "learn" && !(extra.part ? itemFixes(j) : corrections(j))) return err("Nothing was changed, so there's nothing to learn.");
    return go(j, b.step, extra, removed);
  }
  return err("Not found", 404);
};
