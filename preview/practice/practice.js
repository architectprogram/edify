import { write, grade } from "./score.js";
const $ = (i) => document.getElementById(i), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const CASES = await fetch("cases.json").then((r) => { if (!r.ok) throw 0; return r.json(); }).catch(() => { $("note").textContent = "The saved jobs didn't load. Check your signal and reload the page."; return []; });
const use = (n) => Promise.race([Promise.resolve(window.claude?.use?.(n) ?? null).catch(() => null), new Promise((r) => setTimeout(() => r(null), 60000))]);
const sampleP = use("sample"), dbP = use("db"), V = ["today", "draft"], done = {}, doing = {}, said = {}; let busy = false, ready = false, now = null, hid = false;
const pct = (a, b) => Math.round((a / b) * 100) + "%", key = (c, v) => `${c.id}-${v}`, whole = (c) => V.every((v) => done[key(c, v)]?.g), begun = (c) => V.some((v) => done[key(c, v)]?.g || done[key(c, v)]?.error || done[key(c, v)]?.parts?.length), left = () => CASES.filter((c) => !whole(c));
const NO_AI = "This page can't reach Claude here. Open it in the Claude app or on claude.ai while you're signed in, then reload.";
function say(e) {
  const k = e?.code || "";
  if (k === "none") return NO_AI;
  if (k === "not_granted") return "Claude needs your OK first. Reload the page, tap the button and choose Allow.";
  if (k === "rate_limited") return e.reason === "usage_limit" ? "Your Claude plan has hit its usage limit. What's finished is saved. Come back when the limit resets and tap Carry on." : "Claude is limiting how often this page can ask. What's finished is saved. Wait about 10 minutes, then tap Carry on once. Tapping sooner can make the wait longer.";
  if (k === "session_expired") return "You got signed out. Sign in, reload and tap Carry on.";
  if (["sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(k)) return "Claude isn't available to this page on this account.";
  if (k === "upstream_error") return `The connection to Claude dropped${hid ? " while this page was in the background" : ""}. What's finished is saved. Keep the screen on, stay on this page and tap Carry on.`;
  if (k === "refused") return "Claude declined to answer this one. Tell me and I'll look at it.";
  return "An answer came back incomplete. What's finished before it is saved. Tap Carry on to ask again.";
}
async function save(id) { const db = await dbP; if (db) await db.doc("runs/" + id).set(JSON.parse(JSON.stringify(done[id]))).catch(() => { $("note").textContent = "The last result didn't save. Keep this page open until the job is done."; }); }
// Every answer is saved as it lands, so a dropped connection costs one step and never the whole job.
function caller(id) {
  let i = 0;
  return async (q) => {
    const r = done[id], n = i++; if (r.parts[n] !== undefined) return JSON.parse(JSON.stringify(r.parts[n]));
    const sample = await sampleP; if (!sample) throw { code: "none" };
    const input = `${q.system}\n\n${q.user}\n\nAnswer with one JSON value that matches this JSON Schema exactly. Every field is required. No other text.\n${JSON.stringify(q.schema)}`;
    hid = document.hidden; now = { id, at: Date.now(), words: 0 };
    // The same call the claude.ai copy of Second Chair makes. onText only shows that an answer is on its way.
    const a = await sample.json(input, { modelTier: "complex", cache: false, onText: ({ text }) => { if (now) now.words = text.split(/\s+/).length; } });
    r.parts[n] = a; r.secs = (r.secs || 0) + Math.round((Date.now() - now.at) / 1000); await save(id); return JSON.parse(JSON.stringify(a));
  };
}
async function one(c, v) {
  const id = key(c, v), step = (s) => { doing[id] = s; draw(); }, call = caller(id);
  done[id] = { job: c.id, v, parts: [], ...done[id] };
  try {
    const w = await write(c, v, call, step); step("Scoring it"); const g = await grade(c, w, call);
    done[id] = { job: c.id, v, w, g, secs: done[id].secs, at: new Date().toISOString() }; await save(id);
  } catch (e) {
    if (!e?.code) done[id].parts.pop(); // it answered, but not in a usable shape, so that step is asked again
    done[id].error = `${e?.code || "shape"} ${e?.message || e} | ${doing[id]} | ${now ? Math.round((Date.now() - now.at) / 1000) : 0}s, ${now?.words || 0} words, background: ${hid}`.slice(0, 300); said[c.id] = $("note").textContent = say(e); await save(id); throw e;
  } finally { delete doing[id]; now = null; draw(); }
}
async function run(cases) {
  if (busy) return; busy = true; $("note").textContent = ""; for (const k in said) delete said[k]; draw();
  let lock = null; try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not every phone lets a page keep the screen on */ }
  // One question at a time. Two at once ran into the limit on how often a page may ask.
  try { for (const c of cases) for (const v of V) if (!done[key(c, v)]?.g) await one(c, v); } catch { /* said on the job */ }
  busy = false; lock?.release?.().catch(() => {}); draw();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) hid = true; });
