// Second Chair job files. desk/<clientId>/<jobId> = one job, front door to signature.
// deskruns/<clientId>/<runId> = one AI request.
import { store, listKeys } from "../store.mjs";
import { newId } from "../clients.mjs";
import { now, land, blankJob } from "./patch.mjs";
import { brief, shopMemory, shapeCo } from "../../../../site/portal/desk/logic.js";
import { run, plainError } from "./ai.mjs";
import { shape, rhythmFor, landRhythm } from "./rhythm.mjs";

export const STEPS = ["people", "scope", "items", "handoff", "read", "send", "reply", "nudge", "learn"];
export const MONTHLY_RUNS = () => Number(process.env.DESK_MONTHLY_RUNS) || 600;
const KEEP_DAYS = 90; // the walkthrough text is erased this long after a job is signed or lost
const key = (c, id) => `desk/${c}/${id}`;
const okId = (id) => /^[A-Za-z0-9]{6,20}$/.test(String(id || ""));

export const getJob = async (c, id) => (okId(id) ? store().get(key(c, id), { type: "json" }) : null);
export const saveJob = async (c, j) => { j.updatedAt = now(); await store().setJSON(key(c, j.id), j); return j; };

export async function allJobs(c) {
  const rows = (await Promise.all((await listKeys(`desk/${c}/`)).map((k) => store().get(k, { type: "json" })))).filter(Boolean);
  for (const j of rows) if (j.transcript && j.outcomeAt && Date.now() - Date.parse(j.outcomeAt) > KEEP_DAYS * 864e5) { j.transcript = ""; j.erased = true; await saveJob(c, j); }
  return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
// The list never carries walkthrough text.
export const slim = ({ transcript, notes, ...j }) => ({ ...j, hasTranscript: !!transcript, hasNotes: !!notes });

export async function createJob(c, client, by) {
  return saveJob(c, blankJob(newId(12), client.company || "", by));
}

// A sent estimate goes straight into the client's metric log, so nobody types it twice.
export async function logToScorecard(clientId, j, inspectedAt) {
  const k = `jobs/${clientId}/${j.id}`, old = await store().get(k, { type: "json" });
  if (!j.sentAt) { if (old?.source === "desk") await store().delete(k); return; }
  await store().setJSON(k, { margin: "", supplements: "", rooms: "", notes: "", lossType: "", location: "", siteMin: "", writeMin: "", trades: "", pmBudget: "", usedQC: false, createdAt: now(), source: "desk", ...old, ...(j.numbers ? { ...j.numbers, pmBudget: j.numbers.pmBudget ? "Y" : "N" } : {}), id: j.id, name: j.name || "Untitled job", inspectedAt: inspectedAt || j.walkedAt, sentAt: j.sentAt, price: j.price === "" ? old?.price ?? "" : j.price,
    status: j.outcome === "signed" ? "approved" : j.outcome === "lost" ? "lost" : "pending", decidedAt: (j.outcomeAt || "").slice(0, 10) });
}

// deskrhythm/<clientId>/main = how this company works: what they told it, and what it noticed and they agreed to.
export const getRhythm = async (c) => shape(await store().get(`deskrhythm/${c}/main`, { type: "json" }));
export const saveRhythm = async (c, r) => { await store().setJSON(`deskrhythm/${c}/main`, r); return r; };

// deskrhythm/<clientId>/company = the name, logo and color on their handoffs, their goal, and what they keep from each trade.
export const getCo = async (c) => store().get(`deskrhythm/${c}/company`, { type: "json" });
export const saveCo = async (c, v) => { await store().setJSON(`deskrhythm/${c}/company`, v); return v; };
export { shapeCo };

// ---------- AI requests ----------
// The month is the front of every request's id, so counting is one list and two requests at once can't miscount.
const month = () => now().slice(0, 7).replace("-", "");
export const usage = async (c) => ({ runs: (await listKeys(`deskruns/${c}/${month()}`)).length });

export async function queueRun(clientId, j, step, extra = {}) {
  const u = await usage(clientId);
  if (u.runs >= MONTHLY_RUNS()) throw Object.assign(new Error("You've used this month's Second Chair reads. Message EDIFY and we'll raise it."), { status: 429 });
  const r = { id: month() + newId(12), clientId, jobId: j.id, step, extra, status: "queued", createdAt: now() };
  await store().setJSON(`deskruns/${clientId}/${r.id}`, r);
  return r;
}
export const getRun = async (c, id) => (okId(id) ? store().get(`deskruns/${c}/${id}`, { type: "json" }) : null);

export async function doRun(clientId, runId) {
  const r = await getRun(clientId, runId);
  if (!r || r.status !== "queued") return; // each request runs once
  const save = (p) => store().setJSON(`deskruns/${clientId}/${runId}`, Object.assign(r, p));
  await save({ status: "running", startedAt: now() });
  try {
    const rhythm = rhythmFor(await getRhythm(clientId));
    if (r.step === "teach") { // write the scope blind first, then compare it with theirs
      const base = { transcript: r.extra.walk, notes: "" }, shop = { asked: [], lastFocus: "", rhythm };
      const a = await run("scope", base, shop), b = await run("teach", { ...base, mine: r.extra.mine, first: a.result.lines.map(({ room, section, work, size }) => ({ room, section, work, size })) }, shop);
      await saveRhythm(clientId, landRhythm(await getRhythm(clientId), b.result, { from: r.extra.name, example: r.extra }));
      return void await save({ status: "done", result: null, extra: {}, tokens: { in: a.usage.in + b.usage.in, out: a.usage.out + b.usage.out }, finishedAt: now() });
    }
    const jobs = await allJobs(clientId), j = jobs.find((x) => x.id === r.jobId);
    if (!j) throw new Error("job deleted");
    const heard = j.transcript;
    const { result, usage: used } = await run(r.step, brief(j, r.extra), shopMemory(jobs, j.estimator, j.id, rhythm));
    const fresh = await getJob(clientId, r.jobId);
    if (!fresh) throw new Error("job deleted");
    if (fresh.transcript !== heard && !fresh.erased) throw new Error("walkthrough changed while reading");
    if (r.step === "learn") await saveRhythm(clientId, landRhythm(await getRhythm(clientId), result, { from: j.name || "a job" }));
    // Two answers can land in the same second. Write, look again, and write once more if the other one won.
    for (let i = 0, f = fresh; i < 4; i++) {
      const stamp = land(f, r.step, result, r.extra, r.id); if (!stamp) break;
      await saveJob(clientId, f);
      await new Promise((ok) => setTimeout(ok, 250 + 200 * i));
      f = await getJob(clientId, r.jobId); if (!f || f.landed?.[r.step] === r.id) break;
    }
    await save({ status: "done", result: r.step === "nudge" ? result : null, extra: {}, tokens: used, finishedAt: now() });
  } catch (e) {
    console.error("Second Chair", r.step, e.status || "", e.message); // never log job content
    await save({ status: "failed", error: plainError(e), extra: {}, finishedAt: now() });
  }
}
