// Second Chair: plain math shared by the screen and the server. No prompts and no secrets in here (this file is public).
const DAY = 864e5;
export const localDay = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
export const addWeekdays = (iso, n) => { const d = new Date(iso.length <= 10 ? iso + "T12:00" : iso); while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n--; } return localDay(d); };

// ---------- who the job is for ----------
// Last name, first name and address are typed by a person and stay on the job. cover() takes them out of everything the AI
// is sent and puts them back in what it writes. ask() and finish() in brain.mjs both go through it, so no step can skip it.
export const called = (o) => [o?.last, o?.first].filter(Boolean).join(", ");
const COMMON = new Set("will mark rich art grace hope joy faith may june april bill pat sue rob drew chase frank jack ray dawn rose iris penny sandy dusty cliff wood woods wall walls stone brown green white black gray grey rice hall house field fields banks brooks bush carpenter mason painter cook baker butler glass steel price cash church hill hills land park parks pool pope rain reed roof sharp short small long strong young moss marsh waters wells winter day key lane north west east south best bell hand foot head miller porter tile floor floors ceiling door doors window sink drain moore more love power powers case self good little".split(" "));
const SUFFIX = "(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|circle|cir|boulevard|blvd|place|pl|way|terrace|ter|trail|trl|parkway|pkwy|highway|hwy|loop|cove|run)";
const SAFE = new Set(["id", "section", "action", "measure", "kind", "who", "topic", "risk", "from", "status", "lossType", "line", "predictedId", "on", "to", "rhythm"]);
const STAND = { first: "OWNERFIRST", last: "OWNERLAST", address: "JOBADDRESS", city: "JOBCITY" };
export function cover(owner, words) {
  const o = owner || {}, T = words || STAND, rx = (s) => s.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), out = [], back = {};
  const put = (re, token, real) => { out.push([re, token]); if (!words) back[token] ??= real; };
  const [line, city = "", ...rest] = String(o.address || "").split(",").map((x) => x.trim()), m = line.match(/^(\d+\w*)\s+(.+)$/), road = (m ? m[2] : line).replace(/\s+(?:apt|unit|suite|#).*$/i, "").replace(new RegExp(`\\s+${SUFFIX}\\.?$`, "i"), "").replace(/^(?:[nsew]|north|south|east|west)\.?\s+(?=\S)/i, "");
  if (line) put(new RegExp(`(?<!\\w)${rx(line)}(?!\\w)`, "gi"), T.address, o.address);
  if (m && road) put(new RegExp(`\\b${rx(m[1])}\\s+(?:\\w+\\.?\\s+)?${rx(road)}\\b(?:\\s+${SUFFIX}\\b\\.?)?`, "gi"), T.address, o.address);
  if (road) put(new RegExp(`\\b${rx(road)}\\s+${SUFFIX}\\b`, "gi"), T.address, o.address);
  // A name that is also an everyday word (Will, Woods, Hall) only counts with its capital letter.
  const name = (s, token) => { const c = COMMON.has(s.toLowerCase()), src = c ? `(?:${rx(s[0].toUpperCase() + s.slice(1).toLowerCase())}|${rx(s.toUpperCase())})` : rx(s); put(new RegExp(`(?<![\\w])${src}(?:e?s)?(?!\\w)`, c ? "g" : "gi"), token, s); };
  if (city.length > 2) name(city, T.city);
  const zip = [line, city, ...rest].join(" ").match(/\b\d{5}\b(?!.*\b\d{5}\b)/); if (zip && city) put(new RegExp(`\\b${zip[0]}\\b`, "g"), T.city, city);
  for (const [k, v] of [["last", o.last], ["first", o.first]]) String(v || "").split(/\s*(?:&|,|\/|\band\b)\s*/i).filter((x) => x.length > 1).forEach((s, i) => { const token = T[k] + (words || !i ? "" : i + 1); name(s, token); if (/\s/.test(s)) name(s.split(/\s+/)[0], token); });
  const text = (s) => { let t = s; for (const [re, token] of out) t = t.replace(re, token); return t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "(email)").replace(/(?<!\d)(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}(?!\d)/g, "(phone)").replace(/\b(claim|policy)(\s*(?:number|no\.?|#)?\s*(?:is\b)?\s*[:#]?\s*)(?=[A-Z0-9-]*\d)[A-Z0-9-]{6,}/gi, "$1$2(number)"); };
  const deep = (f) => function go(v, k) { return typeof v === "string" ? (SAFE.has(k) ? v : f(v)) : Array.isArray(v) ? v.map((x) => go(x, k)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, go(x, n)])) : v; };
  const undo = (to) => (s) => s.replace(/(?:OWNERFIRST|OWNERLAST)\d?|JOBADDRESS|JOBCITY/g, (t) => (to ? { F: to.first, L: to.last, A: to.address, C: to.city }[t.startsWith("OWNERF") ? "F" : t.startsWith("OWNERL") ? "L" : t === "JOBADDRESS" ? "A" : "C"] : back[t] ?? "the homeowner"));
  return { on: out.length > 0, text, hide: deep(text), show: (v, to) => deep(undo(to))(v) };
}
// For anything that outlives the job, like a rule it learned: plain words, never the name.
export const PLAIN = { first: "the homeowner", last: "the homeowner", address: "the house", city: "town" };

// The next thing a job needs: one thing, never a list. step is the screen it lives on.
export function nextFor(j) {
  const n = j.numbers || {}, s = (k, one) => `${k} ${one}${k === 1 ? "" : "s"}`;
  if (j.final && !j.items) return j.outcome === "signed" || j.sentAt ? null : { step: "file", text: "Approved, ready to start" };
  if (!j.scope) return { step: "walk", text: j.transcript ? "Read the walkthrough" : "Add the walkthrough" };
  if (!j.items) { const q = calls(j).length; return { step: "estimate", text: q ? s(q, "quick question") : "Make the list" }; }
  if (!j.sentAt) { const left = itemsNow(j).filter((x) => !x.mark).length; return { step: "estimate", text: left ? `${s(left, "item")} to enter` : "Ready to send", left }; }
  if (!(n.siteMin > 0 && n.writeMin > 0 && j.price)) return { step: "estimate", text: "Add its price and time" };
  if (j.outcome === "signed" && !n.pmBudget) return { step: "budget", text: "Set the budget" };
  return j.outcome ? null : { step: "estimate", text: "Waiting on a yes", idle: true };
}
// What nobody said out loud and nobody has answered yet.
export const calls = (j) => (j.scope?.missing || []).filter((l) => !(j.marks || {})[l.id]);
export const caught = (jobs) => jobs.reduce((n, j) => n + Object.values(j.marks || {}).filter((m) => m === "caught").length, 0);

export const hoursToSend = (j) => (j.walkedAt && j.sentAt ? Math.max(0, (new Date(j.sentAt) - new Date(j.walkedAt)) / 36e5) : null);

// Time on site plus time writing. Never nights or waiting.
export const workHours = (j) => { const n = j.numbers || {}; return n.siteMin > 0 && n.writeMin > 0 ? (n.siteMin + n.writeMin) / 60 : null; };
// The two-hour clock: from walking in the door to sending it. A job left overnight stops being timed, so a long wait never counts as work.
const CLOCK = 8 * 60;
export function clockOf(j, now = Date.now()) { const min = j.hereAt ? Math.floor((now - Date.parse(j.hereAt)) / 6e4) : NaN; return j.sentAt || !(min >= 0 && min < CLOCK) ? null : { min, left: GOAL.hours * 60 - min }; }
export const spell = (min) => { const m = Math.max(0, Math.round(min)), h = Math.floor(m / 60); return [h && `${h} hr`, (m % 60 || !h) && `${m % 60} min`].filter(Boolean).join(" "); };
// What the clock says about their time: on site up to when the job walk went in, unless the recording says, and the rest is writing.
export function clocked(j, now = Date.now(), walk = 0) { const c = clockOf(j, now); if (!c) return null; const all = Math.max(2, c.min), site = +j.numbers?.siteMin || +walk || (Date.parse(j.did?.scope || "") - Date.parse(j.hereAt)) / 6e4 || all / 2, siteMin = Math.min(all - 1, Math.max(1, Math.round(site))); return { siteMin, writeMin: all - siteMin }; }
// The scorecard: close rate x average job size / hours per estimate. Same math as the client's own log. null until there's enough to say it.
export const GOAL = { hours: 2, close: 0.95 };
export function scorecard(jobs) {
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null), sent = jobs.filter((j) => j.sentAt), won = sent.filter((j) => j.outcome === "signed").length, decided = sent.filter((j) => j.outcome).length;
  const hours = avg(sent.map(workHours).filter((h) => h !== null)), size = avg(sent.map((j) => +j.price).filter((x) => x > 0)), close = decided ? won / decided : null;
  return { sent: sent.length, won, decided, hours, size, close, perHour: hours && size && close !== null ? (close * size) / hours : null, timed: sent.filter((j) => workHours(j) !== null).length, qc: sent.filter((j) => j.numbers?.usedQC).length, found: sent.reduce((a, j) => a + (+j.numbers?.qcAdded || 0), 0) };
}

// The scope as the person has it now: their wording over the AI's, plus the lines they added.
export function scopeNow(j) {
  if (!j.scope) return { lines: [], missing: [] };
  const mine = (l) => ({ ...l, ...((j.edits || {})[l.id] || {}), ...((j.edits || {})[l.id] ? { sizeUnsure: false, mine: true } : {}) });
  return { lines: [...j.scope.lines.map(mine), ...(j.added || []).map((l) => ({ ...l, note: "", unusual: false, mine: true, own: true }))], missing: j.scope.missing.map(mine) };
}
// What they changed, in a form the AI can learn from. null when they left it alone.
export function corrections(j) {
  if (!j.scope) return null;
  const m = j.marks || {}, E = j.edits || {}, all = [...j.scope.lines, ...j.scope.missing], t = (l) => [l.work, l.size].filter(Boolean).join(", ");
  const c = { reworded: all.filter((l) => E[l.id] && t(E[l.id]) !== t(l)).map((l) => ({ yours: t(l), theirs: t(E[l.id]) })), added: (j.added || []).map((l) => ({ room: l.room, section: l.section, work: t(l) })),
    taken_out: j.scope.lines.filter((l) => m[l.id] === "no").map(t), your_suggestion_not_needed: j.scope.missing.filter((l) => m[l.id] === "no").map(t), your_suggestion_they_had_missed: j.scope.missing.filter((l) => m[l.id] === "caught").map(t) };
  return c.reworded.length || c.added.length || c.taken_out.length || c.your_suggestion_not_needed.length ? c : null;
}
// How much of the final scope it got right on its own. Plain counting, no AI.
export function fit(j) {
  if (!j.agreedAt || !j.scope) return null;
  const no = { reworded: [], added: [], taken_out: [] }, c = corrections(j) || no, m = j.marks || {};
  if (j.items) { const x = itemFixes(j) || no, all = j.items.items.length, bad = x.reworded.length + x.taken_out.length; return all ? { right: Math.max(0, all - bad), of: all + x.added.length } : null; }
  const named = j.scope.lines.filter((l) => m[l.id] !== "no").length + j.scope.missing.filter((l) => ["in", "caught"].includes(m[l.id])).length, right = Math.max(0, named - c.reworded.length), of = named + c.added.length + c.taken_out.length;
  return of ? { right, of } : null;
}
// The item list as the person has it now, and what they changed about it.
export const itemsNow = (j) => {
  const M = j.itemMarks || {}, E = j.itemEdits || {}, all = [...(j.items?.items || []).map((x) => ({ ...x, ...(E[x.id] ? { ...E[x.id], how: E[x.id].how || "", get: E[x.id].qty === "" ? x.get : "", mine: true } : {}) })), ...(j.itemsAdded || []).map((x) => ({ ...x, how: x.how || "", get: "", mine: true }))];
  return all.map((x) => ({ ...x, mark: M[x.id] || "" }));
};
export const itemText = (x) => `${x.action} ${x.item}${x.qty === "" ? "" : `, ${x.qty} ${x.unit}`}`;
// "22 x 8" is 176. "44" is 44. Blank when it isn't a size.
export function sized(v) { const t = String(v ?? "").toLowerCase().replace(/,/g, "").replace(/\s*(square feet|sq ft|feet|ft|sf|lf|ea)\.?\s*$/, "").trim(), n = t.split(/\s*(?:x|×|\*|by)\s*/); if (!t || n.length > 3 || n.some((x) => !/^\d+(\.\d+)?$/.test(x))) return null; const qty = Math.round(n.reduce((a, x) => a * x, 1) * 10) / 10; return qty > 0 ? { qty, how: n.length > 1 ? n.join(" x ") : "" } : null; }
// Filling in a size that was missing is measuring, not a correction, so it teaches nothing.
export function itemFixes(j) {
  if (!j.items) return null;
  const E = j.itemEdits || {}, M = j.itemMarks || {}, rows = j.items.items, c = { reworded: rows.filter((x) => E[x.id] && itemText({ ...x, ...E[x.id] }) !== itemText(x) && !(x.qty === "" && E[x.id].item === x.item && (E[x.id].action || x.action) === x.action)).map((x) => ({ yours: itemText(x), theirs: itemText({ ...x, ...E[x.id] }) })), added: (j.itemsAdded || []).map((x) => ({ room: x.room, work: itemText(x) })), taken_out: rows.filter((x) => M[x.id] === "no").map(itemText) };
  return c.reworded.length || c.added.length || c.taken_out.length ? c : null;
}
// The handoff as blocks of [heading, ...lines]. The words are written once; the scope under them always matches the list.
export function handoffNow(j, layout) {
  const all = handoffWords(j).split(/\n\s*\n/).map((b) => b.split("\n").filter((x) => x.trim()).map((x) => x.replace(/^[-•]\s*/, ""))).filter((b) => b.length); if (!j.items) return all;
  return [...all, ...laid(itemsNow(j).filter((x) => x.mark !== "no"), layout).map(([t, rows]) => [`Scope: ${t}`, ...rows.map((x) => rowText(x, layout))])];
}
export const handoffWords = (j) => { const b = j.handoff?.body || ""; return j.items ? b.split(/\n\s*\n/).filter((x) => !/^Scope: /.test(x.trim())).join("\n\n") : b; };
// "14 x 12" is 168 square feet. Only for whole-surface work, and only from a size somebody said.
export function area(l) {
  if (!["Ceiling", "Floor", "Tile"].includes(l.section)) return "";
  const m = String(l.size || "").match(/^\s*(\d+(?:\.\d+)?)\s*(?:x|by|×)\s*(\d+(?:\.\d+)?)\s*(?:ft|feet)?\s*$/i);
  return m ? `${Math.round(m[1] * m[2]).toLocaleString("en-US")} sq ft` : "";
}

// "[how many openings]" is a fact only the estimator has. The page asks for it before the note can be copied.
export const BLANK = /\[([^\]]{1,80})\]/;
// ---------- the day: what needs a person, and what's already done ----------
export const isBlank = (j) => !(j.transcript || j.hasTranscript || j.name || j.notes || j.hasNotes || j.scope || j.final || j.price || j.sentAt || j.hereAt || j.log?.length);
export const stageOf = (j) => (j.outcome === "signed" ? "signed" : j.outcome === "lost" ? "lost" : j.sentAt ? "waiting" : "writing");
export function weekdaysSince(iso, to = new Date()) { const d = new Date(iso), end = localDay(to); let n = 0; if (isNaN(d)) return 0; while (localDay(d) < end) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n++; } return n; }
export function money(jobs, now = new Date()) {
  const sum = (xs) => xs.reduce((a, j) => a + (+j.price || 0), 0), open = jobs.filter((j) => stageOf(j) === "waiting"), won = jobs.filter((j) => stageOf(j) === "signed" && String(j.outcomeAt && localDay(j.outcomeAt)).slice(0, 7) === localDay(now).slice(0, 7));
  return { open: sum(open), openCount: open.length, writing: jobs.filter((j) => stageOf(j) === "writing").length, signed: sum(won) };
}
// Biggest open jobs that have gone quiet come first, with something real to ask about. A person makes the call.
export const QUIET = 2;
export function needs(jobs, now = new Date()) {
  const calls = [], todo = [];
  for (const j of jobs) {
    if (stageOf(j) === "waiting") {
      const last = [j.sentAt, ...(j.touches || []).filter((t) => t.to === "homeowner").map((t) => t.at)].sort((a, b) => new Date(a) - new Date(b)).at(-1), days = weekdaysSince(last, now);
      if (days >= QUIET) { calls.push({ kind: "call", id: j.id, who: j.people?.homeowner || j.name || "the homeowner", job: j.name, price: +j.price || 0, days, about: j.people?.cares?.[0]?.what || "" }); continue; }
    }
    const n = nextFor(j); if (n && !n.idle) todo.push({ kind: "do", id: j.id, job: j.name || "Untitled job", price: +j.price || 0, step: n.step, text: n.text, ...(n.left !== undefined ? { left: n.left } : {}) });
  }
  return [...calls.sort((a, b) => b.price - a.price), ...todo];
}
// ---------- find anything anyone said, on any job ----------
export function find(jobs, q) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8), out = []; if (!words.length) return out;
  const hit = (t) => { const l = t.toLowerCase(); return words.every((w) => l.includes(w)); };
  const cut = (t) => { const i = t.toLowerCase().indexOf(words[0]), a = Math.max(0, i - 50); return (a ? "…" : "") + t.slice(a, a + 160).trim() + (t.length > a + 160 ? "…" : ""); };
  for (const j of jobs) {
    const now = scopeNow(j), rows = [["walk", "Said on the walk", String(j.transcript || "").split("\n")], ["walk", "Your notes", [...String(j.notes || "").split("\n"), ...(j.log || []).map((x) => x.text)]], ["walk", "Promised", (j.people?.promises || []).map((p) => p.what + (p.due ? `, ${p.due}` : ""))],
      ["estimate", "In the scope", [...now.lines, ...now.missing.filter((l) => ["in", "caught"].includes((j.marks || {})[l.id]))].map((l) => [l.room, l.work, l.size].filter(Boolean).join(", "))], ["estimate", "An item", itemsNow(j).filter((x) => x.mark !== "no").map((x) => `${x.room ? x.room + ", " : ""}${itemText(x)}`)], ["handoff", "In the handoff", String(j.handoff?.body || "").split("\n").map((x) => x.replace(/^- /, ""))]];
    const got = [], seen = new Set(); if (hit(`${j.name || ""} ${j.owner?.first || ""} ${j.owner?.address || ""} ${j.owner?.phone || ""} ${j.owner?.email || ""}`)) got.push({ step: "", where: "", text: "" });
    for (const [step, where, list] of rows) { let n = 0; for (const t of list) if (n < 2 && t.trim() && hit(t) && !seen.has(t)) { seen.add(t); n++; got.push({ step, where, text: cut(t.trim()) }); } }
    out.push(...got.slice(0, 5).map((g) => ({ id: j.id, name: j.name || "Untitled job", ...g }))); if (out.length > 30) break;
  }
  return out.slice(0, 30);
}

