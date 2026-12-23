// Client portal API (Netlify Functions v2), served at /api/portal/*.
// Data: Supabase (EDIFY project) or Netlify Blobs (lib/store.mjs). Sign-in: email + password, emailed set-password links, signed cookie (lib/portal-auth.mjs).
// Netlify env: PORTAL_SECRET (required, 24+ random chars), ADMIN_EMAILS (comma list),
// BREVO_API_KEY + SENDER_EMAIL (sign-in emails), DAY1_BOOK_URL, REVIEW_BOOK_URL, SCORECARD_TEMPLATE_URL.
import { store } from "./lib/store.mjs";
import { signToken, verifyToken, readCookie, sessionCookie, clearCookie, isAdminEmail, SESSION_DAYS, hashPassword, checkPassword, passwordProblem } from "./lib/portal-auth.mjs";
import {
  getClient, saveClient, clientIdForEmail, createClient, allClients, jobsFor, indexEmail, unindexEmail, normEmail, newId,
  tasksFor, logStats, scorecardStats, gradeAll, trainingDays, programDay, TARGETS, JOBS_GOAL, SCORECARD_ROWS,
  payback, proposedBaseline, moneyBack, health, nextMove, LOSS_TYPES, PAYBACK,
} from "./lib/clients.mjs";
import { brevo, sender, brevoReason, brevoCheck } from "./lib/brevo.mjs";
import { backend } from "./lib/store.mjs";
import { inviteEmail, resetEmail, SITE } from "./lib/onboarding.mjs";
import { clockStep, ACTS } from "../../site/portal/clock.js";
import { signedPdf, pdfName } from "./lib/agreement.mjs";

export const config = { path: "/api/portal/*" };

const CHUNK = 3 * 1024 * 1024;          // bytes per upload chunk (under the function body limit)
const MAX_FILE = 200 * 1024 * 1024;     // 200 MB per file
const MAX_FILES = 60;
const LOGIN_TTL = 7 * 86400;            // old emailed sign-in links (still honoured)
const SETUP_TTL = 7 * 86400;            // welcome / invite set-password links
const RESET_TTL = 2 * 3600;             // forgot-password links
const MAX_TRIES = 8, LOCK_MIN = 15;     // wrong passwords before a short lock
const EXT = { job: /\.(esx|zip)$/i, scorecard: /\.(pdf|xlsx|xls|csv|docx?|png|jpe?g)$/i };

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const err = (msg, status = 400) => json({ error: msg }, status);
const siteUrl = () => process.env.PORTAL_URL || process.env.URL || SITE;
const secureCookie = () => !siteUrl().startsWith("http://");
const config_ = () => ({
  day1Url: process.env.DAY1_BOOK_URL || process.env.BOOK_URL || "https://calendly.com/edifyconstructionservices/30min",
  reviewUrl: process.env.REVIEW_BOOK_URL || process.env.BOOK_URL || "https://calendly.com/edifyconstructionservices/30min",
  scorecardTemplateUrl: process.env.SCORECARD_TEMPLATE_URL || "/portal/docs/EDIFY_Scorecard_Submittal.pdf",
  targets: TARGETS, jobsGoal: JOBS_GOAL, scorecardRows: SCORECARD_ROWS, chunkSize: CHUNK, maxFile: MAX_FILE, lossTypes: LOSS_TYPES, payback: PAYBACK,
});

export function loginLink(email, role, base = siteUrl()) {
  const t = signToken({ email: normEmail(email), role, purpose: "login", ttlSeconds: LOGIN_TTL });
  return `${base}/api/portal/verify?t=${encodeURIComponent(t)}`;
}

// ---- passwords: passwords/<email> = { hash, setAt } ----
const pwKey = (e) => `passwords/${normEmail(e)}`;
const getPw = (e) => store().get(pwKey(e), { type: "json" });
const pwVersion = async (e) => (await getPw(e))?.setAt || "0";
async function roleFor(email) {
  if (isAdminEmail(email)) return "admin";
  return (await clientIdForEmail(email)) ? "client" : null;
}

