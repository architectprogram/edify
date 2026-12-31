// What both halves of the test page share: asking Claude one question at a time, saving every answer, and saying plainly why it stopped.
export const $ = (i) => document.getElementById(i), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const use = (n) => Promise.race([Promise.resolve(window.claude?.use?.(n) ?? null).catch(() => null), new Promise((r) => setTimeout(() => r(null), 60000))]);
export const sampleP = use("sample"), dbP = use("db"), copy = (v) => JSON.parse(JSON.stringify(v));
export const live = { busy: false, ready: false, step: null, hid: false, redraw: [] };
export const draw = () => live.redraw.forEach((f) => f());
export const NO_AI = "This page can't reach Claude here. Open it in the Claude app or on claude.ai while you're signed in, then reload.";
export function say(e) {
  const k = e?.code || "";
  if (k === "none") return NO_AI;
  if (k === "not_granted") return "Claude needs your OK first. Reload the page, tap the button and choose Allow.";
  if (k === "rate_limited") return e.reason === "usage_limit" ? "Your Claude plan has hit its usage limit. What's finished is saved. Come back when the limit resets and tap the button again." : "Claude is limiting how often this page can ask. What's finished is saved. Wait about 10 minutes, then tap the button once. Tapping sooner can make the wait longer.";
  if (k === "session_expired") return "You got signed out. Sign in, reload and tap the button again.";
  if (["sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(k)) return "Claude isn't available to this page on this account.";
  if (k === "upstream_error") return `The connection to Claude dropped${live.hid ? " while this page was in the background" : ""}. What's finished is saved. Keep the screen on, stay on this page and tap the button again.`;
  if (k === "refused") return "Claude declined to answer this one. Tell me and I'll look at it.";
  return "An answer came back incomplete. Everything before it is saved. Tap the button to ask again.";
}
// Every answer is saved as it lands, so a dropped connection costs one step and never the whole job. rec.parts holds them in order.
export function asker(rec, save) {
  let i = 0;
  return async (q) => {
    const n = i++; if (rec.parts[n] !== undefined) return copy(rec.parts[n]);
    const sample = await sampleP; if (!sample) throw { code: "none" };
    const input = `${q.system}\n\n${q.user}\n\nAnswer with one JSON value that matches this JSON Schema exactly. Every field is required. No other text.\n${JSON.stringify(q.schema)}`;
    live.hid = document.hidden; live.step = { at: Date.now(), words: 0 };
    // The same call the claude.ai copy of Second Chair makes. onText only shows that an answer is on its way.
    const a = await sample.json(input, { modelTier: "complex", cache: false, onText: ({ text }) => { if (live.step) live.step.words = text.split(/\s+/).length; } });
    rec.parts[n] = a; rec.secs = (rec.secs || 0) + Math.round((Date.now() - live.step.at) / 1000); await save(); return copy(a);
  };
}
// Runs one piece of work with the page held busy. An unusable answer is thrown away so that step is asked again.
export async function hold(rec, save, work) {
  if (live.busy) return; live.busy = true; draw(); let lock = null, msg = "";
  try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not every phone lets a page keep the screen on */ }
  try { await work(asker(rec, save)); delete rec.error; }
  catch (e) { if (!e?.code) rec.parts.pop(); msg = say(e); rec.error = `${e?.code || "shape"} ${e?.message || e} | ${live.step ? Math.round((Date.now() - live.step.at) / 1000) : 0}s, ${live.step?.words || 0} words, background: ${live.hid}`.slice(0, 300); await save(); }
  live.busy = false; live.step = null; lock?.release?.().catch(() => {}); return msg;
}
export async function put(path, v) { const db = await dbP; if (!db) return false; return db.doc(path).set(copy(v)).then(() => true, () => false); }
document.addEventListener("visibilitychange", () => { if (document.hidden) live.hid = true; });
setInterval(() => { if (!live.step) return; const s = Math.round((Date.now() - live.step.at) / 1000), t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}${live.step.words ? `, ${live.step.words} words back` : ", thinking"}`; for (const x of document.querySelectorAll(".clock")) x.textContent = `${t}. A step can take a few minutes. Keep the screen on.`; }, 1000);
export const clock = (step) => { const p = el("p", "m", `${step}. `); p.append(el("span", "clock")); return p; };
export const list = (box, title, rows) => { if (!rows.length) return; box.append(el("h3", "", `${title} (${rows.length})`)); const u = el("ul"); for (const r of rows) u.append(el("li", "", r)); box.append(u); };
export const pct = (a, b) => Math.round((a / b) * 100) + "%";
// What a graded run missed, sorted the way somebody would fix it.
export function misses(d, c, w, g) {
  const at = (r) => { const k = c.key[r.n - 1]; return `${k.room}: ${k.work}`; }, ln = (i) => { const l = w.lines.find((x) => x.id === i); return `${l.room}: ${l.work}`; };
  list(d, "Missed", g.rows.filter((r) => r.match === "none" && !r.raised).map(at)); list(d, "Asked about, not written", g.rows.filter((r) => r.match !== "full" && r.raised).map(at)); list(d, "Partly right", g.rows.filter((r) => r.match === "part" && !r.raised).map(at));
  list(d, "You described it, the estimate doesn't have it", g.extra.filter((e) => e.why === "said").map((e) => ln(e.id))); list(d, "Extra lines the job may not need", g.extra.filter((e) => e.why === "unneeded").map((e) => ln(e.id)));
}