// ---------- the company: its name on the paper, and what it keeps from each trade ----------
// Starting shares come from EDIFY's method. Insulation, cleaning and general are placeholders until a company sets its own.
export const KEEP = { Drywall: 50, Paint: 50, "Trim & carpentry": 50, Flooring: 45, Tile: 40, Cabinets: 40, Countertops: 37, Plumbing: 37, Electrical: 37, HVAC: 37, Insulation: 40, Cleaning: 40, General: 40 };
const CO = { first: "", welcomed: false, met: false, mix: [], size: "", close: "", hours: "", name: "", phone: "", line: "", logo: "", color: "#0B4F7A", zip: "", goal: "", material: 20, op: 20, sub: 20, target: 43, least: 30, books: {}, run: {}, runPass: {} };
export const shapeCo = (c, name = "") => ({ ...CO, name, ...(c || {}), keep: { ...KEEP, ...(c?.keep || {}) } });
export function patchCo(c, p) {
  const o = { ...(c || {}) }, pct = (v) => { const n = Number(v); return String(v).trim() !== "" && n >= 0 && n <= 90 ? Math.round(n * 10) / 10 : null; };
  for (const k of ["welcomed", "met"]) if (k in p) o[k] = !!p[k];
  if (Array.isArray(p.mix)) o.mix = MIX.filter((x) => p.mix.includes(x));
  for (const [k, max] of [["size", 1e7], ["close", 10], ["hours", 200]]) if (k in p) { const n = Number(String(p[k] ?? "").replace(/[$,\s]/g, "")); o[k] = n > 0 && n <= max ? Math.round(n * 10) / 10 : ""; }
  for (const [k, max] of [["first", 40], ["name", 80], ["phone", 40], ["line", 120]]) if (k in p) o[k] = String(p[k] ?? "").trim().slice(0, max);
  if ("logo" in p) { const v = String(p.logo || ""); if (!v || (v.length < 9e4 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v))) o.logo = v; }
  if (/^#[0-9a-f]{6}$/i.test(p.color || "")) o.color = p.color;
  if ("zip" in p) { const z = String(p.zip ?? "").trim(); if (/^(\d{5})?$/.test(z)) o.zip = z; }
  if ("goal" in p) { const n = Number(String(p.goal).replace(/[$,\s]/g, "")); o.goal = n > 0 && n < 1e9 ? n : ""; }
  for (const k of ["material", "op", "sub", "target", "least"]) if (k in p) { const n = pct(p[k]); if (n !== null) o[k] = n; }
  if (p.books && typeof p.books === "object") o.books = patchBooks(o.books, p.books);
  // What running over has taught us, and only after a yes: plan on this much more. k is labor, material, sub or all.
  if (p.run && ["labor", "material", "sub", "all"].includes(p.run.k)) { const n = Number(p.run.pct); if (Number.isFinite(n) && Math.abs(n) <= 100) o.run = { ...o.run, [p.run.k]: Math.round(n) }; }
  if (p.runPass && ["labor", "material", "sub", "all"].includes(p.runPass.k) && +p.runPass.n > 0) o.runPass = { ...o.runPass, [p.runPass.k]: Math.round(+p.runPass.n) };
  // The week's money check, kept so the next one can say what moved. And which trade a store usually goes to.
  if (p.week && typeof p.week === "object") { const w = p.week, d = /^\d{4}-\d{2}-\d{2}$/.test(w.at || "") ? w.at : localDay(), n = (v) => { const x = cash(v); return x === null ? "" : x; }, left = Object.fromEntries(Object.entries(w.left && typeof w.left === "object" ? w.left : {}).filter(([k, v]) => /^[A-Za-z0-9]{6,20}$/.test(k) && Number.isFinite(+v)).slice(0, 200).map(([k, v]) => [k, Math.round(+v)])); o.weeks = [...(o.weeks || []).filter((x) => x.at !== d), { at: d, left, owed: n(w.owed), bank: n(w.bank), bills: n(w.bills), ...(/^\d{4}-\d{2}-\d{2}$/.test(w.counted || "") ? { counted: w.counted } : {}) }].slice(-26); }
  if (p.store && typeof p.store === "object") { const k = String(p.store.k || "").slice(0, 40), s = p.store; if (/^[a-z][a-z ]+$/.test(k)) { const all = Object.entries(o.stores || {}).filter(([x]) => x !== k); o.stores = Object.fromEntries([...all, [k, s.skip ? { skip: true } : { kind: ["material", "sub", "other"].includes(s.kind) ? s.kind : "material", trade: Object.hasOwn(KEEP, s.trade || "") ? s.trade : "" }]].slice(-200)); } }
  if (p.keep && typeof p.keep === "object") for (const [k, v] of Object.entries(p.keep)) if (Object.hasOwn(KEEP, k)) { const n = pct(v); if (n !== null) o.keep = { ...o.keep, [k]: n }; }
  return o;
}
// "1.2m", "$400k" and "1,200,000" all count. Blank, or null when it isn't an amount.
export function cash(v) { const t = String(v ?? "").toLowerCase().replace(/[$,\s]/g, ""), m = t.match(/^(\d*\.?\d+)(k|m|mil|million|thousand)?$/); if (!t) return ""; if (!m) return null; const n = m[1] * (/^m/.test(m[2] || "") ? 1e6 : m[2] ? 1e3 : 1); return n < 1e10 ? Math.round(n * 100) / 100 : null; }
// A year of the business, typed by the owner: money.js turns it into their floor. Never sent to the AI.
function patchBooks(b, p) {
  const o = { ...(b || {}) }; delete o.share; delete o.inJob;
  for (const k of ["sales", "direct", "over", "wage"]) if (k in p) { const n = cash(p[k]); if (n !== null) o[k] = n; }
  // Charges off a bank file, waiting to be put on a job. Only the date, the store and the amount are kept, and only on the owner's sign-in.
  if (Array.isArray(p.pile)) { const seen = new Set(o.seen || []), add = p.pile.slice(0, 1000).filter((x) => x && /^[a-z0-9]{4,12}$/.test(x.id || "") && /^\d{4}-\d{2}-\d{2}$/.test(x.at || "") && +x.amount > 0 && +x.amount < 1e7 && !seen.has(x.id) && seen.add(x.id)).map((x) => ({ id: x.id, at: x.at, who: String(x.who || "").slice(0, 60), amount: Math.round(+x.amount * 100) / 100 })); o.pile = [...(o.pile || []), ...add].sort((a, c) => c.at.localeCompare(a.at)).slice(0, 1000); const kept = new Set(o.pile.map((x) => x.id)), lost = new Set(add.filter((x) => !kept.has(x.id)).map((x) => x.id)); o.seen = [...seen].filter((x) => !lost.has(x)).slice(-3000); }
  if (Array.isArray(p.sorted)) { const ids = new Set(p.sorted.map(String)); o.pile = (o.pile || []).filter((x) => !ids.has(x.id)); }
  if (p.split && +p.split.amount > 0) o.pile = (o.pile || []).map((x) => (x.id === p.split.id && +p.split.amount < x.amount ? { ...x, amount: Math.round(+p.split.amount * 100) / 100, part: (x.part || 0) + 1 } : x));
  for (const [k, max] of [["want", 60], ["burden", 150]]) if (k in p) { const t = String(p[k] ?? "").replace(/[%\s]/g, ""), n = Number(t); if (t === "") o[k] = ""; else if (n >= 0 && n <= max) o[k] = Math.round(n * 10) / 10; }
  if (p.sort && typeof p.sort === "object") for (const k of ["owner", "boss", "trucks", "gear", "taxes"]) { const x = p.sort[k]; if (!x || typeof x !== "object") continue; const was = o.sort?.[k] || {}, amt = "amt" in x ? cash(x.amt) : was.amt ?? ""; o.sort = { ...o.sort, [k]: { in: ["job", "over", "none"].includes(x.in) ? x.in : was.in || "", amt: amt === null ? was.amt ?? "" : amt } }; }
  return o;
}
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
// Their color as words on white paper. Falls back to near black when it would be hard to read.
export const inkOf = (hex) => (1.05 / (lum(hex) + 0.05) >= 4.5 ? hex : "#10161B");

