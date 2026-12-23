// The job clock. Shared by the portal page (so taps work with no signal) and portal-api.mjs (which saves them).
// job.clock = { phase: "site" | "away" | "writing", since } while a job is open, null once the estimate is sent.
// job.timed = the minutes came from the clock, not from memory. Typing over them later clears it (see portal-api.mjs).
// siteMin and writeMin hold the finished minutes. Time away from the estimate is never counted as work.
export const ACTS = ["arrive", "leave", "write", "pause", "sent"];
const FROM = { arrive: [undefined], leave: ["site"], write: ["site", "away"], pause: ["writing"], sent: ["site", "away", "writing"] };

export function clockStep(job, act, at) {
  const phase = job.clock?.phase;
  // A tap that no longer fits (sent twice, or replayed after a sync) changes nothing.
  if (!FROM[act]?.includes(phase) || Number.isNaN(Date.parse(at))) return job;
  if (act === "arrive") return job.inspectedAt ? job : { ...job, inspectedAt: at, clock: { phase: "site", since: at } };
  const min = Math.max(0, (new Date(at) - new Date(job.clock.since)) / 60000);
  const next = { ...job };
  if (phase === "site") next.siteMin = Math.round((Number(job.siteMin) || 0) + min);
  if (phase === "writing") next.writeMin = Math.round((Number(job.writeMin) || 0) + min);
  if (act === "sent") { next.sentAt = at; next.clock = null; next.timed = true; }
  else next.clock = { phase: act === "write" ? "writing" : "away", since: at };
  return next;
}

// Local time with its offset ("2026-12-22T14:05:00-06:00"): exact, and still shows the client's own calendar day.
export function stamp(d = new Date()) {
  const p = (n) => String(Math.trunc(Math.abs(n))).padStart(2, "0"), o = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${o < 0 ? "-" : "+"}${p(o / 60)}:${p(o % 60)}`;
}
