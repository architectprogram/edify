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
    figures: {},  // guarantee baseline inputs (estimator time valued at a fixed $50/hr, never asked): monthlyGrossProfit, estimatesPerMonth, grossMargin, hoursToSubmit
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
    { id: "agreement", title: "Sign your client agreement", detail: "Sent to your inbox through DocuSign.", done: c.agreement.status === "signed" },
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
const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const avg = (xs) => { const v = xs.filter((x) => x !== null && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const hoursBetween = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 3600000 : null);
const daysBetween = (a, b) => (a && b ? (new Date(String(b).slice(0, 10)) - new Date(String(a).slice(0, 10))) / 86400000 : null);

// Metric-log entries: { inspectedAt, sentAt (datetime), status pending|approved|lost, decidedAt (date), price, margin, supplements, rooms }
export function logStats(jobs) {
  const t = jobs.map((j) => { const h = hoursBetween(j.inspectedAt, j.sentAt); return h !== null && h >= 0 ? h : null; });
  const approved = jobs.filter((j) => j.status === "approved");
  const decided = jobs.filter((j) => j.status === "approved" || j.status === "lost");
  const within = t.filter((h) => h !== null);
  return {
    jobs: jobs.length,
    turnaroundHours: avg(t),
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

// Scorecard rows: { name, inspected (date), sent (date), hours (optional), approved (date), supplements, price, margin, rooms }
export function scorecardStats(rows) {
  const filled = rows.filter((r) => r && Object.entries(r).some(([k, v]) => k !== "name" && v !== "" && v !== null && v !== undefined));
  const turn = filled.map((r) => {
    const h = num(r.hours); if (h !== null) return h;
    const d = daysBetween(r.inspected, r.sent); if (d === null || d < 0) return null;
    return d === 0 ? 8 : d * 24; // same day without hours counts as a full workday
  });
  const within = turn.filter((h) => h !== null);
  return {
    jobs: filled.length,
    turnaroundHours: avg(turn),
    within2h: within.length ? (100 * within.filter((h) => h <= TARGETS.turnaroundHours).length) / within.length : null,
    closeRate: null,
    margin: avg(filled.map((r) => num(r.margin))),
    daysToApproval: avg(filled.map((r) => { const d = daysBetween(r.sent, r.approved); return d !== null && d >= 0 ? d : null; })),
    supplements: avg(filled.map((r) => num(r.supplements))),
    avgPrice: avg(filled.map((r) => num(r.price))),
    approvedValue: filled.reduce((s, r) => s + (num(r.price) || 0), 0),
    rooms: avg(filled.map((r) => num(r.rooms))),
    completeness: filled.length ? (100 * filled.reduce((s, r) => s + ["inspected", "sent", "approved", "supplements", "price", "margin", "rooms"].filter((k) => r[k] !== "" && r[k] != null).length, 0)) / (filled.length * 7) : 0,
  };
}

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
