// Client records, onboarding tasks, and metric math for the client portal.
import crypto from "node:crypto";
import { store, listKeys, edit } from "./store.mjs";
import { clockFor, startIfReady, today as edifyDay } from "./build.mjs";

export const TARGETS = { turnaroundHours: 2, closeRate: 95, margin: 43 };
export const JOBS_GOAL = 20;      // .esx jobs we ask for (up to 25 macros)
export const SCORECARD_ROWS = 20; // the same 20 best jobs uploaded as .esx (sets the baseline)
export const REVIEWS = 4;         // weekly reviews; the last is the close-and-review session

export const newId = (n = 10) => crypto.randomBytes(n).toString("base64url").replace(/[-_]/g, "").slice(0, n).padEnd(n, "x");
export const normEmail = (e) => String(e || "").trim().toLowerCase();
const now = () => new Date().toISOString();

export function blankClient({ email, name = "", company = "", phone = "" }) {
  return {
    id: newId(), email: normEmail(email), name, company, phone, createdAt: now(),
    team: [],                                   // extra sign-in emails for the client's estimators
    deposit: { paid: false, at: null, amount: 0, session: null },
    agreement: { status: "sent", at: null },    // "sent" | "signed"
    files: [],                                  // { id, name, size, kind: "job"|"scorecard"|"walk", chunks, uploadedAt }
    jobsDone: false,                            // client says "that's all my jobs"
    scorecard: { status: "not started", rows: [], fileIds: [], submittedAt: null },
    clock: { startedAt: null, hold: false },    // the 7-day build, see lib/build.mjs
    walk: null,                                 // { at, by, chars, consentAt }: a pasted job walkthrough, its words at walks/<id>
    build: { done: {}, readyAt: null },         // EDIFY-only checklist for the 7 days
    figures: {},  // client-entered baseline figures (agreement 6(b)): grossMargin, monthlyGrossProfit. Estimator time is a fixed $50/hr; never ask payroll.
    baseline: {}, // EDIFY overrides + lock: { hours, margin, monthlyGP, qc, sentAt, confirmedAt }
    balancePaid: false, trainingAttended: null,
    balanceInvoice: null,                       // { id, url, at } once EDIFY sends it, on completion
    day1: { at: null, setBy: null },
    reviews: Array.from({ length: REVIEWS }, (_, i) => ({ n: i + 1, at: null, done: false })),
    plan: "",       // personal plan shown to the client
    strategy: "",   // EDIFY-only notes
    revealed: false, // show baseline vs. current results to the client (final review)
    archived: false,
  };
}

const READ = new WeakMap(); // each record as it was read
export async function getClient(id) { const c = id ? await store().get(`clients/${id}`, { type: "json" }) : null; if (c) READ.set(c, JSON.stringify(c)); return c; }
// Writes only the parts this request changed, onto the record as it stands now. A slow page save can't bring back a person who was just removed.
export async function saveClient(c) {
  c.updatedAt = now(); const was = READ.has(c) ? JSON.parse(READ.get(c)) : null, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const next = await edit(`clients/${c.id}`, (cur) => { if (!cur || !was) return { ...c }; for (const k of new Set([...Object.keys(c), ...Object.keys(was)])) if (k !== "rev" && !same(c[k], was[k])) { if (k in c) cur[k] = c[k]; else delete cur[k]; } return cur; });
  for (const k of Object.keys(c)) if (!(k in next)) delete c[k];
  Object.assign(c, next); READ.set(c, JSON.stringify(c)); return c;
}
export async function clientIdForEmail(email) { return (await store().get(`emails/${normEmail(email)}`, { type: "json" }))?.id || null; }
export async function clientForEmail(email) { return getClient(await clientIdForEmail(email)); }
export async function indexEmail(email, id) { await store().setJSON(`emails/${normEmail(email)}`, { id }); }
export async function unindexEmail(email) { await store().delete(`emails/${normEmail(email)}`); }

