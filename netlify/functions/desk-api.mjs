// EDIFY Second Chair API, served at /api/desk/*. Same sign-in as the client portal.
// Off for every client until an EDIFY admin turns it on (POST access). Env: ANTHROPIC_API_KEY, optional DESK_MODEL, DESK_MONTHLY_RUNS.
import { signToken, verifyToken, readCookie, isAdminEmail } from "./lib/portal-auth.mjs";
import { getClient, saveClient, clientIdForEmail } from "./lib/clients.mjs";
import { store } from "./lib/store.mjs";
import { SITE } from "./lib/onboarding.mjs";
import { aiReady } from "./lib/desk/ai.mjs";
import { strip, LIMITS } from "./lib/desk/brain.mjs";
import { applyPatch } from "./lib/desk/patch.mjs";
import { rhythmView, patchRhythm } from "./lib/desk/rhythm.mjs";
import { corrections, itemFixes, find, patchCo } from "../../site/portal/desk/logic.js";
import { yourNumber } from "../../site/portal/desk/money.js";
import { chairOnly, subscribed } from "./lib/chair.mjs";
import { STEPS, allJobs, slim, getJob, saveJob, createJob, logToScorecard, queueRun, getRun, doRun, usage, MONTHLY_RUNS, getRhythm, saveRhythm, getCo, saveCo, shapeCo } from "./lib/desk/jobs.mjs";

export const config = { path: "/api/desk/*" };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (msg, status = 400) => json({ error: msg }, status);
const body = async (req) => { try { const b = await req.json(); return b && typeof b === "object" ? b : {}; } catch { return {}; } };
const day = () => new Date().toISOString().slice(0, 10);

// { on, until, plan }: "program" is the free 30 days, "monthly" is paid. until is the last day it works, or null.
export const deskOpen = (c) => !!c.desk?.on && (!c.desk.until || c.desk.until >= day());

async function start(clientId, runId, origin) {
  if (process.env.DESK_INLINE === "1") return void doRun(clientId, runId).catch((e) => console.error(e.message));
  const token = signToken({ email: `${clientId}/${runId}`, role: "client", purpose: "desk-run", ttlSeconds: 600 });
  const r = await fetch(`${origin}/api/desk-worker`, { method: "POST", headers: { "x-desk-token": token } });
  if (!r.ok) throw new Error(`worker answered ${r.status}`);
}

export default async (req) => {
  const url = new URL(req.url), route = url.pathname.replace(/^\/api\/desk\/?/, "").replace(/\/$/, ""), post = req.method === "POST";
  if (post && req.headers.get("x-edify") !== "1") return err("Bad request", 400);
  let who = null; try { who = verifyToken(readCookie(req), "session"); } catch (e) { console.error(e.message); }
  if (!who) return err("Please sign in.", 401);
  const admin = who.role === "admin" && isAdminEmail(who.email);
  const c = admin && url.searchParams.get("client") ? await getClient(url.searchParams.get("client")) : await getClient(await clientIdForEmail(who.email));
  if (!c) return err(admin ? "Pick a client from the admin page first." : "We couldn't find your account.", 404);

  if (route === "access" && post) {
    if (!admin) return err("Not allowed.", 403);
    const b = await body(req);
    c.desk = { ...c.desk, on: !!b.on, held: !b.on, chair: subscribed(c), plan: b.plan === "monthly" ? "monthly" : "program", until: /^\d{4}-\d{2}-\d{2}$/.test(b.until || "") ? b.until : null, setAt: new Date().toISOString() };
    await saveClient(c);
    return json({ desk: c.desk });
  }
  const open = deskOpen(c);
  // The totals behind their number (sales, overhead, the owner's pay) are for the owner's sign-in. An estimator gets the share, so the floor still works on every job.
  const owner = admin || String(who.email).toLowerCase() === String(c.email).toLowerCase();
  const coFor = (raw) => { const v = shapeCo(raw, c.company); if (owner) return v; const n = yourNumber(v); return { ...v, books: n ? { share: n.share, want: n.want * 100, sort: Object.fromEntries(Object.entries(v.books.sort || {}).map(([k, x]) => [k, { in: x.in }])) } : { closed: true } }; };
  if (route === "home" && !post) {
    const [jobs, u, r, co] = open || admin ? await Promise.all([allJobs(c.id), usage(c.id), getRhythm(c.id), getCo(c.id)]) : [[], { runs: 0 }, null, null];
    return json({ open, admin, desk: c.desk || null, company: c.company, co: coFor(co), plan: c.chair ? { mine: owner && !admin, status: c.chair.status, paidThrough: c.chair.paidThrough, ending: c.chair.ending, endsAt: c.chair.endsAt, on: subscribed(c) } : null, only: chairOnly(c), ready: aiReady(), team: c.team || [], jobs: jobs.map(slim), rhythm: r && rhythmView(r), use: { runs: u.runs, of: MONTHLY_RUNS() } });
  }
  if (!open && !admin) return err("Second Chair isn't on for your account. Message EDIFY to turn it on.", 403);

  if (route === "job" && !post) { const j = await getJob(c.id, url.searchParams.get("id")); return j ? json({ job: j }) : err("Job not found", 404); }
  if (route === "find" && !post) return json({ hits: find(await allJobs(c.id), String(url.searchParams.get("q") || "").slice(0, 120)) });
  if (route === "run" && !post) {
    const r = await getRun(c.id, url.searchParams.get("id")); if (!r) return err("Not found", 404);
    if (r.status !== "done" && r.status !== "failed" && Date.now() - Date.parse(r.createdAt) > (r.step === "teach" ? 10 : 6) * 60 * 1000) return json({ status: "failed", error: "That took too long. Your work is saved. Try again." });
    return json({ status: r.status, error: r.error, result: r.result || null, ...(r.status === "done" && r.jobId ? { job: await getJob(c.id, r.jobId) } : {}) });
  }
  if (!post) return err("Not found", 404);
  const b = await body(req);
  if (route === "new") return json({ job: await createJob(c.id, c, who.email) });
  const local = /^(localhost|127\.0\.0\.1)$/.test(url.hostname);
  const origin = local || /(^|\.)edifyconstructionservices\.com$|\.netlify\.app$/.test(url.hostname) ? url.origin : process.env.URL || SITE;
  const go = async (jobLike, step, extra, removed = 0) => {
    let r; try { r = await queueRun(c.id, jobLike, step, extra); } catch (e) { return err(e.message, e.status || 500); }
    try { await start(c.id, r.id, origin); } catch (e) { console.error("Second Chair start", e.message); return err("Second Chair didn't start. Your work is saved. Try again.", 502); }
    return json({ run: r.id, removed });
  };
  if (route === "company") { const p = b.patch && typeof b.patch === "object" ? { ...b.patch } : {}; if (!owner) delete p.books; return json({ co: coFor(await saveCo(c.id, patchCo(await getCo(c.id), p))) }); }
  if (route === "rhythm") return json({ rhythm: rhythmView(await saveRhythm(c.id, patchRhythm(await getRhythm(c.id), b.patch && typeof b.patch === "object" ? b.patch : {}))) });
  const j = await getJob(c.id, b.id); if (!j) return err("Job not found", 404);

  if (route === "save") {
    const p = b.patch && typeof b.patch === "object" ? b.patch : {};
    const removed = applyPatch(j, p); await saveJob(c.id, j);
    if ("sentAt" in p || "outcome" in p || ((("price" in p) || "numbers" in p || "name" in p || "walkedAt" in p) && j.sentAt)) await logToScorecard(c.id, j);
    return json({ job: j, removed });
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
