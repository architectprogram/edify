// The five saved jobs. "today" and "draft" are the December 30 scores and stay as they are. "next" is the draft as it stands now.
import { $, el, sampleP, dbP, live, draw, hold, put, copy, clock, NO_AI, pct, misses } from "./ai.js";
import { write, grade } from "./score.js";
import "./newjob.js";
const CASES = await fetch("cases.json").then((r) => { if (!r.ok) throw 0; return r.json(); }).catch(() => { $("note").textContent = "The saved jobs didn't load. Check your signal and reload the page."; return []; });
const done = {}, said = {}, key = (c, v) => `${c.id}-${v}`; let on = "", step = "";
async function run(c) {
  if (live.busy) return; const id = key(c, "next"); if (done[id]?.g) delete done[id]; const r = done[id] = { job: c.id, v: "next", parts: [], ...done[id] }, save = async () => { if (!(await put("runs/" + id, done[id]))) $("note").textContent = "The last result didn't save. Keep this page open until the job is done."; };
  said[c.id] = ""; on = c.id; live.who = "practice";
  const m = await hold(r, save, async (call) => { const w = await write(c, "next", call, (s) => { step = s; draw(); }); step = "Scoring it"; draw(); const g = await grade(c, w, call); Object.assign(r, { w, g, at: new Date().toISOString(), parts: [] }); await save(); });
  on = ""; live.who = ""; said[c.id] = m || ""; draw();
}
live.redraw.push(() => {
  const open = new Set([...document.querySelectorAll("details[open][data-id]")].map((d) => d.dataset.id));
  $("jobs").replaceChildren(...CASES.map((c) => {
    const j = el("section", "job"), top = el("div", "top"), r = done[key(c, "next")], b = el("button", "q", r?.g ? "Run again" : r?.parts?.length ? "Carry on" : "Check the fixes"); b.disabled = live.busy || !live.ready; b.onclick = () => run(c); top.append(el("h2", "", c.title), b);
    const n = el("div", "nums"), cell = (big, small, cls) => { const d = el("div", cls); d.append(el("b", "", big), el("span", "", small)); n.append(d); };
    for (const [v, name] of [["today", "Before the lessons"], ["draft", "With the lessons"], ["next", "With the latest fixes"]]) { const g = done[key(c, v)]?.g; cell(on === c.id && v === "next" ? "…" : g ? pct(g.full, g.total) : "–", g ? `${name}: ${g.full} of ${g.total}` : name, v === "next" ? "d" : ""); }
    j.append(top, n); if (on === c.id) j.append(clock(step)); if (said[c.id]) j.append(el("p", "err", said[c.id]));
    const last = done[key(c, "next")]?.g ? "next" : "draft", { g, w } = done[key(c, last)] || {};
    if (g && w) { const d = el("details"); d.dataset.id = c.id; d.open = open.has(c.id); d.append(el("summary", "", last === "next" ? "What it missed with the latest fixes" : "What it missed with the lessons")); misses(d, c, w, g); j.append(d); }
    return j; }));
});
draw();
const db = await dbP; if (db) try { for (const d of (await db.collection("runs").get()).docs) done[d.id] = copy(d.data()); } catch { $("note").textContent = "Earlier results didn't load. Reload before you run anything."; }
if (await sampleP) live.ready = true; else $("note").textContent = NO_AI;
draw();