// ---------- the budget: plain math on totals a person types. Never sent to the AI ----------
const BY = { Ceiling: "Drywall", Walls: "Drywall", Floor: "Flooring", "Millwork & trim": "Trim & carpentry", "Cabinetry & countertops": "Cabinets", Plumbing: "Plumbing", Electrical: "Electrical", HVAC: "HVAC", Tile: "Tile" };
export function tradeOf(x) {
  const t = String(x.item || x.work || "").toLowerCase();
  if (x.action === "Clean" || /\bclean|\bsoot|\bodor/.test(t)) return "Cleaning";
  if (["Move and store", "Protect"].includes(x.action)) return "General";
  if (/insulat/.test(t)) return "Insulation";
  if (x.action === "Paint" || (/^(paint|prime)\b/.test(t) && !x.action)) return "Paint";
  if (/countertop|\bquartz|\bgranite/.test(t)) return "Countertops";
  return BY[x.section] || "General";
}
// Two payers: rows hold what insurance pays for, and row.home holds the change order the homeowner pays for: { labor, material, credit }.
// A credit is work insurance is paying for that isn't getting done. It gives back the line cost only, so the overhead and profit on it stays,
// and the cost of that work comes off too. A credit bigger than the insurance line never takes off more cost than that line had.
// Labor: pay the trade what's left after the share you keep. Material: buy it for what's left after yours. A sub's bid is the cost, and the estimate's total for that trade is still the price.
export function budget(j, co) {
  const c = shapeCo(co), R = j.budget?.rows || {}, op = j.budget?.op ?? c.op, items = itemsNow(j).filter((x) => x.mark !== "no"), m = j.marks || {};
  const from = items.length ? items : [...scopeNow(j).lines, ...scopeNow(j).missing.filter((l) => ["in", "caught"].includes(m[l.id]))].filter((l) => m[l.id] !== "no"), has = new Set(from.map(tradeOf));
  const rows = Object.keys(KEEP).filter((t) => has.has(t) || R[t]).map((trade) => {
    const r = R[trade] || {}, insL = +r.labor || 0, insM = +r.material || 0, H = r.home || {}, homeL = +H.labor || 0, homeM = +H.material || 0, credit = +H.credit || 0, bid = +r.bid || 0, keep = c.keep[trade], up = 1 + op / 100;
    const ins = insL + insM, off = Math.min(credit, ins), part = ins ? insL / ins : 0, labor = insL + homeL - off * part, material = insM + homeM - off * (1 - part), work = ins + homeL + homeM - off, gone = off > 0 && work < 0.5;
    const sold = (ins + homeL + homeM) * up - credit, over = credit > ins + 0.5, auto = has.has(trade), base = { trade, keep, auto, labor: insL, material: insM, home: { labor: homeL, material: homeM, credit }, gone, over };
    const two = (a, b) => ({ ins: { price: a[0], cost: a[1] }, own: { price: b[0], cost: b[1] } });
    if (gone) return { ...base, sub: !!r.sub, bid, pay: 0, buy: 0, sold, most: 0, price: sold, cost: 0, set: true, ...two([ins * up, ins ? insL * (1 - keep / 100) + insM * (1 - c.material / 100) : 0], [sold - ins * up, -(insL * (1 - keep / 100) + insM * (1 - c.material / 100))]) };
    // The estimate already sells this trade for something. Subbing it out changes the cost, not what they're paid. Only with no total to go by is it the bid plus a markup.
    // One bid covers both payers, so each carries its part of it by the size of its work.
    if (r.sub) { const price = !bid ? 0 : work ? sold : bid * (1 + c.sub / 100), a = !bid ? 0 : work ? ins * up : price, k = !bid ? 0 : work ? Math.min(bid / work, up) * ins : bid; return { ...base, sub: true, bid, pay: bid, buy: 0, sold, most: sold * (1 - c.target / 100), price, cost: bid, set: bid > 0, ...two([a, k], [price - a, bid - k]) }; }
    const costs = (l, m) => l * (1 - keep / 100) + m * (1 - c.material / 100), pay = labor * (1 - keep / 100), buy = material * (1 - c.material / 100), mine = costs(insL, insM);
    return { ...base, sub: false, pay, buy, price: sold, cost: pay + buy, set: work > 0 || credit > 0, ...two([ins * up, mine], [sold - ins * up, pay + buy - mine]) };
  });
  const price = rows.reduce((a, r) => a + r.price, 0), cost = rows.reduce((a, r) => a + r.cost, 0), profit = price - cost;
  const side = (k) => { const p = rows.reduce((a, r) => a + r[k].price, 0), x = rows.reduce((a, r) => a + r[k].cost, 0); return { price: p, cost: x, margin: p > 0 ? ((p - x) / p) * 100 : null }; }, split = rows.some((r) => r.home.labor || r.home.material || r.home.credit) ? { ins: side("ins"), own: side("own") } : null;
  // The target is for the whole job. One part of it can come in under, as long as the job doesn't. needs: the price that would clear it at this cost.
  return { rows, op, price, cost, profit, split, needs: cost / (1 - c.target / 100), least: c.least, low: price > 0 && (profit / price) * 100 < c.least - 0.05, margin: price ? (profit / price) * 100 : null, target: c.target, short: price ? Math.max(0, (c.target / 100) * price - profit) : 0, set: rows.filter((r) => r.set).length };
}

