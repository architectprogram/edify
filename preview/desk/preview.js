// Second Chair as a page to try: same screens, same AI instructions, same checks as the portal. Only storage and the AI connection differ.
import { start } from "./desk.js";
import { ask, finish, strip } from "./brain.js";
import { applyPatch, blankJob, land } from "./patch.js";
import { brief, shopMemory, find, shapeCo, patchCo } from "./logic.js";
import { shape, rhythmFor, rhythmView, patchRhythm, landRhythm, LIMIT } from "./rhythm.js";
import { seed, seedRhythm, seedCo, scripted, COMPANY, EXAMPLE_REPLY, EXAMPLE_BUDGET, SAMPLE } from "./company.js";
import { CASES, grade } from "./cases.js";

const $ = (s) => document.querySelector(s), copy = (v) => JSON.parse(JSON.stringify(v));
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
      if (i) throw new Error("That didn't come back right. Your work is saved. Try again.");
    }
  }
}

// ---------- where jobs live ----------
const memory = (rows, rh, c) => { const m = new Map(rows.map((j) => [j.id, j])); let r = rh, co = c; return { co: async () => copy(co), putCo: async (x) => void (co = copy(x)), rhythm: async () => copy(shape(r)), putRhythm: async (x) => void (r = copy(x)), all: async () => [...m.values()].map(copy), get: async (i) => (m.has(i) ? copy(m.get(i)) : null), put: async (j) => void m.set(j.id, copy(j)), del: async (i) => void m.delete(i) }; };
const cloud = () => {
  const c = async () => { const db = await dbP; if (!db) throw new Error("Your saved jobs didn't load. Open this page on claude.ai while signed in."); return db; };
  return { co: async () => { const s = await (await c()).doc("rhythm/company").get(); return s.exists ? copy(s.data()) : {}; }, putCo: async (x) => void (await (await c()).doc("rhythm/company").set(copy(x))), rhythm: async () => { const s = await (await c()).doc("rhythm/main").get(); return shape(s.exists ? copy(s.data()) : null); }, putRhythm: async (r) => void (await (await c()).doc("rhythm/main").set(copy(r))), all: async () => (await (await c()).collection("jobs").get()).docs.map((d) => copy(d.data())), get: async (i) => { const s = await (await c()).doc("jobs/" + i).get(); return s.exists ? copy(s.data()) : null; }, put: async (j) => void (await (await c()).doc("jobs/" + j.id).set(copy(j))), del: async (i) => void (await (await c()).doc("jobs/" + i).delete()) };
};
const EX = memory(seed(), seedRhythm(), seedCo()), ME = cloud(); let S = EX;
const sorted = (rows) => rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
let line = Promise.resolve(); const queue = (fn) => (line = line.then(fn, fn)); // one write at a time

