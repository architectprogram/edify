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
    figures: {},  // client-entered starting figures: closeRate. Estimator time is a fixed $50/hr; never ask payroll.
    baseline: {}, // EDIFY overrides + lock: { hours, closeRate, margin, monthlyGP, qc, sentAt, confirmedAt }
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
export const LOSS_TYPES = ["Water", "Fire", "Mold", "Storm", "Remodel", "Other"];

const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const clean = (xs) => xs.filter((x) => x !== null && Number.isFinite(x));
const avg = (xs) => { const v = clean(xs); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
export const median = (xs) => { const v = clean(xs).sort((a, b) => a - b); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const hoursBetween = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 3600000 : null);
// Two different clocks. jobHours = arrival to sent, including nights and waiting: how fast the customer gets an estimate.
// workHours = minutes on site + minutes writing: the only hours that may be valued at $50.
export const jobHours = (j) => { const h = hoursBetween(j.inspectedAt, j.sentAt); return h !== null && h >= 0 ? h : null; };
export const workHours = (j) => (num(j.siteMin) > 0 && num(j.writeMin) > 0 ? (num(j.siteMin) + num(j.writeMin)) / 60 : null);

// Metric-log entries, the nine stats: { lossType, rooms, location (city), siteMin, writeMin, status pending|approved|lost,
//   trades, pmBudget, price } plus { name (job number), usedQC (the quality guardrail), inspectedAt, sentAt, clock }
//   and EDIFY-only { verifiedAdded, signedOnFile, excluded }.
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
    decided: decided.length, signed: approved.length,
    trades: avg(jobs.map((j) => num(j.trades))),
    avgPrice: avg(jobs.map((j) => num(j.price))),
    approvedValue: approved.reduce((s, j) => s + (num(j.price) || 0), 0),
    rooms: avg(jobs.map((j) => num(j.rooms))),
  };
}

// Scorecard rows (same columns as EDIFY_Scorecard_Submittal.pdf), one per uploaded .esx job. The same stats as the metric log,
// so before and after compare like for like. Close rate is one figure: these are their best jobs, so nearly all were signed.
export const SCORE_FIELDS = ["lossType", "rooms", "location", "siteMin", "writeMin", "trades", "pmBudget", "price"];
export function scorecardStats(rows, figures = {}) {
  const filled = rows.filter((r) => r && SCORE_FIELDS.some((k) => r[k] !== "" && r[k] !== null && r[k] !== undefined));
  const budget = filled.filter((r) => r.pmBudget === "Y" || r.pmBudget === "N");
  return {
    jobs: filled.length,
    workHours: median(filled.map(workHours)),
    closeRate: num(figures.closeRate),
    pmBudget: budget.length ? (100 * budget.filter((r) => r.pmBudget === "Y").length) / budget.length : null,
    trades: avg(filled.map((r) => num(r.trades))),
    avgPrice: avg(filled.map((r) => num(r.price))),
    approvedValue: filled.reduce((s, r) => s + (num(r.price) || 0), 0),
    rooms: avg(filled.map((r) => num(r.rooms))),
    completeness: filled.length ? (100 * filled.reduce((s, r) => s + SCORE_FIELDS.filter((k) => r[k] !== "" && r[k] != null).length, 0)) / (filled.length * SCORE_FIELDS.length) : 0,
  };
}

