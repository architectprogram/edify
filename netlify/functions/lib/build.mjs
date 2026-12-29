// The 7-day build: what EDIFY makes for a client between "their files are in" and Day 1.
// c.clock = { startedAt, hold } and c.walk = { at, by, chars, consentAt } are written by the client's actions.
// c.build = { done: { step: date }, readyAt, notes } is EDIFY's own page and never goes to the client.
import { brevo, brevoReason, sender, esc } from "./brevo.mjs";
import { shell, btn, SITE } from "./onboarding.mjs";

export const BUILD_DAYS = 7;
// What has to be in before the clock starts, by task id. To hold the clock for the walkthrough too, add "walk".
export const CLOCK_NEEDS = ["agreement", "deposit", "jobs", "scorecard"];
export const MACROS = { goal: 20, max: 25 }; // about 20 is the plan, 25 is the most the agreement promises

export const today = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(d); // EDIFY's day, YYYY-MM-DD
const plus = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const gap = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);

const weekday = (d) => { while ([0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay())) d = plus(d, 1); return d; };

// Where the clock stands. day 1 is the day it started; readyOn is the target, day1From is the first weekday from there, when training can start.
export function clockFor(c, onboarding, now = new Date()) {
  const waiting = onboarding.filter((t) => CLOCK_NEEDS.includes(t.id) && !t.done).map((t) => t.id);
  const k = c.clock || {}, base = { days: BUILD_DAYS, waiting, hold: !!k.hold };
  if (!k.startedAt) return { ...base, startedAt: null, day: null, readyOn: null, day1From: null, ready: false, late: 0 };
  const from = today(new Date(k.startedAt)), day = gap(from, today(now)) + 1, readyOn = plus(from, BUILD_DAYS), day1From = weekday(readyOn), ready = !!c.build?.readyAt;
  return { ...base, startedAt: k.startedAt, day, readyOn, day1From, ready, late: ready ? 0 : Math.max(0, day - BUILD_DAYS) };
}
// Starts the clock the moment the last thing lands. Once it's running, a file taken back or a reopened scorecard doesn't restart it.
export function startIfReady(c, onboarding, now = new Date()) {
  if (c.clock?.startedAt || c.clock?.hold || c.day1?.at) return false;
  if (onboarding.some((t) => CLOCK_NEEDS.includes(t.id) && !t.done)) return false;
  c.clock = { startedAt: now.toISOString(), hold: false };
  return true;
}

// EDIFY's list for the week. auto: ticked by what's on file, not by hand.
export const STEPS = [
  { id: "read", by: 1, title: "Read their 20 estimates", detail: "Open them in your own Xactimate. Note how they write and what keeps coming up." },
  { id: "macros", by: 4, title: `Build about ${MACROS.goal} macros by hand`, detail: "The way they already write. They aren't relearning how to estimate." },
  { id: "names", by: 5, title: "Teach Second Chair their macros", detail: "Macro names and the plain words that call for each one." },
  { id: "walk", by: 5, auto: true, title: "Their job walkthrough is in", detail: "Paste the words into their Second Chair as a job." },
  { id: "test", by: 6, title: "Test Second Chair on that walkthrough", detail: "Did it catch every macro they said out loud? Fix the words it missed." },
  { id: "decks", by: 6, title: "Tune the three training days", detail: "Lead with the day marked under Training focus." },
  { id: "baseline", by: 7, auto: true, title: "Send their baseline in writing", detail: "Tick it in the guarantee card. It has to reach them before Day 1." },
  { id: "call", by: 7, title: "Hold the plan review call", detail: "Up to 60 minutes, before Day 1." },
  { id: "disto", by: 7, title: "Ship the Leica DISTO D2G", detail: "Promised before Day 1." },
];
export function buildView(c, macros = []) {
  const done = c.build?.done || {}, auto = { walk: c.walk?.at || c.files.find((f) => f.kind === "walk")?.uploadedAt || null, baseline: c.baseline?.sentAt || null };
  return { steps: STEPS.map((s) => ({ ...s, done: (s.auto ? auto[s.id] : done[s.id]) || null })), readyAt: c.build?.readyAt || null, macros: { n: macros.length, ...MACROS, names: macros.map((m) => String(m.name || "")).filter(Boolean) } };
}
export function patchBuild(c, p, now = new Date()) {
  const b = { ...(c.build || {}), done: { ...(c.build?.done || {}) } };
  if (p.step && STEPS.some((s) => s.id === p.step && !s.auto)) { if (p.done) b.done[p.step] = b.done[p.step] || now.toISOString(); else delete b.done[p.step]; }
  if ("ready" in p) b.readyAt = p.ready ? b.readyAt || now.toISOString() : null;
  c.build = b;
  if (p.clock === "start") c.clock = { startedAt: now.toISOString(), hold: false };
  if (p.clock === "hold") c.clock = { startedAt: null, hold: true };
  return c;
}

