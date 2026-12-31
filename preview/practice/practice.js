import { write, grade } from "./score.js";
const CASES = await (await fetch("cases.json")).json();
const $ = (i) => document.getElementById(i), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const use = (n) => Promise.race([Promise.resolve(window.claude?.use?.(n) ?? null).catch(() => null), new Promise((r) => setTimeout(() => r(null), 60000))]);
const sampleP = use("sample"), dbP = use("db"), V = ["today", "draft"], done = {}, doing = {}; let busy = false;
const SAY = { not_granted: "Claude needs your OK first. Reload the page, run it again and choose Allow.", rate_limited: "Your Claude plan is at its limit for now. Finished jobs are saved. Come back later and run the rest.", session_expired: "You got signed out. Sign in and run it again.", sampling_disabled: "Claude isn't available to pages on this account." };
const STOP = new Set(Object.keys(SAY)), pct = (a, b) => Math.round((a / b) * 100) + "%", key = (c, v) => `${c.id}-${v}`;

async function call(q) {
  const sample = await sampleP; if (!sample) throw { code: "none", message: "Open this page on claude.ai while signed in." };
  const input = `${q.system}\n\n${q.user}\n\nAnswer with one JSON value that matches this JSON Schema exactly. Every field is required. No other text.\n${JSON.stringify(q.schema)}`;
  return sample.json(input, { modelTier: "complex", cache: false }); // the same call the claude.ai copy of Second Chair makes
}
async function save(id, doc) { const db = await dbP; if (db) await db.doc("runs/" + id).set(JSON.parse(JSON.stringify(doc))); }
async function one(c, v) {
  const id = key(c, v), t = Date.now(), step = (s) => { doing[id] = s; draw(); };
  try {
    // The lines are saved before grading, so a dropped grade never costs the scope again.
    let w = done[id]?.w; if (!w) { w = await write(c, v, call, step); done[id] = { job: c.id, v, w, secs: Math.round((Date.now() - t) / 1000), at: new Date().toISOString() }; await save(id, done[id]); }
    step("Scoring it"); const g = await grade(c, w, call); done[id] = { ...done[id], g, error: "" }; await save(id, done[id]);
  } catch (e) {
    const code = e?.code || "", msg = SAY[code] || (code === "none" ? e.message : "One answer didn't come back whole. Run that job again.");
    $("note").textContent = msg; done[id] = { ...(done[id] || { job: c.id, v }), error: `${code} ${e?.message || e}`.trim().slice(0, 300) }; await save(id, done[id]).catch(() => {});
    if (STOP.has(code) || code === "none") throw e;
  } finally { delete doing[id]; draw(); }
}
async function run(cases) {
  if (busy) return; busy = true; $("note").textContent = ""; draw();
  try { for (const c of cases) { const r = await Promise.allSettled(V.filter((v) => !done[key(c, v)]?.g).map((v) => one(c, v))), bad = r.find((x) => x.status === "rejected"); if (bad) throw bad.reason; } } catch { /* already said on the page */ }
  busy = false; draw();
}
const list = (box, title, rows) => { if (!rows.length) return; box.append(el("h3", "", `${title} (${rows.length})`)); const u = el("ul"); for (const r of rows) u.append(el("li", "", r)); box.append(u); };
function draw() {
  const open = new Set([...document.querySelectorAll("details[open]")].map((d) => d.dataset.id)), box = $("jobs"); box.replaceChildren(...CASES.map((c) => {
    const j = el("section", "job"), top = el("div", "top"), b = el("button", "q", V.every((v) => done[key(c, v)]?.g) ? "Run again" : "Run this job"); b.disabled = busy; b.onclick = () => { if (V.every((v) => done[key(c, v)]?.g)) for (const v of V) delete done[key(c, v)]; run([c]); };
    top.append(el("h2", "", c.title), b); const n = el("div", "nums"), cell = (big, small, cls) => { const d = el("div", cls); d.append(el("b", "", big), el("span", "", small)); n.append(d); };
    for (const v of V) { const r = done[key(c, v)], g = r?.g, now = doing[key(c, v)]; cell(now ? "…" : g ? pct(g.full, g.total) : "–", now || (g ? `${v === "today" ? "Second Chair today" : "With your lessons"}: ${g.full} of ${g.total} lines` : v === "today" ? "Second Chair today" : "With your lessons"), v === "draft" ? "d" : ""); }
    cell(pct(c.trained.full, c.key.length), `Claude in training${c.blind ? ", blind" : ", not blind"}`); j.append(top, n);
    const g = done[key(c, "draft")]?.g, w = done[key(c, "draft")]?.w;
    if (g && w) { const d = el("details"); d.dataset.id = c.id; d.open = open.has(c.id); d.append(el("summary", "", "What it missed with your lessons")); const at = (r) => { const k = c.key[r.n - 1]; return `${k.room}: ${k.work}`; }, ln = (i) => { const l = w.lines.find((x) => x.id === i); return `${l.room}: ${l.work}`; };
      list(d, "Missed", g.rows.filter((r) => r.match === "none" && !r.raised).map(at)); list(d, "Asked about, not written", g.rows.filter((r) => r.match !== "full" && r.raised).map(at)); list(d, "Partly right", g.rows.filter((r) => r.match === "part" && !r.raised).map(at));
      list(d, "You described it, the estimate doesn't have it", g.extra.filter((e) => e.why === "said").map((e) => ln(e.id))); list(d, "Extra lines the job may not need", g.extra.filter((e) => e.why === "unneeded").map((e) => ln(e.id))); j.append(d); }
    return j; }));
  const left = CASES.filter((c) => V.some((v) => !done[key(c, v)]?.g)).length; $("all").disabled = busy || !left; $("all").textContent = left === CASES.length ? "Run all five jobs" : left ? `Run the ${left} left` : "All five are done"; $("state").textContent = busy ? "Running. Each step can take a few minutes." : "";
}
$("all").onclick = () => run(CASES); draw();
const db = await dbP; if (db) try { for (const d of (await db.collection("runs").get()).docs) if (!done[d.id]) done[d.id] = JSON.parse(JSON.stringify(d.data())); draw(); } catch { $("note").textContent = "Earlier results didn't load. Reload before you run it again."; }