export async function createClient(fields) {
  const existing = await clientForEmail(fields.email);
  if (existing) return { client: existing, created: false };
  const c = blankClient(fields);
  await saveClient(c);
  await indexEmail(c.email, c.id);
  return { client: c, created: true };
}

export async function allClients() {
  const keys = await listKeys("clients/");
  return (await Promise.all(keys.map((k) => store().get(k, { type: "json" })))).filter(Boolean);
}

// "Spots left" on the site: ten founding spots, minus clients who paid their deposit with real money at Stripe.
// Test checkouts (cs_test_...) and clients added by hand never count. Set a refunded client's deposit to "Not paid" in the admin to reopen a spot.
export const SPOTS = 10;
export async function spotsLeft() {
  const paid = (await allClients()).filter((c) => c.deposit?.paid && String(c.deposit.session || "").startsWith("cs_live_"));
  return Math.max(0, SPOTS - paid.length);
}

export async function jobsFor(clientId) {
  const keys = await listKeys(`jobs/${clientId}/`);
  const rows = (await Promise.all(keys.map((k) => store().get(k, { type: "json" })))).filter(Boolean);
  return rows.sort((a, b) => String(b.inspectedAt || b.createdAt).localeCompare(String(a.inspectedAt || a.createdAt)));
}

// ---------- program calendar ----------
export function businessDaysFrom(isoDate, count) {
  if (!isoDate) return [];
  const d = new Date(String(isoDate).slice(0, 10) + "T12:00:00Z");
  const out = [];
  while (out.length < count) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
export const trainingDays = (c) => businessDaysFrom(c.day1?.at, 3);
export function programDay(c, today = new Date()) {
  if (!c.day1?.at) return null;
  const start = new Date(String(c.day1.at).slice(0, 10) + "T00:00:00Z");
  const t = new Date(today.toISOString().slice(0, 10) + "T00:00:00Z");
  return Math.floor((t - start) / 86400000) + 1; // Day 1 = first training day
}

// ---------- tasks ----------
export const walkIn = (c) => !!c.walk?.at || c.files.some((f) => f.kind === "walk");
// Starts the 7-day clock when the last thing it needs is in. Returns true the one time it starts.
export const startClock = (c) => startIfReady(c, tasksFor(c).onboarding);
export function tasksFor(c, jobCount = 0) {
  const jobFiles = c.files.filter((f) => f.kind === "job").length;
  const scoreFile = c.files.some((f) => f.kind === "scorecard");
  const signed = c.agreement.status === "signed", jobsDone = jobFiles >= JOBS_GOAL || (!!c.jobsDone && jobFiles > 0);
  const onboarding = [
    { id: "agreement", title: "Sign your client agreement", detail: signed ? `Signed online${c.agreement.at ? ` on ${String(c.agreement.at).slice(0, 10)}` : ""}. Your signed copy is in your toolkit below.` : "Read it and sign online. It takes about five minutes.", done: signed },
    { id: "deposit", title: "Pay your 50% deposit", detail: c.deposit.paid ? "Paid at checkout." : "$1,250 at secure Stripe checkout, right after you sign.", done: !!c.deposit.paid },
    { id: "jobs", title: `Upload your ${JOBS_GOAL} best estimates (.esx)`, detail: `${jobFiles} of ${JOBS_GOAL} uploaded.${jobsDone ? "" : " Make a copy of each one and take the homeowner and claim info out first."}`, done: jobsDone, progress: Math.min(1, jobFiles / JOBS_GOAL) },
    { id: "scorecard", title: "Fill in your scorecard", detail: `The numbers for those same ${SCORECARD_ROWS} jobs. They show us where you'll gain the most.`, done: c.scorecard.status === "submitted" || (scoreFile && c.scorecard.status !== "draft") },
    { id: "walk", title: "Record one job walkthrough", detail: "Your phone is fine. Talk the work out loud the way you always do, so Second Chair learns your words.", done: walkIn(c) },
  ];
  const clock = clockFor(c, onboarding);
  const open = !!clock.startedAt || !!c.day1.at;
  onboarding.push({ id: "day1", title: "Schedule your Day 1", detail: open ? "Pick the start of your 3 live virtual training days (1 hour a day)." : "Opens as soon as your estimates and scorecard are in.", done: !!c.day1.at, locked: !open });
  const tdays = trainingDays(c);
  const today = edifyDay();
  const program = [
    ...[1, 2, 3].map((n) => ({ id: `train${n}`, title: `Virtual training Day ${n}: ${["Quality", "Profit", "Speed"][n - 1]}`, detail: tdays[n - 1] ? tdays[n - 1] : "Set when you schedule Day 1.", done: !!tdays[n - 1] && tdays[n - 1] < today })),
    { id: "log", title: "Log every new job in your metric log", detail: `${jobCount} job${jobCount === 1 ? "" : "s"} logged so far.`, done: false, ongoing: true },
    ...c.reviews.map((r) => ({ id: `review${r.n}`, title: r.n === REVIEWS ? `Week ${r.n}: Final close and review (video call)` : `Week ${r.n} review (video call)`, detail: r.at ? r.at.replace("T", " at ") : "Not scheduled yet.", done: !!r.done, scheduled: !!r.at })),
  ];
  const left = onboarding.filter((t) => !t.done).length;
  return { onboarding, program, onboardingLeft: left, clock };
}

// ---------- metrics ----------
// Terms below follow Client Services agreement v1.5, Section 6 (see /legal/agreement/#s6).
export const PAYBACK = {
  target: 2500,            // "Make your $2,500 back in 30 days, or you don't pay."
  hourRate: 50,            // 6(c): fixed $50 per estimator hour, never the client's payroll
  minJobs: 8,              // 6(e)(3): at least 8 qualifying jobs logged Day 1 to Day 30
  logWithinHours: 24,      // 6(e)(3): every qualifying job logged within 24 h of sending
  qualifyingMin: 5000, qualifyingMax: 100000,   // 6(h): $5K to $100K
  qualifyingLoss: ["Water", "Fire", "Mold"],     // 6(h): residential water, fire or mold
  refundRequestDay: 44, extensionRequestDay: 65, // 6(g)
};
export const LOSS_TYPES = ["Water", "Fire", "Mold", "Storm", "Other"];

const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const clean = (xs) => xs.filter((x) => x !== null && Number.isFinite(x));
const avg = (xs) => { const v = clean(xs); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
export const median = (xs) => { const v = clean(xs).sort((a, b) => a - b); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const hoursBetween = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 3600000 : null);
const daysBetween = (a, b) => (a && b ? (new Date(String(b).slice(0, 10)) - new Date(String(a).slice(0, 10))) / 86400000 : null);
export const jobHours = (j) => { const h = hoursBetween(j.inspectedAt, j.sentAt); return h !== null && h >= 0 ? h : null; };

// Metric-log entries: { name, lossType, inspectedAt, sentAt (datetime), status pending|approved|lost, decidedAt (date),
//   price, margin, supplements, rooms, notes } plus EDIFY-only { verifiedAdded, signedOnFile, excluded }.
export function logStats(jobs) {
  const t = jobs.map(jobHours);
  const approved = jobs.filter((j) => j.status === "approved");
  const decided = jobs.filter((j) => j.status === "approved" || j.status === "lost");
  const within = clean(t);
  return {
    jobs: jobs.length,
    turnaroundHours: median(t),
    within2h: within.length ? (100 * within.filter((h) => h <= TARGETS.turnaroundHours).length) / within.length : null,
    closeRate: decided.length ? (100 * approved.length) / decided.length : null,
    margin: avg(approved.map((j) => num(j.margin))),
    daysToApproval: avg(approved.map((j) => { const d = daysBetween(j.sentAt, j.decidedAt); return d !== null && d >= 0 ? d : null; })),
    supplements: avg(jobs.map((j) => num(j.supplements))),
    avgPrice: avg(jobs.map((j) => num(j.price))),
    approvedValue: approved.reduce((s, j) => s + (num(j.price) || 0), 0),
    rooms: avg(jobs.map((j) => num(j.rooms))),
  };
}

// Scorecard Submittal rows (same columns as EDIFY_Scorecard_Submittal.pdf), one per uploaded .esx job:
// { name, lossType, rooms, inspected (date), hours (inspection to estimate sent), days (estimate sent to approval),
//   supplements, price, margin, notes }
export const SCORE_FIELDS = ["lossType", "rooms", "inspected", "hours", "days", "supplements", "price", "margin"];
export function scorecardStats(rows) {
  const filled = rows.filter((r) => r && SCORE_FIELDS.some((k) => r[k] !== "" && r[k] !== null && r[k] !== undefined));
  const turn = filled.map((r) => num(r.hours));
  const within = clean(turn);
  return {
    jobs: filled.length,
    turnaroundHours: median(turn),
    within2h: within.length ? (100 * within.filter((h) => h <= TARGETS.turnaroundHours).length) / within.length : null,
    closeRate: null,
    margin: avg(filled.map((r) => num(r.margin))),
    daysToApproval: avg(filled.map((r) => num(r.days))),
    supplements: avg(filled.map((r) => num(r.supplements))),
    avgPrice: avg(filled.map((r) => num(r.price))),
    approvedValue: filled.reduce((s, r) => s + (num(r.price) || 0), 0),
    rooms: avg(filled.map((r) => num(r.rooms))),
    completeness: filled.length ? (100 * filled.reduce((s, r) => s + SCORE_FIELDS.filter((k) => r[k] !== "" && r[k] != null).length, 0)) / (filled.length * SCORE_FIELDS.length) : 0,
  };
}

// 6(b): the four baseline items. Hours come from the 20 scorecard jobs; margin and monthly gross profit from the
// figures the client enters; the QC Checklist score is set by EDIFY. EDIFY can override any value before locking.
export function proposedBaseline(c) {
  const s = scorecardStats(c.scorecard?.rows || []);
  const f = c.figures || {};
  return { hours: s.turnaroundHours, margin: num(f.grossMargin) ?? s.margin, monthlyGP: num(f.monthlyGrossProfit), qc: null };
}
export function baselineFor(c) {
  const p = proposedBaseline(c), b = c.baseline || {};
  const pick = (k) => (num(b[k]) !== null ? num(b[k]) : p[k]);
  return { hours: pick("hours"), margin: pick("margin"), monthlyGP: pick("monthlyGP"), qc: pick("qc"), sentAt: b.sentAt || null, confirmedAt: b.confirmedAt || null, locked: !!(b.sentAt) };
}

export const isQualifying = (j) => {
  if (j.excluded) return false;
  const p = num(j.price);
  if (p !== null && (p < PAYBACK.qualifyingMin || p > PAYBACK.qualifyingMax)) return false;
  if (j.lossType && !PAYBACK.qualifyingLoss.includes(j.lossType)) return false;
  return true;
};

// 6(c)-(e): the Payback Score for the window bootcamp Day 1 through Day 30.
export function payback(c, jobs, today = new Date()) {
  const B = baselineFor(c);
  const days = c.day1?.at ? businessDaysFrom(c.day1.at, 1) : [];
  const start = days[0] || null;
  const end = start ? new Date(new Date(start + "T12:00:00Z").getTime() + 29 * 86400000).toISOString().slice(0, 10) : null;
  const inWindow = (j) => { const d = String(j.sentAt || "").slice(0, 10); return start && d && d >= start && d <= end; };
  const q = jobs.filter((j) => inWindow(j) && isQualifying(j));
  const sent = q.filter((j) => j.sentAt);
  const day30Hours = median(sent.map(jobHours));
  const hoursPerEstimate = B.hours !== null && day30Hours !== null ? B.hours - day30Hours : null;
  const hoursSaved = hoursPerEstimate !== null ? hoursPerEstimate * sent.length : null;
  const hoursValue = hoursSaved !== null ? hoursSaved * PAYBACK.hourRate : null;
  const marginPct = B.margin !== null ? B.margin / 100 : null;
  const added = q.reduce((s, j) => s + (num(j.verifiedAdded) || 0), 0);
  const profitFound = marginPct !== null ? added * marginPct : null;
  const signed = q.filter((j) => j.status === "approved" && j.signedOnFile);
  const signedValue = signed.reduce((s, j) => s + (num(j.price) || 0), 0);
  const closeGP = marginPct !== null && B.monthlyGP !== null ? Math.max(0, signedValue * marginPct - B.monthlyGP) : null;
  const parts = [hoursValue, profitFound, closeGP];
  const score = parts.every((x) => x !== null) ? parts.reduce((a, b) => a + b, 0) : null;
  const late = q.filter((j) => j.sentAt && j.createdAt && hoursBetween(j.sentAt, j.createdAt) > PAYBACK.logWithinHours);
  const reviewsDone = (c.reviews || []).filter((r) => r.done).length;
  const dayN = start ? Math.floor((new Date(today.toISOString().slice(0, 10)) - new Date(start)) / 86400000) + 1 : null;
  const conditions = [
    { id: "paid", label: "Deposit paid", ok: c.deposit?.paid === true ? true : null },
    { id: "training", label: "Estimators attended all three bootcamp hours", ok: c.trainingAttended === true ? true : c.trainingAttended === false ? false : null },
    { id: "jobs", label: `At least ${PAYBACK.minJobs} qualifying jobs logged, Day 1 to Day 30`, ok: q.length >= PAYBACK.minJobs, note: `${q.length} logged` },
    { id: "late", label: `Every qualifying job logged within ${PAYBACK.logWithinHours} hours of sending`, ok: late.length === 0, note: late.length ? `${late.length} late` : "none late" },
    { id: "reviews", label: "Every weekly review attended (or rescheduled 24 h ahead)", ok: reviewsDone >= (c.reviews || []).length ? true : null, note: `${reviewsDone} of ${(c.reviews || []).length} marked done` },
    { id: "baseline", label: "Baseline sent in writing before Day 1", ok: B.locked && (!start || String(B.sentAt).slice(0, 10) <= start) ? true : B.locked ? false : null },
  ];
  return {
    baseline: B, window: { start, end, day: dayN },
    counts: { qualifying: q.length, sent: sent.length, signed: signed.length, late: late.length },
    day30Hours, hoursPerEstimate, hoursSaved, hoursValue, verifiedAdded: added, profitFound, signedValue, closeGP,
    score, target: PAYBACK.target, passes: score !== null ? score >= PAYBACK.target : null,
    capacityHours: hoursSaved, conditions,
    deadlines: start ? { refundBy: addDays(start, PAYBACK.refundRequestDay - 1), extensionRefundBy: addDays(start, PAYBACK.extensionRequestDay - 1) } : null,
    rate: PAYBACK.hourRate,
  };
}
const addDays = (iso, n) => new Date(new Date(iso + "T12:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);

// Internal grades (A best). Lower-is-better metrics use ascending cut-offs.
const CUTS = {
  turnaroundHours: { low: true, cuts: [2, 24, 48, 96] },
  daysToApproval: { low: true, cuts: [3, 7, 14, 30] },
  supplements: { low: true, cuts: [0.5, 1, 2, 3] },
  margin: { low: false, cuts: [43, 38, 33, 28] },
  closeRate: { low: false, cuts: [95, 85, 70, 55] },
};
export function grade(metric, value) {
  const c = CUTS[metric]; if (!c || value === null || value === undefined) return null;
  const i = c.cuts.findIndex((cut) => (c.low ? value <= cut : value >= cut));
  return "ABCD"[i] || "F";
}
export function gradeAll(stats) {
  const g = {}; let pts = 0, n = 0;
  for (const k of Object.keys(CUTS)) { g[k] = grade(k, stats[k]); if (g[k]) { pts += { A: 4, B: 3, C: 2, D: 1, F: 0 }[g[k]]; n++; } }
  g.overall = n ? "FDCBA"[Math.round(pts / n)] : null;
  return g;
}