// ---------- how the estimate is laid out: by room, or in the order the crews show up ----------
export const CREW = ["Get ready", "Tear-out", "Plumbing", "Electrical", "HVAC", "Insulation", "Drywall", "Paint", "Tile", "Flooring", "Cabinets", "Countertops", "Trim & carpentry", "Cleaning", "Everything else"];
export const crewOf = (x) => { if (["Protect", "Move and store"].includes(x.action)) return "Get ready"; if (x.action === "Take out") return "Tear-out"; const t = tradeOf(x); return t === "General" ? "Everything else" : t; };
export function laid(rows, layout) {
  const of = layout === "crew" ? crewOf : (x) => x.room || "Whole home", names = [...new Set(rows.map(of))]; if (layout === "crew") names.sort((a, b) => CREW.indexOf(a) - CREW.indexOf(b));
  return names.map((n) => [n, rows.filter((x) => of(x) === n)]);
}
export const rowText = (x, layout) => (layout === "crew" && x.room ? `${x.room}: ${itemText(x)}` : itemText(x));

// ---------- who this contractor is: what they said on day one, until their own jobs say it better ----------
export const MIX = ["Water", "Fire", "Storm", "Mold", "Remodels"];
export const ENOUGH = 5; // jobs before their real numbers take over from the ones they guessed
const lossOf = (j) => { const t = j.numbers?.lossType || j.people?.lossType || ""; return t === "Other" ? "Remodels" : MIX.includes(t) ? t : ""; };
export function known(jobs, co) {
  const c = shapeCo(co), S = scorecard(jobs), n = {}, all = jobs.map(lossOf).filter(Boolean); for (const t of all) n[t] = (n[t] || 0) + 1;
  const mix = MIX.filter((t) => c.mix.includes(t) || n[t] > 1).sort((a, b) => (n[b] || 0) - (n[a] || 0)), sent = jobs.filter((j) => j.sentAt), priced = sent.filter((j) => +j.price > 0).length;
  const one = (real, count, said) => (count >= ENOUGH ? { v: real, jobs: count, said } : said ? { v: said, jobs: 0, said } : null);
  return { mix, mixJobs: all.length >= ENOUGH ? all.length : 0, rare: mix.length ? MIX.filter((t) => !mix.includes(t)) : [], size: one(S.size, priced, +c.size || 0), close: one(S.close === null ? 0 : S.close * 10, S.decided, +c.close || 0), hours: one(S.hours, S.timed, +c.hours || 0) };
}
export const isRare = (j, k) => k.rare.includes(lossOf(j));
// The goal turned into jobs: how many have to sign each month, and how many have to go out to get there.
export function pace(goal, size, close) { const sign = goal > 0 && size > 0 ? Math.ceil(goal / size) : 0; return sign ? { sign, send: close > 0 ? Math.ceil((sign * 10) / close) : 0 } : null; }
// A price a long way from their usual is more often a typo than a mansion.
export const oddPrice = (price, k) => !!(price > 0 && k.size && (price > k.size.v * 8 || price < k.size.v / 15));
// ---------- what it picks up from the way they answer, by counting. Nothing changes until they say yes ----------
const ASKED = [
  ["contents", /contents|furniture|belongings|\bpack\b/, "moving and storing contents"], ["protect", /protect|dust (?:wall|control|barrier)|floor cover/, "floor protection and dust walls"],
  ["haul", /\bhaul|\bdebris\b|dumpster|dump fee/, "hauling and debris"], ["permit", /\bpermit/, "permits"], ["clean", /final clean|clean(?:ing)? (?:up|the house|at the end)|post.?construction clean/, "a final clean"],
  ["run", /supervis|run the job|project manage/, "someone to run the job"], ["test", /asbestos|\blead\b.*test|clearance|test(?:ed|ing)? (?:the |for )/, "testing before anything gets disturbed"],
  ["edge", /transition|threshold/, "transitions at the doorways"], ["insul", /insulat/, "insulation behind the wall"], ["seal", /\bprim(?:e|er|ing)\b|\bseal\b/, "sealing and priming"], ["reset", /detach|reset|take down and put back/, "detach and reset"],
];
export const STREAK = 3;
export function notices(jobs, r) {
  const passed = r?.passed || {}, has = new Set((r?.rules || []).map((x) => x.key).filter(Boolean)), out = [], order = [...jobs].filter((j) => j.scope?.missing?.length).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  for (const [k, is, name] of ASKED) {
    if (has.has(k + ":yes") || has.has(k + ":no")) continue;
    const votes = []; for (const j of order) { const ms = j.scope.missing.filter((l) => is.test(String(l.work).toLowerCase())).map((l) => (j.marks || {})[l.id]).filter(Boolean); if (ms.length) votes.push(ms.some((m) => m !== "no")); }
    const last = votes.slice(-STREAK), yes = last[0]; if (last.length < STREAK || last.some((v) => v !== yes)) continue;
    const key = `${k}:${yes ? "yes" : "no"}`; if (passed[key] && votes.length < passed[key] + STREAK) continue; // said no before: only ask again after three more jobs say the same thing
    out.push({ key, n: votes.length, kind: "scope", text: yes ? `When a job calls for ${name}, write it in. Don't ask me.` : `Don't ask me about ${name} unless somebody on the walk points right at it.`, why: yes ? `You said yes to it on your last ${STREAK} jobs that needed it.` : `You turned it down on your last ${STREAK} jobs.` });
  }
  return out;
}
// The size that keeps getting left behind on the walk.
export function gap(jobs) {
  const last = jobs.filter((j) => j.items).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5), n = {}; for (const j of last) for (const w of new Set(j.items.items.map((x) => x.want).filter(Boolean))) n[w] = (n[w] || 0) + 1;
  const [w, k] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || []; return k > 1 && k * 2 >= last.length ? { what: w, n: k, of: last.length } : null;
}