// One-time link to the set-password page. Stops working once a password is set with it.
export async function setupLink(email, role, base = siteUrl(), ttlSeconds = SETUP_TTL) {
  const e = normEmail(email);
  const t = signToken({ email: e, role, purpose: "setpw", ttlSeconds, v: await pwVersion(e) });
  return `${base}/portal/password/?t=${encodeURIComponent(t)}`;
}

function signedIn(email, role, body = {}) {
  const tok = signToken({ email, role, purpose: "session", ttlSeconds: SESSION_DAYS * 86400 });
  return json({ ok: true, go: role === "admin" ? "/portal/admin/" : "/portal/", ...body }, 200, { "set-cookie": sessionCookie(tok, secureCookie()) });
}

// Returns true when Brevo accepted the email. The reason for the last failure is kept in lastMailError.
let lastMailError = "";
async function sendMail(to, msg, tag) {
  lastMailError = "";
  if (process.env.PORTAL_DEV_LINKS === "1") { console.log(`[dev mail] to ${to}: ${msg.subject}\n${msg.link || ""}`); return true; }
  const missing = !process.env.BREVO_API_KEY ? "BREVO_API_KEY" : !process.env.SENDER_EMAIL ? "SENDER_EMAIL" : "";
  if (missing) { lastMailError = brevoReason({ missing }); console.error("Portal mail:", lastMailError); return false; }
  const r = await brevo("/smtp/email", { sender: sender(), replyTo: sender(), to: [{ email: to }], subject: msg.subject, htmlContent: msg.html, tags: [tag] });
  if (!r.ok) { lastMailError = brevoReason(r); console.error("Portal mail failed", r.status, r.text); }
  return r.ok;
}

export async function sendInvite(client, base) {
  const link = await setupLink(client.email, "client", base);
  const msg = { ...inviteEmail({ name: client.name, link }), link };
  return sendMail(client.email, msg, "portal-invite");
}

function session(req) {
  try { return verifyToken(readCookie(req), "session"); } catch (e) { console.error(e.message); return null; }
}

// What a client may see: no internal notes, no grades, scorecard results and the official score only once revealed.
// The running total uses only figures the client typed in themselves or was sent in writing.
async function clientView(c) {
  const jobs = await jobsFor(c.id);
  const out = structuredClone(c);
  delete out.strategy;
  return {
    client: out, jobs, stats: logStats(jobs), tasks: tasksFor(c, jobs.length),
    trainingDays: trainingDays(c), programDay: programDay(c),
    baseline: c.revealed ? scorecardStats(c.scorecard.rows) : null,
    payback: c.revealed ? payback(c, jobs) : null,
    money: moneyBack(c, jobs), health: health(c, jobs), next: nextMove(c, jobs),
    config: config_(),
  };
}

async function adminView(c) {
  const jobs = await jobsFor(c.id);
  const current = logStats(jobs), baseline = scorecardStats(c.scorecard.rows);
  return {
    client: c, jobs, tasks: tasksFor(c, jobs.length), trainingDays: trainingDays(c), programDay: programDay(c),
    current, currentGrades: gradeAll(current), baseline, baselineGrades: gradeAll(baseline), config: config_(),
    payback: payback(c, jobs), proposedBaseline: proposedBaseline(c),
  };
}

const FIGURES = ["workHours", "grossMargin", "monthlyGrossProfit"]; // agreement 6(b) items the client enters; never payroll
const str = (v, max = 300) => String(v ?? "").trim().slice(0, max);
const numOrBlank = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? "" : Number(v));
const isoOrBlank = (v) => { const s = str(v, 30); return !s || Number.isNaN(Date.parse(s)) ? "" : s; };

