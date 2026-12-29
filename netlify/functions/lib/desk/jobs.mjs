// Second Chair job files. desk/<clientId>/<jobId> = one job, front door to signature.
// deskruns/<clientId>/<runId> = one AI request.
import { store, listKeys, edit, rows } from "../store.mjs";
import { newId } from "../clients.mjs";
import { now, land, blankJob } from "./patch.mjs";
import { shapeCo } from "../../../../site/portal/desk/logic.js";
import { brief, shopMemory } from "./memory.mjs";
import { run, plainError } from "./ai.mjs";
import { shape, rhythmFor, landRhythm, teaching, example } from "./rhythm.mjs";

export const STEPS = ["people", "scope", "items", "handoff", "read", "send", "reply", "nudge", "learn", "teach"];
export const MONTHLY_RUNS = () => Number(process.env.DESK_MONTHLY_RUNS) || 600;
const KEEP_DAYS = 90; // the walkthrough text is erased this long after a job is signed or lost
const key = (c, id) => `desk/${c}/${id}`;
const okId = (id) => /^[A-Za-z0-9]{6,20}$/.test(String(id || ""));

export const getJob = async (c, id) => (okId(id) ? store().get(key(c, id), { type: "json" }) : null);
// Every change to a job goes through here, so two people saving at the same second both land. fn changes the job as it is right now. A deleted job stays deleted.
export const editJob = async (c, id, fn) => (okId(id) ? edit(key(c, id), async (j) => { if (!j) return null; if ((await fn(j)) === false) return false; j.updatedAt = now(); return j; }) : null);

export async function allJobs(c) {
  const all = await rows(`desk/${c}/`), old = (j) => j.transcript && j.outcomeAt && Date.now() - Date.parse(j.outcomeAt) > KEEP_DAYS * 864e5;
  for (const [i, j] of all.entries()) if (old(j)) all[i] = (await editJob(c, j.id, (x) => { if (!old(x)) return false; x.transcript = ""; x.erased = true; })) || j;
  return all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
// The list never carries walkthrough text.
export const slim = ({ transcript, notes, mine, slots, asking, final, ...j }) => ({ ...j, ...(final ? { final: { at: final.at } } : {}), hasTranscript: !!transcript, hasNotes: !!notes });

export async function createJob(c, client, by) {
  const j = blankJob(newId(12), client.company || "", by); return edit(key(c, j.id), () => ({ ...j, updatedAt: now() }));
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
// The company's macros: [{ id, name, cues }]. Names and spoken words only, never what is inside one.
export const getMacros = async (c) => (await getRhythm(c)).macros;
export const editRhythm = (c, fn) => edit(`deskrhythm/${c}/main`, (r) => fn(shape(r)));

// deskrhythm/<clientId>/company = the name, logo and color on their handoffs, their goal, and what they keep from each trade.
export const getCo = async (c) => store().get(`deskrhythm/${c}/company`, { type: "json" });
export const editCo = (c, fn) => edit(`deskrhythm/${c}/company`, (v) => fn(v));
export { shapeCo };

// ---------- AI requests ----------
// The month is the front of every request's id, so counting is one list and two requests at once can't miscount.
const month = () => now().slice(0, 7).replace("-", "");
export const usage = async (c) => ({ runs: (await listKeys(`deskruns/${c}/${month()}`)).length });

// Two people can press the same button. The first one starts it and the second waits for the same answer, so it's paid for once and neither lands on top of the other.
const SHARED = ["people", "scope", "items", "handoff", "read", "send", "teach"];
export async function claimRun(clientId, jobId, step) {
  const id = month() + newId(12); if (!SHARED.includes(step)) return { id, mine: true };
  const j = await editJob(clientId, jobId, (x) => { const a = x.asking?.[step]; if (a && Date.now() - Date.parse(a.at) < (step === "teach" ? 10 : 6) * 60e3) return false; (x.asking ||= {})[step] = { id, at: now() }; });
  return { id: j.asking[step].id, mine: j.asking[step].id === id };
}
export const dropRun = (clientId, jobId, step, id) => editJob(clientId, jobId, (x) => { if (x.asking?.[step]?.id !== id) return false; delete x.asking[step]; });

export async function queueRun(clientId, j, step, extra = {}, id = month() + newId(12)) {
  const u = await usage(clientId);
  if (u.runs >= MONTHLY_RUNS()) throw Object.assign(new Error("You've used this month's Second Chair reads. Message EDIFY and we'll raise it."), { status: 429 });
  const r = { id, clientId, jobId: j.id, step, extra, status: "queued", createdAt: now() };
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
    const jobs = await allJobs(clientId), j = jobs.find((x) => x.id === r.jobId);
    if (!j) throw new Error("job deleted");
    const heard = j.transcript;
    const { result, usage: used } = await run(r.step, brief(j, r.step === "teach" ? teaching(j) : r.extra), shopMemory(jobs, j.estimator, j.id, rhythmFor(await getRhythm(clientId), j.id), await getCo(clientId)));
    const fresh = await getJob(clientId, r.jobId);
    if (!fresh) throw new Error("job deleted");
    if (fresh.transcript !== heard && !fresh.erased) throw new Error("walkthrough changed while reading");
    if (["learn", "teach"].includes(r.step)) await editRhythm(clientId, (x) => landRhythm(x, result, { from: j.name || "a job", job: j.id, example: r.step === "teach" ? example(j) : null }));
    const done = await editJob(clientId, r.jobId, (f) => { if (f.transcript !== heard && !f.erased) throw new Error("walkthrough changed while reading"); if (f.asking) delete f.asking[r.step]; land(f, r.step, result, r.extra, r.id); });
    if (!done) throw new Error("job deleted");
    await save({ status: "done", result: r.step === "nudge" ? result : null, extra: {}, tokens: used, finishedAt: now() });
  } catch (e) {
    console.error("Second Chair", r.step, e.status || "", e.message); // never log job content
    await dropRun(clientId, r.jobId, r.step, r.id).catch(() => {});
    await save({ status: "failed", error: plainError(e), extra: {}, finishedAt: now() });
  }
}