// ---------- their macros ----------
// One to a line: "Flood cut, 2 foot: flood cut, cut it two feet up". No colon means the name is what they say.
export const macroLines = (text) => String(text || "").split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, "").trim()).filter(Boolean).map((full) => { const [l, ...more] = full.split("|"), covers = more.join(",").replace(/^\s*(?:covers|puts in)\s*:?\s+/i, "").split(/[,;]/).map((c) => c.trim()).filter(Boolean), at = l.indexOf(":"), name = (at < 0 ? l : l.slice(0, at)).trim(), cues = (at < 0 ? l : l.slice(at + 1)).split(/[,;]/).map((c) => c.replace(/^["\u201c]+|["\u201d]+$/g, "").trim()).filter(Boolean); return { name, cues: cues.length ? cues : [name], covers }; }).filter((m) => m.name);
export const macroLine = (m) => `${m.name}: ${m.cues.join(", ")}${m.covers?.length ? ` | ${m.covers.join(", ")}` : ""}`;
const NUM = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
// Said a little differently is still said: cut, cuts and cutting, "two foot" and 2', are the same words.
const stem = (w) => { const n = NUM.indexOf(w); if (n >= 0) return String(n); if (/^(?:'|\u2019|feet|foot|ft)$/.test(w)) return "foot"; if (/^(?:"|\u201d|inch|inches)$/.test(w)) return "inch"; if (w.length < 4) return w; const s = w.replace(/(x|ch|sh|ss)es$/, "$1").replace(/([^s])s$/, "$1"), t = s.replace(/(?:ing|ed)$/, ""); return (t !== s && t.length > 2 ? t.replace(/([^ls])\1$/, "$1") : s).replace(/e$/, ""); };
const words = (t) => [...String(t || "").matchAll(/[a-z0-9/]+(?:['\u2019][a-z]+)?|['"\u2019\u201d](?=[\s.,;)]|$)/gi)].map((m) => ({ s: stem(m[0].toLowerCase()), at: m.index, end: m.index + m[0].length }));
const NOT = new Set(["no", "not", "never", "without", "skip", "don't", "doesn't", "won't", "didn't", "isn't", "aren't", "shouldn't", "can't", "instead", "don\u2019t", "doesn\u2019t", "won\u2019t", "didn\u2019t", "isn\u2019t"]);
// Where a cue was said in a walkthrough, with the words around it. "No flood cut" doesn't count.
function spoken(cue, text, W) {
  const c = words(cue).map((x) => x.s); if (!c.length || c.join("").length < 3) return "";
  for (let i = 0; i + c.length <= W.length; i++) {
    if (!c.every((w, k) => W[i + k].s === w)) continue;
    let a = i; while (a > 0 && i - a < 6 && !/[.!?\n]/.test(text.slice(W[a - 1].end, W[a].at))) a--;
    const e = i + c.length - 1; if (W.slice(Math.max(a, i - 4), i).some((w) => NOT.has(text.slice(w.at, w.end).toLowerCase()) && !/,/.test(text.slice(w.end, W[i].at)))) continue;
    let b = e; while (b + 1 < W.length && b - e < 7 && !/[.!?\n]/.test(text.slice(W[b].end, W[b + 1].at))) b++;
    return text.slice(W[a].at, W[b].end);
  }
  return "";
}
// The macros a job calls for: the ones whose words were said, the ones the AI heard said another way, and the ones they put on by hand.
export function macrosFor(j, macros = []) {
  const M = j.macroMarks || {}, ai = j.scope?.macros || [], text = [j.transcript, j.notes].filter(Boolean).join("\n"), W = macros.length ? words(text) : [], s = j.scope ? scopeNow(j).lines : [];
  const heardIn = s.map((l) => ({ room: l.room, t: [l.work, l.quote].filter(Boolean).join(". ") })).map((l) => ({ ...l, W: words(l.t) }));
  return macros.map((m) => { const cue = m.cues.find((c) => spoken(c, text, W)), said = ai.filter((x) => x.id === m.id), mark = M[m.id] || ""; if (!cue && !said.length && !mark) return null;
    const rooms = [...new Set([...said.map((x) => x.room), ...(cue ? heardIn.filter((l) => m.cues.some((c) => spoken(c, l.t, l.W))).map((l) => l.room) : [])].filter((r) => r && r !== "Whole home"))];
    return { id: m.id, name: m.name, rooms, quote: cue ? spoken(cue, text, W) : said[0]?.quote || "", mark: mark === "add" ? "" : mark }; }).filter(Boolean);
}
