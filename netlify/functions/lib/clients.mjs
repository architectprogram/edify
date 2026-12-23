// Client records, onboarding tasks, and metric math for the client portal.
import crypto from "node:crypto";
import { store, listKeys } from "./store.mjs";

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
    files: [],                                  // { id, name, size, kind: "job"|"scorecard", chunks, uploadedAt }
    jobsDone: false,                            // client says "that's all my jobs"
    scorecard: { status: "not started", rows: [], fileIds: [], submittedAt: null },
    figures: {},  // client-entered baseline figures (agreement 6(b)): workHours, grossMargin, monthlyGrossProfit. Estimator time is a fixed $50/hr; never ask payroll.
    baseline: {}, // EDIFY overrides + lock: { hours, margin, monthlyGP, qc, sentAt, confirmedAt }
    balancePaid: false, trainingAttended: null,
    day1: { at: null, setBy: null },
    reviews: Array.from({ length: REVIEWS }, (_, i) => ({ n: i + 1, at: null, done: false })),
    plan: "",       // personal plan shown to the client
    strategy: "",   // EDIFY-only notes
    revealed: false, // show baseline vs. current results to the client (final review)
    archived: false,
  };
}

export async function getClient(id) { return id ? store().get(`clients/${id}`, { type: "json" }) : null; }
export async function saveClient(c) { c.updatedAt = now(); await store().setJSON(`clients/${c.id}`, c); return c; }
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
export function tasksFor(c, jobCount = 0) {
  const jobFiles = c.files.filter((f) => f.kind === "job").length;
  const scoreFile = c.files.some((f) => f.kind === "scorecard");
  const onboarding = [
    { id: "agreement", title: "Sign your client agreement", detail: c.agreement.status === "signed" ? `Signed online${c.agreement.at ? ` on ${String(c.agreement.at).slice(0, 10)}` : ""}. Your signed copy is under Documents.` : "Sign online at edifyconstructionservices.com/start/ before your deposit.", done: c.agreement.status === "signed" },
    { id: "deposit", title: "Pay your 50% deposit", detail: "Paid at checkout.", done: !!c.deposit.paid },
    { id: "jobs", title: `Upload your ${JOBS_GOAL} best jobs (.esx)`, detail: `${jobFiles} of ${JOBS_GOAL} uploaded. These set your baseline, and we build up to 25 custom macros from them.`, done: jobFiles >= JOBS_GOAL || (c.jobsDone && jobFiles > 0), progress: Math.min(1, jobFiles / JOBS_GOAL) },
    { id: "scorecard", title: "Complete your Key Metric Scorecard", detail: `The numbers for the same ${SCORECARD_ROWS} jobs you upload. These set your baseline.`, done: c.scorecard.status === "submitted" || (scoreFile && c.scorecard.status !== "draft") },
    { id: "day1", title: "Schedule your Day 1", detail: "Pick the start of your 3 live virtual training days (1 hour a day).", done: !!c.day1.at },
  ];
  const tdays = trainingDays(c);
  const today = new Date().toISOString().slice(0, 10);
  const program = [
    ...[1, 2, 3].map((n) => ({ id: `train${n}`, title: `Virtual training Day ${n}: ${["Quality", "Profit", "Speed"][n - 1]}`, detail: tdays[n - 1] ? tdays[n - 1] : "Set when you schedule Day 1.", done: !!tdays[n - 1] && tdays[n - 1] < today })),
    { id: "log", title: "Log every new job in your metric log", detail: `${jobCount} job${jobCount === 1 ? "" : "s"} logged so far.`, done: false, ongoing: true },
    ...c.reviews.map((r) => ({ id: `review${r.n}`, title: r.n === REVIEWS ? `Week ${r.n}: Final close and review (video call)` : `Week ${r.n} review (video call)`, detail: r.at ? r.at.replace("T", " at ") : "Not scheduled yet.", done: !!r.done, scheduled: !!r.at })),
  ];
  const left = onboarding.filter((t) => !t.done).length;
  return { onboarding, program, onboardingLeft: left };
}