const loss = (v) => (LOSS_TYPES.includes(v) ? v : "");
function cleanScoreRow(r = {}) {
  return { name: str(r.name, 120), lossType: loss(r.lossType), rooms: numOrBlank(r.rooms), inspected: isoOrBlank(r.inspected), hours: numOrBlank(r.hours),
    days: numOrBlank(r.days), supplements: numOrBlank(r.supplements), price: numOrBlank(r.price), margin: numOrBlank(r.margin), notes: str(r.notes, 200) };
}
function cleanJob(j = {}) {
  return { name: str(j.name, 120), lossType: loss(j.lossType), inspectedAt: isoOrBlank(j.inspectedAt), sentAt: isoOrBlank(j.sentAt),
    status: ["pending", "approved", "lost"].includes(j.status) ? j.status : "pending", decidedAt: isoOrBlank(j.decidedAt),
    price: numOrBlank(j.price), margin: numOrBlank(j.margin), supplements: numOrBlank(j.supplements), rooms: numOrBlank(j.rooms), notes: str(j.notes, 1000),
    siteMin: numOrBlank(j.siteMin), writeMin: numOrBlank(j.writeMin), addedItems: numOrBlank(j.addedItems), addedNote: str(j.addedNote, 300), usedQC: !!j.usedQC, usedMacros: !!j.usedMacros };
}

async function readJson(req) { try { return await req.json(); } catch { return {}; } }

