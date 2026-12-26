// Second Chair: plain math shared by the screen and the server. No prompts and no secrets in here (this file is public).
const DAY = 864e5;
export const localDay = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
export const addWeekdays = (iso, n) => { const d = new Date(iso.length <= 10 ? iso + "T12:00" : iso); while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n--; } return localDay(d); };

// The follow-up rhythm after an estimate goes out, in weekdays after it was sent.
// Never less than two weekdays after the last message either way.
export const RHYTHM = [
  { day: 1, to: "adjuster", why: "Confirm the estimate arrived and ask if anything needs explaining" },
  { day: 2, to: "homeowner", why: "Tell the homeowner where things stand" },
  { day: 5, to: "adjuster", why: "Ask for a status and offer the answer to the likeliest question" },
  { day: 7, to: "homeowner", why: "Keep the homeowner in the loop and confirm the start plan" },
  { day: 10, to: "adjuster", why: "Ask who can move the file forward and what they still need" },
  { day: 15, to: "homeowner", why: "Ask plainly if they still want you to do the work" },
];

// The next thing a job needs: one thing, never a list.
export function nextFor(j, today = localDay()) {
  if (j.outcome) return null;
  if (!j.scope) return { due: today, kind: "listen", text: "Finish the walkthrough" };
  if (!j.sentAt) {
    const open = [...j.scope.lines, ...j.scope.missing].filter((l) => !(j.marks || {})[l.id]).length;
    if (open) return { due: today, kind: "check", text: `Check the scope: ${open} item${open === 1 ? "" : "s"} left` };
    return { due: today, kind: j.read ? "send" : "read", text: j.read ? "Send the estimate" : "Read it before they do" };
  }
  const waiting = (j.replies || []).find((r) => !r.handled);
  if (waiting) return { due: today, kind: "reply", text: `Answer the ${waiting.from === "other" ? "message" : waiting.from}` };
  const done = (j.touches || []).filter((t) => t.step !== undefined).map((t) => t.step);
  const i = RHYTHM.findIndex((_, n) => !done.includes(n));
  if (i < 0) return { due: today, kind: "decide", text: "Decide: still alive, or lost?" };
  const last = [...(j.touches || []).filter((t) => t.text).map((t) => t.at), ...(j.replies || []).map((r) => r.at)].sort().pop();
  const due = [addWeekdays(j.sentAt, RHYTHM[i].day), last && i > 0 ? addWeekdays(last, 2) : ""].sort().pop();
  return { due, kind: "nudge", step: i, to: RHYTHM[i].to, text: RHYTHM[i].why };
}
export function dueToday(jobs, today = localDay()) {
  const rank = { reply: 0, listen: 1, send: 2, read: 3, check: 4, nudge: 5, decide: 6 };
  return jobs.map((j) => ({ job: j, next: nextFor(j, today) })).filter((x) => x.next && x.next.due <= today)
    .sort((a, b) => rank[a.next.kind] - rank[b.next.kind] || a.next.due.localeCompare(b.next.due));
}

export const hoursToSend = (j) => (j.walkedAt && j.sentAt ? Math.max(0, (new Date(j.sentAt) - new Date(j.walkedAt)) / 36e5) : null);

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
export const shopMemory = (jobs, estimator = "", exceptId = "") => {
  const others = jobs.filter((j) => j.id !== exceptId);
  const mine = others.filter((j) => j.people && (j.estimator || "") === (estimator || "")).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return { asked: lessons(others).asked.slice(0, 6).map(({ topic, n, last }) => ({ topic, times: n, examples: last })), lastFocus: mine[0]?.people.focus.id || "" };
};

// The part of a job each AI step needs.
export function brief(j, extra = {}) {
  const all = j.scope ? [...j.scope.lines, ...j.scope.missing.map((m) => ({ ...m, size: "", note: "" }))] : [];
  const m = j.marks || {}, pick = (f) => all.filter((l) => f(m[l.id])).map((l) => ({ id: l.id, room: l.room, section: l.section, work: l.work, size: l.size || "", note: (j.notesFor || {})[l.id] ?? l.note ?? "" }));
  return {
    name: j.name, transcript: j.transcript || "", notes: j.notes || "", estimator: j.estimator || "", company: j.company || "", price: j.price || "", homeowner: j.people?.homeowner || "",
    inEstimate: pick((x) => x === "in" || x === "caught"), leftOut: pick((x) => x === "no"), undecided: pick((x) => !x),
    cares: (j.people?.cares || []).map((c) => c.what), promises: (j.people?.promises || []).map(({ what, due }) => ({ what, due })),
    questions: (j.read?.questions || []).map(({ id, who, topic, question, note }) => ({ id, who, topic, question, note })),
    touches: (j.touches || []).slice(-6).map(({ at, to, text }) => ({ on: String(at).slice(0, 10), to, message: String(text || "").slice(0, 1200) })),
    ...extra,
  };
}