const io = {
  mail: false, sample: SAMPLE, exampleBudget: (i) => (S === EX && i === "mariakitchen" ? EXAMPLE_BUDGET : null), exampleReply: (i) => (S === EX && i === "mariakitchen" ? EXAMPLE_REPLY : ""), draftKey: "second-chair-draft-",
  home: async () => ({ open: true, admin: false, ready: true, company: S === EX ? COMPANY : "", jobs: sorted(await S.all()), rhythm: rhythmView(await S.rhythm()), co: shapeCo(await S.co()) }),
  find: async (q) => find(sorted(await S.all()), q),
  company: (patch) => queue(async () => { const w = S, c = patchCo(await w.co(), patch); await w.putCo(c); return shapeCo(c); }),
  async download(filename, data) {
    const d = await fileP; if (!d) throw new Error("Saving files isn't available in this window. Copy the words instead.");
    try { await d.save({ filename, data }); return true; } catch (e) { if (/declin|dismiss|denied|cancel|abort/i.test(`${e?.code} ${e?.message}`)) return false; throw new Error("The file didn't save. Copy the words instead."); }
  },
  rhythm: (patch) => queue(async () => { const w = S, r = patchRhythm(await w.rhythm(), patch); await w.putRhythm(r); return rhythmView(r); }),
  async teach(f) {
    const w = S, a = strip(f.walk.slice(0, LIMIT.walk)), b = strip(f.mine.slice(0, LIMIT.mine)); if (b.text.length < 20 || a.text.length < 40) throw new Error("Most of that was estimate lines, which Second Chair can't read. Write the scope in your own words.");
    const base = { transcript: a.text, notes: "" }, shop = { asked: [], lastFocus: "", rhythm: rhythmFor(await w.rhythm()) };
    const mine = await think("scope", base, shop), res = await think("teach", { ...base, mine: b.text, first: mine.lines.map(({ room, section, work, size }) => ({ room, section, work, size })) }, shop), name = f.name.trim().slice(0, 80) || "A job you taught me";
    return queue(async () => { await w.putRhythm(landRhythm(await w.rhythm(), res, { from: name, example: { name, walk: a.text, mine: b.text } })); return { removed: a.removed + b.removed }; });
  },
  get: (i) => S.get(i),
  create: async () => { const j = blankJob(id(), S === EX ? COMPANY : ""); await S.put(j); return j; },
  save: (i, patch) => queue(async () => { const j = await S.get(i), removed = applyPatch(j, patch); await S.put(j); return { job: j, removed }; }),
  del: (i) => S.del(i),
  async ask(i, step, extra = {}) {
    const where = S, rows = await where.all(), j = rows.find((x) => x.id === i); let removed = 0;
    if (step === "reply") { const s = strip(extra.reply); removed = s.removed; if (!s.text) throw new Error("That was all estimate lines, which Second Chair can't read. Paste just their message."); extra.reply = s.text; }
    if (step === "nudge") extra.daysSinceSent = j.sentAt ? Math.max(0, Math.round((Date.now() - new Date(j.sentAt)) / 864e5)) : 0;
    const job = brief(j, extra), ready = where === EX && scripted(j, step, extra);
    if (ready) await new Promise((r) => setTimeout(r, 2600));
    const result = ready ? finish(step, copy(ready), job) : await think(step, job, shopMemory(rows, j.estimator, j.id, rhythmFor(await where.rhythm())));
    if (step === "learn") return queue(async () => { await where.putRhythm(landRhythm(await where.rhythm(), result, { from: j.name || "a job" })); return { job: await where.get(i), result, removed }; });
    return queue(async () => { const f = await where.get(i); if (land(f, step, result, extra)) await where.put(f); return { job: f, result, removed }; });
  },
  mic() { if (!dict) return null; let off = []; return {
    start(onText, onEnd) { off.forEach((f) => f?.()); off = [dict.onFinal(({ text }) => onText(text.trim())), dict.onState(({ state, reason }) => { if (state === "idle") onEnd(reason === "not_granted" ? "The microphone is blocked. Type or paste instead." : ""); })].map((f) => (typeof f === "function" ? f : null)); dict.start().catch(() => onEnd("The microphone didn't start. Type or paste instead.")); }, stop() { dict.stop?.().catch?.(() => {}); } }; },
};

const TAG = { ex: "Made-up company. Start with Maria: her answers were written ahead so you can see the whole path. Anything new you add is read by the real AI.", me: "Your jobs, saved to this page and read by the real AI on your Claude account." };
const app = start(io);
const flip = (me) => { S = me ? ME : EX; $("#sw-me").setAttribute("aria-pressed", me); $("#sw-ex").setAttribute("aria-pressed", !me); $("#tag").textContent = TAG[me ? "me" : "ex"]; };
flip(false);
for (const [b, me] of [["#sw-ex", false], ["#sw-me", true]]) $(b).onclick = () => { flip(me); if (location.hash && location.hash !== "#home") location.hash = "home"; else app.refresh(); };
const lab = () => { $("#lab").hidden = /^#(job|rhythm|company)/.test(location.hash); }; addEventListener("hashchange", lab); lab();

// ---------- the seven tests ----------
$("#run").onclick = async (e) => {
  const b = e.target, ul = $("#res"), out = []; b.disabled = true; ul.replaceChildren();
  for (const c of CASES) {
    const li = document.createElement("li"), r = document.createElement("span"), t = document.createElement("b"), p = document.createElement("p"); r.className = "r"; r.textContent = "Reading…"; t.textContent = c.title; p.className = "mute"; p.textContent = c.why; li.append(r, t, p); ul.append(li);
    const at = Date.now(); let g, result = null;
    try { result = await think(c.step, c.job, c.shop || { asked: [], lastFocus: "" }); g = grade(c, result); } catch (x) { g = { id: c.id, title: c.title, ok: false, checks: [{ what: x.message, ok: false }] }; }
    r.textContent = g.ok ? "Passed" : "Missed"; r.classList.add(g.ok ? "y" : "n"); const bad = g.checks.filter((x) => !x.ok).map((x) => x.what); p.textContent = bad.length ? "Missed: " + bad.join("; ") : g.checks.map((x) => x.what).join("; ");
    out.push({ ...g, seconds: Math.round((Date.now() - at) / 1000), result: JSON.stringify(result).slice(0, 30000) });
    if (/OK to read|limit for now|isn't available/.test(bad.join())) break;
  }
  const db = await dbP; try { await db?.doc("evals/" + id()).set({ at: new Date().toISOString(), passed: out.filter((x) => x.ok).length, of: CASES.length, out }); } catch {}
  b.disabled = false; b.textContent = "Run them again";
};