export default async (req) => {
  const url = new URL(req.url);
  // Our own site (production or a Netlify deploy preview): emailed links go back to the same place.
  const origin = /(^|\.)edifyconstructionservices\.com$|\.netlify\.app$|^localhost$/.test(url.hostname) ? url.origin : siteUrl();
  const route = url.pathname.replace(/^\/api\/portal\/?/, "").replace(/\/$/, "");
  const method = req.method;
  // Setup check, open to anyone: shows only what is set, never values. https://<site>/api/portal/health
  if (route === "health" && method === "GET") {
    let mail = await brevoCheck();
    const adminList = (process.env.ADMIN_EMAILS || "").split(",").map((s) => normEmail(s)).filter(Boolean);
    const admins = adminList.length;
    // ?send=1: send one real test email to the first admin (at most once every 5 minutes).
    let test = null;
    if (url.searchParams.get("send") === "1" && admins && process.env.BREVO_API_KEY && process.env.SENDER_EMAIL) {
      const last = (await store().get("health/lastTest", { type: "json" }))?.at || 0;
      if (Date.now() - last < 5 * 60000) test = "skipped: a test email was sent less than 5 minutes ago";
      else {
        await store().setJSON("health/lastTest", { at: Date.now() });
        const r = await brevo("/smtp/email", { sender: sender(), to: [{ email: adminList[0] }], subject: "EDIFY portal: test email works", htmlContent: "<p>This test from /api/portal/health means the portal can send email (sign-in links, invites, signed agreements).</p>", tags: ["health-test"] });
        test = r.ok ? `SENT to the admin email. Check that inbox (and spam)` : `FAILED: ${brevoReason(r)}`;
        if (r.ok) mail = { ok: true, sender: normEmail(process.env.SENDER_EMAIL) };
        else mail = { ok: false, reason: brevoReason(r) };
      }
    }
    const checks = {
      PORTAL_SECRET: process.env.PORTAL_SECRET ? "set" : "MISSING",
      ADMIN_EMAILS: admins ? `${admins} admin email${admins > 1 ? "s" : ""}` : "MISSING",
      BREVO_API_KEY: process.env.BREVO_API_KEY ? "set" : "MISSING",
      SENDER_EMAIL: process.env.SENDER_EMAIL ? "set" : "MISSING",
      email: mail.ok ? `working (sends from ${mail.sender})` : mail.ok === null ? `NOT CHECKED: ${mail.reason}` : `NOT WORKING: ${mail.reason}`,
      ...(test ? { testEmail: test } : {}),
      storage: backend(),
      context: process.env.CONTEXT || "unknown",
    };
    return json({ ok: !!process.env.PORTAL_SECRET && admins > 0 && mail.ok, checks });
  }
  if (!process.env.PORTAL_SECRET) return err("Portal is not configured yet (PORTAL_SECRET).", 500);

  // Mutations must come from our own pages (custom header can't be sent cross-site without CORS).
  if (method !== "GET" && req.headers.get("x-edify") !== "1") return err("Bad request", 400);

  // ---------- public ----------
  const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
  if (route === "login" && method === "POST") {
    const b = await readJson(req);
    const e = normEmail(b.email);
    if (!validEmail(e)) return err("Enter a valid email.");
    if (!b.password) return err("Enter your password.");
    const tk = `attempts/${e}`;
    const tries = (await store().get(tk, { type: "json" })) || { n: 0, until: 0 };
    if (tries.until > Date.now()) return err(`Too many tries. Wait ${LOCK_MIN} minutes, or reset your password below.`, 429);
    const role = await roleFor(e);
    const pw = role ? await getPw(e) : null;
    if (!role || !pw || !checkPassword(b.password, pw.hash)) {
      const n = (tries.until && tries.until <= Date.now() ? 0 : tries.n) + 1;
      await store().setJSON(tk, { n, until: n >= MAX_TRIES ? Date.now() + LOCK_MIN * 60000 : 0 });
      return err(role && !pw ? "You haven't set a password yet. Tap \"First time or forgot password?\" below." : "That email and password don't match.", 401);
    }
    if (tries.n) await store().delete(tk);
    return signedIn(e, role);
  }
  if (route === "password/forgot" && method === "POST") {
    const fb = await readJson(req);
    const e = normEmail(fb.email);
    if (!validEmail(e)) return err("Enter a valid email.");
    const role = await roleFor(e);
    // On the admin page, say plainly when the email isn't an admin (the list is EDIFY's own setting).
    if (fb.admin && role !== "admin") return err("That email isn't on the EDIFY admin list. Use the email in ADMIN_EMAILS (Netlify > Site configuration > Environment variables).", 403);
    let sent = false;
    if (role) {
      const link = await setupLink(e, role, origin, (await getPw(e)) ? RESET_TTL : SETUP_TTL);
      sent = await sendMail(e, { ...resetEmail({ link, admin: role === "admin" }), link }, "portal-password");
      if (!sent) return err(`We couldn't send the email${role === "admin" ? ` (${lastMailError})` : ""}. Please email edifyconstructionservices@gmail.com and we'll get you in right away.`, 502);
    }
    // Same answer either way so nobody can probe which emails are clients.
    return json({ ok: true, ...(process.env.PORTAL_DEV_LINKS === "1" && sent ? { dev: true } : {}) });
  }
  if (route === "password/check" && method === "GET") {
    const who = verifyToken(url.searchParams.get("t"), "setpw");
    if (!who || who.v !== (await pwVersion(who.email))) return err("This link has expired or was already used. Request a new one.", 410);
    return json({ email: who.email, hasPassword: who.v !== "0" });
  }
  if (route === "password/set" && method === "POST") {
    const b = await readJson(req);
    const who = verifyToken(b.t, "setpw");
    if (!who || who.v !== (await pwVersion(who.email))) return err("This link has expired or was already used. Request a new one.", 410);
    if (who.role === "admin" ? !isAdminEmail(who.email) : !(await clientIdForEmail(who.email))) return err("This account is no longer active.", 403);
    const problem = passwordProblem(b.password); if (problem) return err(problem);
    await store().setJSON(pwKey(who.email), { hash: hashPassword(b.password), setAt: new Date().toISOString() });
    await store().delete(`attempts/${who.email}`);
    return signedIn(who.email, who.role);
  }
  if (route === "verify" && method === "GET") {
    const who = verifyToken(url.searchParams.get("t"), "login");
    if (!who) return Response.redirect(`${origin}/portal/?expired=1`, 302);
    if (who.role === "admin" && !isAdminEmail(who.email)) return Response.redirect(`${origin}/portal/?expired=1`, 302);
    const tok = signToken({ email: who.email, role: who.role, purpose: "session", ttlSeconds: SESSION_DAYS * 86400 });
    return new Response(null, { status: 302, headers: { location: who.role === "admin" ? "/portal/admin/" : "/portal/", "set-cookie": sessionCookie(tok, secureCookie()), "cache-control": "no-store" } });
  }
  if (route === "logout" && method === "POST") return json({ ok: true }, 200, { "set-cookie": clearCookie(secureCookie()) });

  // ---------- signed in ----------
  const who = session(req);
  if (!who) return err("Please sign in.", 401);
  const admin = who.role === "admin" && isAdminEmail(who.email);

  // Admin routes
  if (route.startsWith("admin/")) {
    if (!admin) return err("Not allowed.", 403);
    const r = route.slice(6);
    if (r === "clients" && method === "GET") {
      const list = await allClients();
      const rows = await Promise.all(list.map(async (c) => {
        const jobs = await jobsFor(c.id); const s = logStats(jobs); const b = scorecardStats(c.scorecard.rows);
        const t = tasksFor(c, jobs.length);
        return { id: c.id, name: c.name, company: c.company, email: c.email, createdAt: c.createdAt, archived: c.archived,
          onboardingLeft: t.onboardingLeft, nextTask: t.onboarding.find((x) => !x.done)?.title || null,
          jobFiles: c.files.filter((f) => f.kind === "job").length, scorecard: c.scorecard.status, day1: c.day1.at, programDay: programDay(c),
          logged: jobs.length, current: s, baseline: b, currentGrade: gradeAll(s).overall, baselineGrade: gradeAll(b).overall, agreement: c.agreement.status, deposit: c.deposit.paid, payback: payback(c, jobs).score };
      }));
      return json({ clients: rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))), admin: who.email });
    }
    if (r === "client" && method === "GET") {
      const c = await getClient(url.searchParams.get("id"));
      return c ? json(await adminView(c)) : err("Not found", 404);
    }
    if (r === "create" && method === "POST") {
      const b = await readJson(req);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normEmail(b.email))) return err("Enter a valid email.");
      const { client, created } = await createClient({ email: b.email, name: str(b.name), company: str(b.company), phone: str(b.phone) });
      if (b.depositPaid && !client.deposit.paid) { client.deposit = { paid: true, at: new Date().toISOString(), amount: 150000, session: "manual" }; await saveClient(client); }
      const invited = b.invite ? await sendInvite(client, origin) : false;
      return json({ id: client.id, created, invited, mailError: b.invite && !invited ? lastMailError : "" });
    }
    if (r === "setup-link" && method === "POST") {
      // A set-password link EDIFY can text or paste to the client directly.
      const c = await getClient((await readJson(req)).id);
      return c ? json({ link: await setupLink(c.email, "client", origin) }) : err("Not found", 404);
    }
    if (r === "invite" && method === "POST") {
      const c = await getClient((await readJson(req)).id);
      return c ? json({ invited: await sendInvite(c, origin), mailError: lastMailError }) : err("Not found", 404);
    }
    if (r === "update" && method === "POST") {
      const b = await readJson(req);
      const c = await getClient(b.id); if (!c) return err("Not found", 404);
      const p = b.patch || {};
      if ("name" in p) c.name = str(p.name);
      if ("company" in p) c.company = str(p.company);
      if ("phone" in p) c.phone = str(p.phone, 40);
      if ("agreement" in p && p.agreement !== c.agreement.status) {
        // Online signatures keep their record; this switch is only for agreements signed some other way.
        c.agreement = p.agreement === "signed" ? { ...c.agreement, status: "signed", at: c.agreement.at || new Date().toISOString() } : { status: "sent", at: null };
      }
      if ("depositPaid" in p) c.deposit.paid = !!p.depositPaid;
      if ("day1" in p) c.day1 = { at: isoOrBlank(p.day1) || null, setBy: "edify" };
      if (Array.isArray(p.reviews)) c.reviews = c.reviews.map((r0, i) => ({ ...r0, at: isoOrBlank(p.reviews[i]?.at) || null, done: !!p.reviews[i]?.done }));
      if ("plan" in p) c.plan = str(p.plan, 20000);
      if ("strategy" in p) c.strategy = str(p.strategy, 20000);
      if ("revealed" in p) c.revealed = !!p.revealed;
      if ("archived" in p) c.archived = !!p.archived;
      if ("scorecardStatus" in p) c.scorecard.status = ["not started", "draft", "submitted"].includes(p.scorecardStatus) ? p.scorecardStatus : c.scorecard.status;
      if ("jobsDone" in p) c.jobsDone = !!p.jobsDone;
      if ("balancePaid" in p) c.balancePaid = !!p.balancePaid;
      if ("trainingAttended" in p) c.trainingAttended = p.trainingAttended === null ? null : !!p.trainingAttended;
      if (p.baseline && typeof p.baseline === "object") {
        const nb = c.baseline || {};
        for (const k of ["hours", "margin", "monthlyGP", "qc"]) if (k in p.baseline) nb[k] = numOrBlank(p.baseline[k]);
        if ("sent" in p.baseline) nb.sentAt = p.baseline.sent ? nb.sentAt || new Date().toISOString() : null;
        if ("confirmed" in p.baseline) nb.confirmedAt = p.baseline.confirmed ? nb.confirmedAt || new Date().toISOString() : null;
        c.baseline = nb;
      }
      await saveClient(c);
      return json(await adminView(c));
    }
    if (r === "job" && method === "POST") {
      // EDIFY-only fields used by the Payback Score (agreement 6(c)-(d)): verified added line items, signed contract on file, excluded
      const b = await readJson(req);
      const c = await getClient(b.clientId); if (!c) return err("Not found", 404);
      const key = `jobs/${c.id}/${b.id}`;
      const j = await store().get(key, { type: "json" }); if (!j) return err("Job not found", 404);
      if ("verifiedAdded" in b) j.verifiedAdded = numOrBlank(b.verifiedAdded);
      if ("signedOnFile" in b) j.signedOnFile = !!b.signedOnFile;
      if ("excluded" in b) j.excluded = !!b.excluded;
      if ("lossType" in b) j.lossType = loss(b.lossType);
      await store().setJSON(key, j);
      return json(await adminView(c));
    }
    if (r === "export" && method === "GET") {
      const c = await getClient(url.searchParams.get("id")); if (!c) return err("Not found", 404);
      const jobs = await jobsFor(c.id);
      const cols = ["name", "inspectedAt", "sentAt", "status", "decidedAt", "price", "margin", "supplements", "rooms", "siteMin", "writeMin", "addedItems", "addedNote", "verifiedAdded", "usedQC", "usedMacros", "notes"];
      const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv = [cols.join(","), ...jobs.map((j) => cols.map((k) => q(j[k])).join(","))].join("\n");
      return new Response(csv, { headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="${(c.company || c.email).replace(/[^\w.-]+/g, "_")}_metric_log.csv"` } });
    }
    return err("Not found", 404);
  }

  // Client (admins may act on a client with ?client=<id>, e.g. to download files)
  let c;
  if (admin && url.searchParams.get("client")) c = await getClient(url.searchParams.get("client"));
  else c = await getClient(await clientIdForEmail(who.email));
  if (!c) return admin ? err("Pick a client.", 404) : err("We couldn't find your account. Reply to your welcome email and we'll fix it.", 404);

  if (route === "me" && method === "GET") return json({ ...(await clientView(c)), you: who.email, admin });

  // Signed agreement PDF, rebuilt from the signature record made on /start/.
  if (route === "agreement.pdf" && method === "GET") {
    const sig = c.agreement?.signatureId ? await store().get(`signatures/${c.agreement.signatureId}`, { type: "json" }) : null;
    if (!sig) return err("No online signature on file for this account.", 404);
    const pdf = await signedPdf(sig);
    return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${pdfName(sig)}"`, "cache-control": "private, no-store" } });
  }

  if (route === "profile" && method === "POST") {
    const b = await readJson(req);
    if ("name" in b) c.name = str(b.name);
    if ("company" in b) c.company = str(b.company);
    if ("phone" in b) c.phone = str(b.phone, 40);
    if (Array.isArray(b.team)) {
      const team = [...new Set(b.team.map(normEmail).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e !== c.email))].slice(0, 10);
      for (const e of c.team) if (!team.includes(e)) await unindexEmail(e);
      for (const e of team) {
        const owner = await clientIdForEmail(e);
        if (owner && owner !== c.id) return err(`${e} already belongs to another account.`);
        await indexEmail(e, c.id);
      }
      c.team = team;
    }
    await saveClient(c);
    return json(await clientView(c));
  }

  if (route === "jobs-done" && method === "POST") { c.jobsDone = !!(await readJson(req)).done; await saveClient(c); return json(await clientView(c)); }

  // ----- uploads (chunked, so big .esx files fit under the function body limit) -----
  if (route === "upload/start" && method === "POST") {
    const b = await readJson(req);
    const kind = b.kind === "scorecard" ? "scorecard" : "job";
    const name = str(b.name, 160).replace(/[\\/]/g, "_");
    const size = Number(b.size) || 0;
    if (!EXT[kind].test(name)) return err(kind === "job" ? "Jobs must be .esx files (or a .zip of them)." : "Upload a PDF, Excel, CSV, Word or image file.");
    if (size <= 0 || size > MAX_FILE) return err("Files can be up to 200 MB each.");
    if (c.files.length >= MAX_FILES) return err("That's the upload limit for your account. Email us if you need more.");
    const id = newId(12);
    await store().setJSON(`uploads/${c.id}/${id}`, { id, name, size, kind, chunks: Math.ceil(size / CHUNK), startedAt: new Date().toISOString() });
    return json({ fileId: id, chunkSize: CHUNK });
  }
  if (route === "upload/chunk" && method === "PUT") {
    const id = url.searchParams.get("f"), i = Number(url.searchParams.get("i"));
    const meta = await store().get(`uploads/${c.id}/${id}`, { type: "json" });
    if (!meta || !Number.isInteger(i) || i < 0 || i >= meta.chunks) return err("Bad chunk");
    const buf = await req.arrayBuffer();
    if (buf.byteLength > CHUNK) return err("Chunk too big");
    await store().set(`files/${c.id}/${id}/${i}`, buf);
    return json({ ok: true });
  }
  if (route === "upload/finish" && method === "POST") {
    const { fileId } = await readJson(req);
    const meta = await store().get(`uploads/${c.id}/${fileId}`, { type: "json" });
    if (!meta) return err("Upload not found");
    const have = new Set((await store().list({ prefix: `files/${c.id}/${fileId}/` })).blobs.map((b) => b.key));
    for (let i = 0; i < meta.chunks; i++) if (!have.has(`files/${c.id}/${fileId}/${i}`)) return err("Upload incomplete, please try again.");
    const fresh = await getClient(c.id); // re-read so parallel finishes don't drop files
    fresh.files.push({ id: meta.id, name: meta.name, size: meta.size, kind: meta.kind, chunks: meta.chunks, uploadedAt: new Date().toISOString(), by: who.email });
    if (meta.kind === "scorecard" && fresh.scorecard.status === "not started") { fresh.scorecard.status = "submitted"; fresh.scorecard.submittedAt = new Date().toISOString(); }
    fresh.scorecard.fileIds = fresh.files.filter((f) => f.kind === "scorecard").map((f) => f.id);
    await store().delete(`uploads/${c.id}/${fileId}`);
    await saveClient(fresh);
    return json(await clientView(fresh));
  }
  if (route === "files/delete" && method === "POST") {
    const { fileId } = await readJson(req);
    const f = c.files.find((x) => x.id === fileId); if (!f) return err("File not found", 404);
    for (let i = 0; i < f.chunks; i++) await store().delete(`files/${c.id}/${f.id}/${i}`);
    c.files = c.files.filter((x) => x.id !== fileId);
    c.scorecard.fileIds = c.files.filter((x) => x.kind === "scorecard").map((x) => x.id);
    await saveClient(c);
    return json(await clientView(c));
  }
  const m = route.match(/^files\/([\w]+)\/(\d+)$/);
  if (m && method === "GET") {
    const f = c.files.find((x) => x.id === m[1]); const i = Number(m[2]);
    if (!f || i >= f.chunks) return err("Not found", 404);
    const data = await store().get(`files/${c.id}/${f.id}/${i}`, { type: "arrayBuffer" });
    if (!data) return err("Missing chunk", 404);
    return new Response(data, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
  }

  // ----- scorecard -----
  if (route === "scorecard" && method === "POST") {
    const b = await readJson(req);
    if (c.scorecard.status === "submitted" && !admin && !b.reopen) return err("Your scorecard is already submitted. Email us to change it.");
    c.scorecard.rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, SCORECARD_ROWS).map(cleanScoreRow);
    if (b.figures && typeof b.figures === "object") c.figures = Object.fromEntries(FIGURES.map((k) => [k, numOrBlank(b.figures[k])]));
    c.scorecard.status = b.submit ? "submitted" : "draft";
    if (b.submit) c.scorecard.submittedAt = new Date().toISOString();
    await saveClient(c);
    return json(await clientView(c));
  }

  // ----- scheduling -----
  if (route === "day1" && method === "POST") {
    const at = isoOrBlank((await readJson(req)).at);
    if (!at) return err("Pick the date and time you booked.");
    c.day1 = { at, setBy: "client" };
    await saveClient(c);
    return json(await clientView(c));
  }
  if (route === "review" && method === "POST") {
    const b = await readJson(req);
    const r = c.reviews.find((x) => x.n === Number(b.n)); if (!r) return err("Unknown review");
    r.at = isoOrBlank(b.at) || null;
    await saveClient(c);
    return json(await clientView(c));
  }

  // ----- metric log -----
  if (route === "log" && method === "POST") {
    const b = await readJson(req);
    const id = /^[\w]{6,20}$/.test(b.id || "") ? b.id : newId(10);
    const key = `jobs/${c.id}/${id}`;
    const old = (await store().get(key, { type: "json" })) || { id, createdAt: new Date().toISOString(), by: who.email };
    const j = { ...old, ...cleanJob(b), id, updatedAt: new Date().toISOString() };
    if (!j.name && !j.inspectedAt) return err("Add a job name or the inspection time.");
    if (j.sentAt && j.inspectedAt && new Date(j.sentAt) < new Date(j.inspectedAt)) return err("The estimate can't be sent before you arrived. Check the two times.");
    if (j.sentAt) j.clock = null;
    await store().setJSON(key, j);
    return json(await clientView(c));
  }
  // One tap on the job clock. The page sends the time of the tap, so a tap made with no signal still counts from when it happened.
  if (route === "log/clock" && method === "POST") {
    const b = await readJson(req);
    const at = isoOrBlank(b.at);
    if (!/^[\w]{6,20}$/.test(b.id || "") || !ACTS.includes(b.act) || !at || new Date(at) > Date.now() + 5 * 60000) return err("Bad clock entry");
    const key = `jobs/${c.id}/${b.id}`;
    const old = await store().get(key, { type: "json" });
    if (!old && b.act !== "arrive") return err("That job is no longer in your log.", 404);
    const j = clockStep(old || { ...cleanJob({ name: b.name }), id: b.id, createdAt: new Date().toISOString(), by: who.email }, b.act, at);
    if (j !== old) await store().setJSON(key, { ...j, updatedAt: new Date().toISOString() });
    return json(await clientView(c));
  }
  if (route === "log/delete" && method === "POST") {
    const { id } = await readJson(req);
    if (/^[\w]{6,20}$/.test(id || "")) await store().delete(`jobs/${c.id}/${id}`);
    return json(await clientView(c));
  }

  return err("Not found", 404);
};
