// Second Chair as a page a new client opens: same screens, same AI instructions, same checks as the portal. Only storage and the AI connection differ.
import { start } from "./desk.js";
import { ask, finish, strip } from "./brain.js";
import { applyPatch, blankJob, land } from "./patch.js";
import { find, shapeCo, patchCo } from "./logic.js";
import { brief, shopMemory } from "./memory.js";
import { qcFor } from "./qc.js";
import { shape, rhythmFor, rhythmView, patchRhythm, landRhythm, teaching, example } from "./rhythm.js";

const copy = (v) => JSON.parse(JSON.stringify(v));
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
const use = (name, ms = 9000) => Promise.race([Promise.resolve(window.claude?.use?.(name) ?? null).catch(() => null), new Promise((r) => setTimeout(() => r(null), ms))]);
const dbP = use("db"), fileP = use("downloads"), sampleP = use("sample"); let dict = null; use("dictation", 60000).then((d) => { dict = d; });

async function think(step, job, shop) {
  const sample = await sampleP;
  if (!sample) throw new Error("Live AI isn't available in this window. Open the page on claude.ai while signed in and try again.");
  const q = ask(step, job, shop), input = `${q.system}\n\n${q.user}\n\nAnswer with one JSON value that matches this JSON Schema exactly. Every field is required. No other text.\n${JSON.stringify(q.schema)}`;
  for (let i = 0; ; i++) {
    try { return finish(step, await sample.json(input, { modelTier: "complex", cache: false }), job); }
    catch (e) {
      if (e?.code === "not_granted" || e?.code === "dismissed") throw new Error("Claude needs your OK to read this. Try again and choose Allow.");
      if (e?.code === "rate_limited") throw new Error("Your Claude account is at its limit for now. Your work is saved. Try again later.");
      if (e?.code === "prompt_too_large") throw new Error("That job walk is too long to read in one go. Cut the small talk out and try again.");
      if (e?.code === "session_expired") throw new Error("You got signed out of Claude. Sign in, then try again. Your work is saved.");
      if (i) throw new Error("That didn't come back right. Your work is saved. Try again.");
    }
  }
}

// ---------- where jobs live ----------
const cloud = () => {
  const c = async () => { const db = await dbP; if (!db) throw new Error("Your saved jobs didn't load. Open this page on claude.ai while signed in."); return db; };
  return { co: async () => { const s = await (await c()).doc("rhythm/company").get(); return s.exists ? copy(s.data()) : {}; }, putCo: async (x) => void (await (await c()).doc("rhythm/company").set(copy(x))), rhythm: async () => { const s = await (await c()).doc("rhythm/main").get(); return shape(s.exists ? copy(s.data()) : null); }, putRhythm: async (r) => void (await (await c()).doc("rhythm/main").set(copy(r))), all: async () => (await (await c()).collection("jobs").get()).docs.map((d) => copy(d.data())), get: async (i) => { const s = await (await c()).doc("jobs/" + i).get(); return s.exists ? copy(s.data()) : null; }, put: async (j) => void (await (await c()).doc("jobs/" + j.id).set(copy(j))), del: async (i) => void (await (await c()).doc("jobs/" + i).delete()) };
};
const S = cloud();
const sorted = (rows) => rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
let line = Promise.resolve(); const queue = (fn) => (line = line.then(fn, fn)); // one write at a time

const io = {
  mail: false, stay: true, draftKey: "second-chair-draft-",
  home: async () => ({ open: true, admin: false, ready: true, company: "", jobs: sorted(await S.all()), rhythm: rhythmView(await S.rhythm(), true), co: shapeCo(await S.co()) }),
  find: async (q) => find(sorted(await S.all()), q),
  company: (patch) => queue(async () => { const c = patchCo(await S.co(), patch); await S.putCo(c); return shapeCo(c); }),
  async download(filename, data) {
    const d = await fileP; if (!d) throw new Error("Saving files isn't available in this window. Copy the words instead.");
    try { await d.save({ filename, data }); return true; } catch (e) { if (/declin|dismiss|denied|cancel|abort/i.test(`${e?.code} ${e?.message}`)) return false; throw new Error("The file didn't save. Copy the words instead."); }
  },
  rhythm: (patch) => queue(async () => { const r = patchRhythm(await S.rhythm(), patch); await S.putRhythm(r); return rhythmView(r, true); }),
  get: (i) => S.get(i),
  qc: async (i) => { await line; return qcFor(await S.get(i), (await S.rhythm()).macros, sorted(await S.all())); },
  create: async () => { const j = blankJob(id()); await S.put(j); return j; },
  save: (i, patch) => queue(async () => { const j = await S.get(i), removed = applyPatch(j, patch); await S.put(j); return { job: j, removed }; }),
  del: (i) => S.del(i),
  async ask(i, step, extra = {}) {
    const rows = await S.all(), j = rows.find((x) => x.id === i); let removed = 0;
    if (step === "reply") { const s = strip(extra.reply); removed = s.removed; if (!s.text) throw new Error("That was all estimate lines, which Second Chair can't read. Paste just their message."); extra.reply = s.text; }
    if (step === "nudge") extra.daysSinceSent = j.sentAt ? Math.max(0, Math.round((Date.now() - new Date(j.sentAt)) / 864e5)) : 0;
    const job = brief(j, step === "teach" ? teaching(j) : extra);
    const result = await think(step, job, shopMemory(rows, j.estimator, j.id, rhythmFor(await S.rhythm(), j.id), await S.co()));
    if (["learn", "teach"].includes(step)) await queue(async () => S.putRhythm(landRhythm(await S.rhythm(), result, { from: j.name || "a job", job: i, example: step === "teach" ? example(j) : null })));
    if (step === "learn") return { job: await S.get(i), result, removed };
    return queue(async () => { const f = await S.get(i); if (land(f, step, result, extra)) await S.put(f); return { job: f, result, removed }; });
  },
  mic() { if (!dict) return null; let off = []; return {
    start(onText, onEnd) { off.forEach((f) => f?.()); off = [dict.onFinal(({ text }) => onText(text.trim())), dict.onState(({ state, reason }) => { if (state === "idle") onEnd(reason === "not_granted" ? "The microphone is blocked. Type or paste instead." : ""); })].map((f) => (typeof f === "function" ? f : null)); dict.start().catch(() => onEnd("The microphone didn't start. Type or paste instead.")); }, stop() { dict.stop?.().catch?.(() => {}); } }; },
};

start(io);
