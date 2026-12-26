// Second Chair: plain math shared by the screen and the server. No prompts and no secrets in here (this file is public).
const DAY = 864e5;
export const localDay = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
export const addWeekdays = (iso, n) => { const d = new Date(iso.length <= 10 ? iso + "T12:00" : iso); while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n--; } return localDay(d); };

// The next thing a job needs: one thing, never a list. step is the screen it lives on.
export function nextFor(j) {
  const n = j.numbers || {};
  if (!j.scope) return { step: "walk", text: j.transcript ? "Read the walkthrough" : "Add the walkthrough" };
  if (!j.agreedAt) return { step: "check", text: "Check the scope" };
  if (!j.items) return { step: "items", text: "Make the line items" };
  if (!j.sentAt) { const left = itemsNow(j).filter((x) => !x.mark).length; return left ? { step: "items", text: `${left} line item${left === 1 ? "" : "s"} left to enter` } : { step: "numbers", text: "Log it once it's sent" }; }
  if (!(n.siteMin > 0 && n.writeMin > 0 && j.price)) return { step: "numbers", text: "Finish its numbers" };
  return j.outcome ? null : { step: "numbers", text: "Waiting on a yes", idle: true };
}

export const hoursToSend = (j) => (j.walkedAt && j.sentAt ? Math.max(0, (new Date(j.sentAt) - new Date(j.walkedAt)) / 36e5) : null);

// Time on site plus time writing. Never nights or waiting.
export const workHours = (j) => { const n = j.numbers || {}; return n.siteMin > 0 && n.writeMin > 0 ? (n.siteMin + n.writeMin) / 60 : null; };
// The scorecard: close rate x average job size / hours per estimate. Same math as the client's own log. null until there's enough to say it.
export const GOAL = { hours: 2, close: 0.95 };
export function scorecard(jobs) {
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null), sent = jobs.filter((j) => j.sentAt), won = sent.filter((j) => j.outcome === "signed").length, decided = sent.filter((j) => j.outcome).length;
  const hours = avg(sent.map(workHours).filter((h) => h !== null)), size = avg(sent.map((j) => +j.price).filter((x) => x > 0)), close = decided ? won / decided : null;
  return { sent: sent.length, won, decided, hours, size, close, perHour: hours && size && close !== null ? (close * size) / hours : null, timed: sent.filter((j) => workHours(j) !== null).length, qc: sent.filter((j) => j.numbers?.usedQC).length };
}

// What the shop has learned. Counts only things a person confirmed.
export function lessons(jobs) {
  const asked = {}, habits = {}; let asks = 0, predicted = 0, replies = 0, caught = 0, walks = 0;
  const byDate = [...jobs].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  for (const j of byDate) {
    caught += Object.values(j.marks || {}).filter((m) => m === "caught").length;
    for (const r of j.replies || []) {
      if (r.from !== "adjuster") continue; replies++;
      for (const a of r.asks || []) { asks++; if (a.predictedId) predicted++; const t = (asked[a.topic] ||= { n: 0, last: [] }); t.n++; t.last = [a.ask, ...t.last].slice(0, 3); }
    }
    if (j.people) { walks++; for (const h of j.people.habits) { const x = (habits[h.id] ||= { did: 0, of: 0, run: [] }); x.of++; if (h.did) x.did++; x.run = [...x.run, h.did].slice(-10); } }
  }
  const times = jobs.map(hoursToSend).filter((h) => h !== null);
  return { asked: Object.entries(asked).map(([topic, v]) => ({ topic, ...v })).sort((a, b) => b.n - a.n), asks, predicted, replies, caught, walks, habits,
    sent: jobs.filter((j) => j.sentAt).length, signed: jobs.filter((j) => j.outcome === "signed").length, lost: jobs.filter((j) => j.outcome === "lost").length,
    avgHours: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null };
}