// Which training day deserves the most time. Each day answers for one number on the scorecard, and the furthest from target goes first.
export function focusFor(stats, targets) {
  const v = (k) => (stats[k] === null || stats[k] === undefined ? null : Number(stats[k]));
  const rows = [
    { day: 1, name: "Quality", metric: "Supplements per job", unit: "", value: v("supplements"), target: 0.5, off: (x) => (x - 0.5) / 2.5 },
    { day: 2, name: "Profit", metric: "Job margin", unit: "%", value: v("margin"), target: targets.margin, off: (x) => (targets.margin - x) / 15 },
    { day: 3, name: "Speed", metric: "Hours, inspection to sent", unit: " hrs", value: v("turnaroundHours"), target: targets.turnaroundHours, off: (x) => (x - targets.turnaroundHours) / 94 },
  ].map(({ off, ...r }) => ({ ...r, gap: r.value === null ? null : Math.min(1, Math.max(0, off(r.value))) })); // 1 = as far off as an F on the scorecard's own grades
  const known = rows.filter((r) => r.gap !== null), top = Math.max(0, ...known.map((r) => r.gap));
  return rows.map((r) => ({ ...r, lead: r.gap !== null && top > 0 && r.gap === top }));
}

// ---------- email ----------
export const nice = (d) => new Date(d.length <= 10 ? d + "T12:00:00Z" : d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Chicago" });
const who = (c) => c.company || c.name || c.email;
const hi = (c) => { const f = String(c.name || "").trim().split(/\s+/)[0]; return `<p>${f ? `${esc(f)},` : "Hi,"}</p>`; };
const jobFiles = (c) => c.files.filter((f) => f.kind === "job");
export const clockEmail = (c, clock) => ({ subject: "We have everything. Your build starts now", html: shell(`${hi(c)}
<p>Your estimates and your scorecard are in, so we've started building. For the next seven days we make your macros and shape your three training days around your own numbers.</p>
<p><b>We're aiming for ${esc(nice(clock.readyOn))}.</b> You can put your Day 1 on the calendar now, for ${esc(nice(clock.day1From))} or later.</p>
${c.walk?.at || c.files.some((f) => f.kind === "walk") ? "" : "<p><b>One thing helps us this week:</b> record one job walkthrough and add it to your portal. Talk the work out loud the way you always do. Ask everyone there before you record.</p>"}
${btn(`${SITE}/portal/`, "Open my portal")}
<p>Questions? Just reply to this email.</p>`) });
export const clockAlert = (c, clock) => ({ subject: `7-DAY CLOCK STARTED: ${who(c)}, ready by ${nice(clock.readyOn)}`, html: `<p><b>${esc(who(c))}</b> has everything in. Your seven days started today. Aim to be ready by <b>${esc(nice(clock.readyOn))}</b>.</p>
<p>${jobFiles(c).length} estimate file${jobFiles(c).length === 1 ? "" : "s"} to download and open in your own Xactimate.</p><p><a href="${SITE}/portal/admin/#c=${esc(c.id)}">Open their build</a></p>` });
export const filesAlert = (c) => ({ subject: `ESTIMATES IN: ${who(c)} sent ${jobFiles(c).length} file${jobFiles(c).length === 1 ? "" : "s"}`, html: `<p><b>${esc(who(c))}</b> finished uploading. The files are on their page, ready to download.</p><ul>${jobFiles(c).map((f) => `<li>${esc(f.name)}</li>`).join("")}</ul><p><a href="${SITE}/portal/admin/#c=${esc(c.id)}">Download them</a></p>` });
export const walkAlert = (c) => ({ subject: `WALKTHROUGH IN: ${who(c)}`, html: `<p><b>${esc(who(c))}</b> added a job walkthrough.</p><p><a href="${SITE}/portal/admin/#c=${esc(c.id)}">Read it</a></p>` });

// EDIFY's copies go to NOTIFY_EMAIL, or the inbox clients already write to.
export const inbox = () => process.env.NOTIFY_EMAIL || "edifyconstructionservices@gmail.com";
export async function mail(to, msg, tag) {
  if (process.env.PORTAL_DEV_LINKS === "1") { console.log(`[dev mail] to ${to}: ${msg.subject}`); return true; }
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL) return false;
  try { const r = await brevo("/smtp/email", { sender: sender(), replyTo: sender(), to: [{ email: to }], subject: msg.subject, htmlContent: msg.html, tags: [tag] }); if (!r.ok) console.error("Build mail failed", tag, brevoReason(r)); return r.ok; }
  catch (e) { console.error("Build mail failed", tag, e.message); return false; }
}
export async function tellClock(c, clock) { await Promise.all([mail(c.email, clockEmail(c, clock), "clock-client"), mail(inbox(), clockAlert(c, clock), "clock-edify")]); }