setInterval(() => { if (!now) return; const s = Math.round((Date.now() - now.at) / 1000), t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}${now.words ? `, ${now.words} words back` : ", thinking"}`; $("state").textContent = `Working on this step for ${t}. Each step can take a few minutes.`; if ($("live")) $("live").textContent = t; }, 1000);
const list = (box, title, rows) => { if (!rows.length) return; box.append(el("h3", "", `${title} (${rows.length})`)); const u = el("ul"); for (const r of rows) u.append(el("li", "", r)); box.append(u); };
function draw() {
  const open = new Set([...document.querySelectorAll("details[open]")].map((d) => d.dataset.id)), box = $("jobs"); box.replaceChildren(...CASES.map((c) => {
    const j = el("section", "job"), top = el("div", "top"), b = el("button", "q", whole(c) ? "Run again" : begun(c) ? "Carry on" : "Run this job"); b.disabled = busy || !ready; b.onclick = () => { if (whole(c)) for (const v of V) delete done[key(c, v)]; run([c]); };
    top.append(el("h2", "", c.title), b); const n = el("div", "nums"), cell = (big, small, cls) => { const d = el("div", cls); d.append(el("b", "", big), el("span", "", small)); n.append(d); };
    for (const v of V) { const r = done[key(c, v)], g = r?.g, at = doing[key(c, v)]; cell(at ? "…" : g ? pct(g.full, g.total) : "–", at || (g ? `${v === "today" ? "Second Chair today" : "With your lessons"}: ${g.full} of ${g.total} lines` : v === "today" ? "Second Chair today" : "With your lessons"), v === "draft" ? "d" : ""); }
    cell(pct(c.trained.full, c.key.length), `Claude in training${c.blind ? ", blind" : ", not blind"}`); j.append(top, n); if (V.some((v) => doing[key(c, v)])) { const l = el("p", "m", "Working. "); const t = el("span"); t.id = "live"; l.append(t); j.append(l); } if (said[c.id]) { const p = el("p", "err", said[c.id]); j.append(p); }
    const g = done[key(c, "draft")]?.g, w = done[key(c, "draft")]?.w;
    if (g && w) { const d = el("details"); d.dataset.id = c.id; d.open = open.has(c.id); d.append(el("summary", "", "What it missed with your lessons")); const at = (r) => { const k = c.key[r.n - 1]; return `${k.room}: ${k.work}`; }, ln = (i) => { const l = w.lines.find((x) => x.id === i); return `${l.room}: ${l.work}`; };
      list(d, "Missed", g.rows.filter((r) => r.match === "none" && !r.raised).map(at)); list(d, "Asked about, not written", g.rows.filter((r) => r.match !== "full" && r.raised).map(at)); list(d, "Partly right", g.rows.filter((r) => r.match === "part" && !r.raised).map(at));
      list(d, "You described it, the estimate doesn't have it", g.extra.filter((e) => e.why === "said").map((e) => ln(e.id))); list(d, "Extra lines the job may not need", g.extra.filter((e) => e.why === "unneeded").map((e) => ln(e.id))); j.append(d); }
    return j; }));
  const l = left(); $("next").disabled = $("all").disabled = busy || !ready || !l.length; $("all").hidden = l.length < 2;
  $("next").textContent = busy ? "Running" : !l.length ? "All five are done" : `${begun(l[0]) ? "Carry on with" : "Run"} ${l[0].title}`; $("all").textContent = `Run all ${l.length} left`;
  $("state").textContent = busy ? "Each step can take a few minutes." : ready ? "" : "Connecting to Claude";
}
$("next").onclick = () => run(left().slice(0, 1)); $("all").onclick = () => run(left()); draw();
const db = await dbP; if (db) try { for (const d of (await db.collection("runs").get()).docs) done[d.id] = JSON.parse(JSON.stringify(d.data())); } catch { $("note").textContent = "Earlier results didn't load. Reload before you run anything."; }
if (await sampleP) ready = true; else $("note").textContent = NO_AI;
draw(); if (!ready) $("state").textContent = "";