// ---------- metrics ----------
// Terms below follow Client Services Agreement v1.2, Section 6 (see /legal/agreement/#s6).
export const PAYBACK = {
  target: 3000,            // "Make your $3,000 back in 30 days, or you don't pay."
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
// Two different clocks. jobHours = arrival to sent, including nights and waiting: how fast the customer gets an estimate.
// workHours = minutes on site + minutes writing: the only hours that may be valued at $50.
export const jobHours = (j) => { const h = hoursBetween(j.inspectedAt, j.sentAt); return h !== null && h >= 0 ? h : null; };
export const workHours = (j) => (num(j.siteMin) > 0 && num(j.writeMin) > 0 ? (num(j.siteMin) + num(j.writeMin)) / 60 : null);

// Metric-log entries: { name, lossType, inspectedAt, sentAt (datetime), status pending|approved|lost, decidedAt (date),
//   price, margin, supplements, rooms, notes, siteMin, writeMin, addedItems ($), addedNote, usedQC, usedMacros, clock } plus EDIFY-only { verifiedAdded, signedOnFile, excluded }.
export function logStats(jobs) {
  const t = jobs.map(jobHours);
  const approved = jobs.filter((j) => j.status === "approved");
  const decided = jobs.filter((j) => j.status === "approved" || j.status === "lost");
  const within = clean(t);
  return {
    jobs: jobs.length,
    turnaroundHours: median(t),
    workHours: median(jobs.map(workHours)),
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

// 6(b): the four baseline items. Hours worked per estimate, margin and monthly gross profit are figures the client
// enters (the scorecard's "inspection to sent" hours include nights and waiting, so they measure speed, not labor); the QC Checklist score is set by EDIFY. EDIFY can override any value before locking.
export function proposedBaseline(c) {
  const s = scorecardStats(c.scorecard?.rows || []);
  const f = c.figures || {};
  return { hours: num(f.workHours), margin: num(f.grossMargin) ?? s.margin, monthlyGP: num(f.monthlyGrossProfit), qc: null };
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
  const day30Hours = median(sent.map(workHours));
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
    { id: "paid", label: "Fee paid in full", ok: c.balancePaid === true ? true : null, note: "Mark when the $1,500 balance is paid" },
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
// ---------- what the client sees every day ----------
// A running total, kept separate from the Payback Score: EDIFY confirms the score from the job files on Day 30 (6(d)).
export function moneyBack(c, jobs, today = new Date()) {
  const p = payback(c, jobs, today), B = p.baseline;
  const { start, end } = p.window;
  const inWindow = (j) => { const d = String(j.sentAt || "").slice(0, 10); return start && d >= start && d <= end && isQualifying(j); };
  const waiting = jobs.filter((j) => inWindow(j) && num(j.addedItems) > 0 && num(j.verifiedAdded) === null);
  const waitingValue = waiting.reduce((s, j) => s + num(j.addedItems), 0);
  const signedGP = B.margin !== null ? (p.signedValue * B.margin) / 100 : null;
  const now = p.day30Hours;
  return {
    started: !!start && p.window.day >= 1, start, end, target: p.target, rate: p.rate,
    total: (p.hoursValue || 0) + (p.profitFound || 0) + (p.closeGP || 0),
    hoursValue: p.hoursValue, hoursSaved: p.hoursSaved, hoursBefore: B.hours, hoursNow: now, estimates: p.counts.sent,
    profitFound: p.profitFound, confirmedItems: p.verifiedAdded, margin: B.margin,
    waitingItems: waitingValue, waitingProfit: B.margin !== null ? (waitingValue * B.margin) / 100 : null,
    closeGP: p.closeGP, signedGP, monthlyGP: B.monthlyGP,
    extraEstimates: p.hoursSaved > 0 && now ? Math.floor(p.hoursSaved / now) : 0, // capacity: shown, never counted
    qualifying: p.counts.qualifying, minJobs: PAYBACK.minJobs,
  };
}

const DAY = 86400000;
const share = (xs, f) => (xs.length ? (100 * xs.filter(f).length) / xs.length : null);
// The four vital signs over the last 30 days. state: good | watch | bad | none. "watch" = better than where they started.
export function health(c, jobs, today = new Date()) {
  const recent = jobs.filter((j) => j.sentAt && today - new Date(j.sentAt) <= 30 * DAY);
  const s = logStats(recent), B = baselineFor(c);
  const state = (v, target, low, before) => {
    if (v === null) return "none";
    if (low ? v <= target : v >= target) return "good";
    return before !== null && before !== undefined && (low ? v < before : v > before) ? "watch" : "bad";
  };
  const qc = share(recent, (j) => j.usedQC);
  return {
    count: recent.length, workHours: s.workHours,
    speed: { value: s.turnaroundHours, target: TARGETS.turnaroundHours, state: state(s.turnaroundHours, TARGETS.turnaroundHours, true) },
    margin: { value: s.margin, target: TARGETS.margin, before: B.margin, state: state(s.margin, TARGETS.margin, false, B.margin) },
    quality: { value: qc, target: 100, state: state(qc, 100, false) },
    close: { value: s.closeRate, target: TARGETS.closeRate, state: state(s.closeRate, TARGETS.closeRate, false) },
  };
}

// The one thing worth doing next, most money first. kind tells the page which words to use.
export function nextMove(c, jobs, today = new Date()) {
  const f = c.figures || {}, B = baselineFor(c);
  if (B.hours === null || B.margin === null) return { kind: "baseline", locked: c.scorecard?.status === "submitted", hours: num(f.workHours) === null, margin: B.margin === null };
  const open = jobs.filter((j) => j.sentAt && j.status === "pending" && today - new Date(j.sentAt) > 7 * DAY);
  if (open.length) return { kind: "follow", count: open.length, value: open.reduce((s, j) => s + (num(j.price) || 0), 0), days: Math.floor(Math.max(...open.map((j) => today - new Date(j.sentAt))) / DAY) };
  const recent = jobs.filter((j) => j.sentAt && today - new Date(j.sentAt) <= 30 * DAY);
  if (!recent.length) return { kind: "first" };
  const untimed = recent.filter((j) => workHours(j) === null);
  if (untimed.length) return { kind: "minutes", count: untimed.length, id: untimed[0].id };
  const work = median(recent.map(workHours)), sit = median(recent.map((j) => (jobHours(j) === null ? null : Math.max(0, jobHours(j) - workHours(j)))));
  if (sit !== null && sit > work && sit + work > TARGETS.turnaroundHours) return { kind: "sitting", sit, work };
  const site = median(recent.map((j) => num(j.siteMin))), write = median(recent.map((j) => num(j.writeMin)));
  if (work > TARGETS.turnaroundHours) return write >= site ? { kind: "writing", min: write } : { kind: "site", min: site };
  const noQC = recent.filter((j) => !j.usedQC).length;
  if (noQC) return { kind: "qc", count: noQC, of: recent.length };
  const margin = logStats(recent).margin;
  if (margin !== null && margin < TARGETS.margin) return { kind: "margin", margin };
  return { kind: "good" };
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