// Starting numbers. Hours per estimate and average job size come from the 20 scorecard jobs; close rate and usual margin are the
// client's two figures. Monthly gross profit is not asked for; EDIFY can enter it while agreement v1.2 is in force.
export function proposedBaseline(c) {
  const s = scorecardStats(c.scorecard?.rows || []);
  const f = c.figures || {};
  return { hours: s.workHours, closeRate: num(f.closeRate), avgPrice: s.avgPrice, margin: num(f.grossMargin), monthlyGP: num(f.monthlyGrossProfit), qc: null };
}
export function baselineFor(c) {
  const p = proposedBaseline(c), b = c.baseline || {};
  const pick = (k) => (num(b[k]) !== null ? num(b[k]) : p[k]);
  return { hours: pick("hours"), closeRate: pick("closeRate"), avgPrice: pick("avgPrice"), margin: pick("margin"), monthlyGP: pick("monthlyGP"), qc: pick("qc"), sentAt: b.sentAt || null, confirmedAt: b.confirmedAt || null, locked: !!(b.sentAt) };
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
// ---------- the headline score ----------
// Sales per estimating hour = close rate x average job size / hours per estimate. Run on the starting numbers and again since Day 1.
// The number of estimates cancels out, so a slow month for leads can't move it. Margin is a guardrail and is never part of the score.
export const salesPerHour = ({ hours, closeRate, avgPrice }) =>
  [hours, closeRate, avgPrice].some((x) => x === null || x === undefined) || hours <= 0 ? null : ((closeRate / 100) * avgPrice) / hours;
export function score(before, after) {
  const was = salesPerHour(before), now = salesPerHour(after);
  return { before: was, now, times: was > 0 && now !== null ? now / was : null,
    target: salesPerHour({ hours: TARGETS.turnaroundHours, closeRate: TARGETS.closeRate, avgPrice: before.avgPrice }) };
}

// ---------- what the client sees every day ----------
const DAY = 86400000;
// Sales per estimating hour, speed, close rate and job size since Day 1 (every job so far, before that), next to where they started,
// plus the two guardrails. Only qualifying jobs count, so every number on the screen comes from the same jobs.
export function progress(c, jobs, today = new Date()) {
  const B = baselineFor(c), day1 = trainingDays(c)[0] || null;
  const started = !!day1 && programDay(c, today) >= 1;
  const all = jobs.filter((j) => j.sentAt && (!started || String(j.sentAt).slice(0, 10) >= day1)), sent = all.filter(isQualifying);
  const s = logStats(sent), timed = sent.filter((j) => workHours(j) !== null);
  // Estimates timed by the job clock rather than typed in: before Day 1 (a measured baseline) and since.
  const early = day1 ? jobs.filter((j) => j.sentAt && String(j.sentAt).slice(0, 10) < day1 && isQualifying(j)) : [];
  const clocked = (xs) => { const t = xs.filter((j) => j.timed && workHours(j) !== null); return { count: t.length, hours: median(t.map(workHours)) }; };
  const signed = sent.filter((j) => j.status === "approved");
  const saved = started && B.hours !== null && timed.length ? timed.reduce((t, j) => t + B.hours - workHours(j), 0) : null;
  return {
    started, since: started ? day1 : null, sent: sent.length, skipped: all.length - sent.length,
    score: score(B, { hours: s.workHours, closeRate: s.closeRate, avgPrice: s.avgPrice }),
    size: { now: s.avgPrice, before: B.avgPrice },
    speed: { now: s.workHours, before: B.hours, target: TARGETS.turnaroundHours, count: timed.length,
      faster: B.hours > 0 && s.workHours !== null ? 100 * (1 - s.workHours / B.hours) : null, clocked: { before: clocked(early), now: clocked(sent) } },
    close: { now: s.closeRate, before: B.closeRate, target: TARGETS.closeRate, signed: s.signed, decided: s.decided },
    saved: { hours: saved, dollars: saved === null ? null : saved * PAYBACK.hourRate, rate: PAYBACK.hourRate },
    guard: { checked: sent.filter((j) => j.usedQC).length, sent: sent.length, budgets: signed.filter((j) => j.pmBudget === "Y").length, signed: signed.length, margin: B.margin },
  };
}

// The one thing worth doing next. kind tells the page which words to use.
export function nextMove(c, jobs, today = new Date()) {
  const B = baselineFor(c);
  const need = { hours: B.hours === null, close: B.closeRate === null, size: B.avgPrice === null };
  if (Object.values(need).some(Boolean)) return { kind: "baseline", locked: c.scorecard?.status === "submitted", ...need };
  const open = jobs.filter((j) => j.sentAt && j.status === "pending" && today - new Date(j.sentAt) > 7 * DAY);
  if (open.length) return { kind: "follow", count: open.length, value: open.reduce((s, j) => s + (num(j.price) || 0), 0), days: Math.floor(Math.max(...open.map((j) => today - new Date(j.sentAt))) / DAY) };
  const recent = jobs.filter((j) => j.sentAt && today - new Date(j.sentAt) <= 30 * DAY);
  if (!recent.length) return { kind: "first" };
  const untimed = recent.filter((j) => workHours(j) === null);
  if (untimed.length) return { kind: "minutes", count: untimed.length, id: untimed[0].id };
  const noQC = recent.filter((j) => !j.usedQC).length;
  if (noQC) return { kind: "qc", count: noQC, of: recent.length };
  const work = median(recent.map(workHours)), sit = median(recent.map((j) => (jobHours(j) === null ? null : Math.max(0, jobHours(j) - workHours(j)))));
  if (sit !== null && sit > work && sit + work > TARGETS.turnaroundHours) return { kind: "sitting", sit, work };
  const site = median(recent.map((j) => num(j.siteMin))), write = median(recent.map((j) => num(j.writeMin)));
  if (work > TARGETS.turnaroundHours) return write >= site ? { kind: "writing", min: write } : { kind: "site", min: site };
  const noBudget = recent.filter((j) => j.status === "approved" && j.pmBudget !== "Y");
  if (noBudget.length) return { kind: "budget", count: noBudget.length, id: noBudget[0].id };
  return { kind: "good" };
}
const addDays = (iso, n) => new Date(new Date(iso + "T12:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);

// Internal grades (A best). Lower-is-better metrics use ascending cut-offs.
const CUTS = {
  workHours: { low: true, cuts: [2, 3, 5, 8] },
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
