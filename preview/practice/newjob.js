// A brand-new job, blind: story, questions, answers, locked scope, and only then the estimate. The estimate's lines are put on the saved
// job by hand after the lock (field key: [{ n, room, work }], plain words only), so nothing on this page can see them while it writes.
import { $, el, live, draw, hold, put, copy, dbP, clock, list, pct, misses } from "./ai.js";
import { write, grade, first } from "./score.js";
import { answered } from "./training.js";
import { strip } from "./brain.js";
let job = null, note = "", step = "", timer = 0, queue = Promise.resolve();
const box = $("newjob"), blank = () => ({ id: `n${Date.now().toString(36)}`, stage: "story", story: "", parts: [], at: new Date().toISOString() });
const save = () => { const v = copy(job); queue = queue.then(() => put("jobs/" + v.id, v)).then((ok) => { if (!ok) $("note").textContent = "That didn't save. Check your signal and keep this page open."; }); return queue; };
const soon = () => { clearTimeout(timer); timer = setTimeout(save, 1500); };
// Contact details and estimate lines never go to the AI. A name can't be spotted by code, so the page asks for it to be left out.
const PRIVATE = [[/[\w.+-]+@[\w-]+\.\w+/, "an email address"], [/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]?\d{4}\b/, "a phone number"], [/\b\d{2,6}\s+(?:[NSEW]\.?\s+)?(?:[A-Z][a-z]+|\d+(?:st|nd|rd|th))(?:\s+[A-Z][a-z]+)?\s+(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Ct|Court|Cir|Circle|Way|Pl|Place|Ter|Terrace|Pkwy|Trail)\b/, "a street address"], [/\b(?:claim|policy)\s*(?:number|no\.?|#)?\s*:?\s*(?=[\w-]*\d)[\w-]{5,}/i, "a claim or policy number"]];
export function blocked(t) { for (const [re, what] of PRIVATE) { const m = t.match(re); if (m) return `Take out ${what} first: "${m[0]}"`; } return strip(t).removed ? "Some of that looks like lines from the estimate. Leave the estimate out until the scope is locked." : /\$\s?\d/.test(t) ? "Leave prices out. Second Chair only needs the work." : ""; }
const btn = (t, f, q) => { const b = el("button", q ? "q" : "", t); b.disabled = live.busy || (!q && !live.ready); b.onclick = f; return b; };
const area = (v, rows, label, f) => { const t = el("textarea"); t.value = v || ""; t.rows = rows; t.setAttribute("aria-label", label); t.disabled = live.busy; t.oninput = () => { f(t.value); soon(); }; return t; };
async function go(work) { if (live.busy) return; clearTimeout(timer); document.activeElement?.blur?.(); note = ""; live.who = "new"; const m = await hold(job, save, work); live.who = ""; if (m) note = m; draw(); if (!m) box.scrollIntoView({ block: "start" }); }

const ask = () => { const bad = job.story.trim().split(/\s+/).length < 40 ? "Tell the whole job first, the way you would in the car after the walk." : blocked(job.story); if (bad) { note = bad; return draw(); }
  step = "Reading your story"; job.parts = job.parts.slice(0, 1); return go(async (call) => { const f = await first(job.story, call); Object.assign(job, { stage: "answers", rooms: f.rooms.map((r) => r.room), asks: f.asks, answers: job.asks ? job.answers : f.asks.map(() => ""), parts: [] }); await save(); }); };
const lock = () => { const more = (job.more || "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean), bad = blocked([...job.answers, job.more || ""].join("\n")); if (bad) { note = bad; return draw(); }
  return go(async (call) => { const c = { id: job.id, story: job.story, notes: [answered(job.asks, job.answers), more.length && `Rooms they added: ${more.join(", ")}`].filter(Boolean).join("\n\n"), rooms: [...new Set([...job.rooms, ...more])] };
    const w = await write(c, "next", call, (s) => { step = s; draw(); }); Object.assign(job, { stage: "locked", notes: c.notes, w, lockedAt: new Date().toISOString(), parts: [] }); await save(); }); };
const look = async () => { const db = await dbP, s = db && (await db.doc("jobs/" + job.id).get().catch(() => null)); if (s?.exists) { const v = copy(s.data()); if (v.key?.length) job.key = v.key; } note = job.key ? "" : "The estimate isn't here yet. Send it in the project first, then check again."; draw(); };
const score = () => { step = "Scoring it"; return go(async (call) => { const g = await grade({ story: job.story, notes: job.notes, key: job.key }, job.w, call); Object.assign(job, { stage: "scored", g, parts: [] }); await save(); }); };
const fresh = () => { job = blank(); note = ""; draw(); };

function lines(d) { for (const room of [...new Set(job.w.lines.map((l) => l.room))]) list(d, room || "Whole job", job.w.lines.filter((l) => l.room === room).map((l) => l.work)); }
function show() {
  const at = document.activeElement; if (at?.tagName === "TEXTAREA" && box.contains(at) && !live.busy && !note) { for (const b of box.querySelectorAll("button:not(.q)")) b.disabled = !live.ready; return; } // never pull a box out from under somebody typing
  box.replaceChildren(); const add = (...x) => box.append(...x), p = (t, c) => el("p", c, t); if (!job) return add(p("Loading your saved jobs.", "m"));
  const s = job.stage; add(el("h2", "", { story: "1. Tell the job", answers: "2. Answer its questions", locked: "3. The scope is locked", scored: "4. The score" }[s]));
  if (s === "story") {
    add(p("Pick a closed job Second Chair hasn't seen. Tap the box, tap the microphone on your keyboard and tell the whole story. Leave out names, the address and prices, and don't send the estimate yet."));
    add(area(job.story, 10, "The job story", (v) => { job.story = v; })); if (!live.busy) add(btn("Ask me questions", ask));
  }
  if (s === "answers") {
    add(p(`Rooms it heard: ${job.rooms.join(", ") || "none"}.`)); const l = el("label", "", "Any room, hall or closet missing?"); l.append(area(job.more, 1, "Rooms to add", (v) => { job.more = v; })); add(l);
    job.asks.forEach((q, i) => { const x = el("label", "", q.question); x.append(area(job.answers[i], 2, q.question, (v) => { job.answers[i] = v; })); add(x); });
    add(p("A few words each is plenty. Leave one blank if you don't know. Once it writes, the scope is locked and can't be changed.", "m")); if (!live.busy) add(btn("Write and lock the scope", lock));
  }
  if (s === "locked" || s === "scored") {
    if (s === "locked") {
      add(p(`${job.w.lines.length} lines, locked ${new Date(job.lockedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.`));
      if (job.key) { add(p(`The estimate is in, ${job.key.length} lines.`)); if (!live.busy) add(btn("Score it", score)); }
      else { add(p("Now send me the estimate in the project, with the client's page taken off. I'll put its lines here in plain words and tell you when to score it.")); if (!live.busy) add(btn("Check for the estimate", look)); }
    } else {
      const g = job.g; add(el("p", "big", pct(g.full, g.total)), p(`${g.full} of ${g.total} lines matched. ${g.part} partly right, ${g.none} missed, ${g.unneeded} it didn't need.`)); const d = el("details"); d.open = true; d.append(el("summary", "", "What to fix")); misses(d, { key: job.key }, job.w, g); add(d);
    }
    const d = el("details"); d.append(el("summary", "", "Read the scope it wrote")); lines(d); list(d, "Still asking about", job.w.raised.map((r) => (r.room ? `${r.room}: ` : "") + r.text)); add(d);
  }
  if (live.busy && live.who === "new") add(clock(step)); if (note) { const e = p(note, "err"); e.setAttribute("role", "alert"); add(e); }
  if (!live.busy && s === "scored") add(btn("Start another job", fresh, true));
}
live.redraw.push(show);
const db = await dbP; let old = []; if (db) try { old = (await db.collection("jobs").get()).docs.map((d) => copy(d.data())); } catch { note = "Your saved jobs didn't load. Reload before you start."; }
old.sort((a, b) => (a.at < b.at ? 1 : -1)); job = old[0] || blank(); job.parts ||= []; draw();
