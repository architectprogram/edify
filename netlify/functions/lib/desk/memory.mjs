// What Second Chair tells the AI about a job and a company. Runs on the server only, so nobody using the product can read how it's put together.
import { cover, PLAIN, hoursToSend, scopeNow, corrections, itemsNow, itemText, itemFixes, known } from "../../../../site/portal/desk/logic.js";

// What the shop has learned. Counts only things a person confirmed.
export function lessons(jobs) {
  const asked = {}, habits = {}; let asks = 0, predicted = 0, replies = 0, caught = 0, walks = 0;
  const byDate = [...jobs].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  for (const j of byDate) {
    caught += Object.values(j.marks || {}).filter((m) => m === "caught").length;
    for (const r of j.replies || []) {
      if (r.from !== "adjuster") continue; replies++;
      for (const a of r.asks || []) { asks++; if (a.predictedId) predicted++; const t = (asked[a.topic] ||= { n: 0, last: [] }); t.n++; t.last = [cover(j.owner, PLAIN).text(a.ask), ...t.last].slice(0, 3); }
    }
    if (j.people) { walks++; for (const h of j.people.habits) { const x = (habits[h.id] ||= { did: 0, of: 0, run: [] }); x.of++; if (h.did) x.did++; x.run = [...x.run, h.did].slice(-10); } }
  }
  const times = jobs.map(hoursToSend).filter((h) => h !== null);
  return { asked: Object.entries(asked).map(([topic, v]) => ({ topic, ...v })).sort((a, b) => b.n - a.n), asks, predicted, replies, caught, walks, habits,
    sent: jobs.filter((j) => j.sentAt).length, signed: jobs.filter((j) => j.outcome === "signed").length, lost: jobs.filter((j) => j.outcome === "lost").length,
    avgHours: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null };
}

// What the AI is told about this shop before it reads a new estimate.
export const shopMemory = (jobs, estimator = "", exceptId = "", rhythm = {}, co = null) => {
  const others = jobs.filter((j) => j.id !== exceptId);
  const mine = others.filter((j) => j.people && (j.estimator || "") === (estimator || "")).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return { asked: lessons(others).asked.slice(0, 6).map(({ topic, n, last }) => ({ topic, times: n, examples: last })), lastFocus: mine[0]?.people.focus.id || "", rhythm,
    usual: usualOf(others, co), sent: lookBack(others, jobs.find((j) => j.id === exceptId), rhythm.taught), fixes: pastFixes(others) };
};

const usualOf = (jobs, co) => { const k = known(jobs, co); return k.mix.length ? { everyday: k.mix, rarely: k.rare } : null; };

// The estimates they already sent that are most like this one. Sending it was their yes. Goes out without the name or address.
const THINGS = "drywall ceiling texture popcorn insulation oak hardwood lvp vinyl laminate carpet tile grout cabinet vanity counter quartz granite shower tub toilet sink dishwasher baseboard casing door window paint wallpaper paneling fireplace stairs basement attic roof shingle siding gutter soot smoke mold sewage subfloor furnace duct outlet wiring kitchen bathroom bedroom garage".split(" ");
const things = (t) => { const l = String(t || "").toLowerCase(); return THINGS.filter((w) => l.includes(w)); };
function lookBack(others, j, taught = []) {
  if (!j) return []; const mine = things(`${j.transcript} ${j.notes || ""}`), skip = new Set(taught);
  return others.filter((o) => o.sentAt && o.items && !skip.has(o.id)).map((o) => { const rows = itemsNow(o).filter((x) => x.mark !== "no"), t = rows.map((x) => `${x.room ? x.room + ": " : ""}${itemText(x)}`).join("\n"), b = things(t), hit = b.filter((w) => mine.includes(w)).length; return { o, t, near: hit / Math.max(1, new Set([...mine, ...b]).size) }; })
    .filter((x) => x.near > 0).sort((a, b) => b.near - a.near || String(b.o.sentAt).localeCompare(String(a.o.sentAt))).slice(0, 3).map(({ o, t }) => cover(o.owner, PLAIN).text(t).slice(0, 5000));
}
// What they fixed on other jobs, so a habit can be told apart from a one-time thing.
const pastFixes = (others) => [...others].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map((o) => { const c = corrections(o), i = itemFixes(o); return c || i ? cover(o.owner, PLAIN).hide({ ...(c ? { scope: c } : {}), ...(i ? { items: i } : {}) }) : null; }).filter(Boolean).slice(0, 8);

// A note with a blank still in it isn't a fact yet, so the sentence with the blank stays home.
const whole = (t) => (t.includes("[") ? t.split(/(?<=[.!?])\s+/).filter((s) => !/[[\]]/.test(s)).join(" ") : t);
// The part of a job each AI step needs.
export function brief(j, extra = {}) {
  const now = scopeNow(j), all = [...now.lines, ...now.missing.map((m) => ({ size: "", note: "", ...m }))];
  const m = { ...Object.fromEntries((j.added || []).map((l) => [l.id, "in"])), ...j.marks }, pick = (f) => all.filter((l) => f(m[l.id])).map((l) => ({ id: l.id, room: l.room, section: l.section, work: l.work, size: l.size || "", note: whole((j.notesFor || {})[l.id] ?? l.note ?? "") }));
  // Once there's a list, the list is the truth: what they left out of it is out, and what they added is in.
  const its = j.items ? itemsNow(j) : [], cut = (id) => its.some((x) => x.line === id) && its.every((x) => x.line !== id || x.mark === "no"), more = its.filter((x) => x.id[0] === "x").map((x) => ({ id: x.id, room: x.room, section: x.section, work: `${x.action} ${x.item}`, size: x.qty === "" ? "" : `${x.qty} ${x.unit}`, note: "" }));
  return {
    owner: j.owner ? { last: j.owner.last, first: j.owner.first, address: j.owner.address } : null, name: j.name, transcript: j.transcript || "", notes: [j.notes, ...(j.log || []).map((x) => x.text)].filter(Boolean).join("\n"), estimator: j.estimator || "", company: j.company || "", price: j.final ? "" : j.price || "", homeowner: j.people?.homeowner || "",
    inEstimate: [...pick((x) => x === "in" || x === "caught").filter((l) => !cut(l.id)), ...more], leftOut: [...pick((x) => x === "no"), ...pick((x) => x === "in" || x === "caught").filter((l) => cut(l.id))], undecided: pick((x) => !x),
    cares: (j.people?.cares || []).map((c) => c.what), promises: (j.people?.promises || []).map(({ what, due }) => ({ what, due })),
    questions: (j.read?.questions || []).map(({ id, who, topic, question, note }) => ({ id, who, topic, question, note })),
    touches: (j.touches || []).slice(-6).map(({ at, to, text }) => ({ on: String(at).slice(0, 10), to, message: String(text || "").slice(0, 1200) })),
    sure: all.filter((l) => !l.sizeUnsure).map((l) => `${l.work} ${l.size || ""}`), still: (j.scope?.unknown || []).map((u) => u.what),
    first: extra.part === "items" ? (j.items?.items || []).map(itemText) : (j.scope?.lines || []).map(({ room, section, work, size }) => ({ room, section, work, size })), corrections: extra.part === "items" ? itemFixes(j) : corrections(j),
    ...extra,
  };
}