// What the AI is told about this shop before it reads a new estimate.
export const shopMemory = (jobs, estimator = "", exceptId = "", rhythm = {}) => {
  const others = jobs.filter((j) => j.id !== exceptId);
  const mine = others.filter((j) => j.people && (j.estimator || "") === (estimator || "")).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return { asked: lessons(others).asked.slice(0, 6).map(({ topic, n, last }) => ({ topic, times: n, examples: last })), lastFocus: mine[0]?.people.focus.id || "", rhythm };
};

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
  const c = corrections(j) || { reworded: [], added: [], taken_out: [] }, m = j.marks || {};
  const named = j.scope.lines.filter((l) => m[l.id] !== "no").length + j.scope.missing.filter((l) => ["in", "caught"].includes(m[l.id])).length, right = Math.max(0, named - c.reworded.length), of = named + c.added.length + c.taken_out.length;
  return of ? { right, of } : null;
}
// The item list as the person has it now, and what they changed about it.
export const itemsNow = (j) => {
  const M = j.itemMarks || {}, E = j.itemEdits || {}, all = [...(j.items?.items || []).map((x) => ({ ...x, ...(E[x.id] ? { ...E[x.id], how: "", get: E[x.id].qty === "" ? x.get : "", mine: true } : {}) })), ...(j.itemsAdded || []).map((x) => ({ ...x, how: "", get: "", mine: true }))];
  return all.map((x) => ({ ...x, mark: M[x.id] || "" }));
};
export const itemText = (x) => `${x.action} ${x.item}${x.qty === "" ? "" : `, ${x.qty} ${x.unit}`}`;
export function itemFixes(j) {
  if (!j.items) return null;
  const E = j.itemEdits || {}, M = j.itemMarks || {}, rows = j.items.items, c = { reworded: rows.filter((x) => E[x.id] && itemText({ ...x, ...E[x.id] }) !== itemText(x)).map((x) => ({ yours: itemText(x), theirs: itemText({ ...x, ...E[x.id] }) })), added: (j.itemsAdded || []).map((x) => ({ room: x.room, work: itemText(x) })), taken_out: rows.filter((x) => M[x.id] === "no").map(itemText) };
  return c.reworded.length || c.added.length || c.taken_out.length ? c : null;
}
// "14 x 12" is 168 square feet. Only for whole-surface work, and only from a size somebody said.
export function area(l) {
  if (!["Ceiling", "Floor", "Tile"].includes(l.section)) return "";
  const m = String(l.size || "").match(/^\s*(\d+(?:\.\d+)?)\s*(?:x|by|×)\s*(\d+(?:\.\d+)?)\s*(?:ft|feet)?\s*$/i);
  return m ? `${Math.round(m[1] * m[2]).toLocaleString("en-US")} sq ft` : "";
}

// The part of a job each AI step needs.
export function brief(j, extra = {}) {
  const now = scopeNow(j), all = [...now.lines, ...now.missing.map((m) => ({ size: "", note: "", ...m }))];
  const m = { ...Object.fromEntries((j.added || []).map((l) => [l.id, "in"])), ...j.marks }, pick = (f) => all.filter((l) => f(m[l.id])).map((l) => ({ id: l.id, room: l.room, section: l.section, work: l.work, size: l.size || "", note: (j.notesFor || {})[l.id] ?? l.note ?? "" }));
  return {
    name: j.name, transcript: j.transcript || "", notes: j.notes || "", estimator: j.estimator || "", company: j.company || "", price: j.price || "", homeowner: j.people?.homeowner || "",
    inEstimate: pick((x) => x === "in" || x === "caught"), leftOut: pick((x) => x === "no"), undecided: pick((x) => !x),
    cares: (j.people?.cares || []).map((c) => c.what), promises: (j.people?.promises || []).map(({ what, due }) => ({ what, due })),
    questions: (j.read?.questions || []).map(({ id, who, topic, question, note }) => ({ id, who, topic, question, note })),
    touches: (j.touches || []).slice(-6).map(({ at, to, text }) => ({ on: String(at).slice(0, 10), to, message: String(text || "").slice(0, 1200) })),
    sure: all.filter((l) => !l.sizeUnsure).map((l) => `${l.work} ${l.size || ""}`), still: (j.scope?.unknown || []).map((u) => u.what),
    first: extra.part === "items" ? (j.items?.items || []).map(itemText) : (j.scope?.lines || []).map(({ room, section, work, size }) => ({ room, section, work, size })), corrections: extra.part === "items" ? itemFixes(j) : corrections(j),
    ...extra,
  };
}
