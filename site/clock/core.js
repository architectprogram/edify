// EDIFY Clock: the rules. Pure functions, shared by the server (netlify/functions/clock-api.mjs),
// the live pages and the demo, so a job is always judged the same way everywhere.
// Nothing here holds or asks for estimate content, line items or prices. Keep it that way
// (Xactware EULA, and competitors must never see each other's pricing).

export const LIMIT_MIN = 120;            // arrival to sent
export const WINDOW_DAYS = 90;           // the public record looks back this far
export const STANDARD = { jobs: 10, onTime: 90, backed: 50, stopped: 10 }; // what the badge takes (last three are %)
export const NETWORK_MIN = { companies: 3, answers: 10 }; // carrier numbers across companies stay hidden below this
export const LOSS = ["Water", "Fire", "Mold", "Storm", "Remodel"];
export const PAYERS = { insurance: "Insurance claim", self: "Homeowner pays" };
export const CARRIERS = ["Allstate", "American Family", "Auto-Owners", "Chubb", "Cincinnati", "Country Financial", "Erie", "Farmers", "Grange", "Liberty Mutual", "Nationwide", "Progressive", "State Farm", "Travelers", "USAA", "Westfield", "Other"];
export const ANSWERS = { approved: "Approved as sent", changes: "Asked for something", review: "Still reviewing" };
export const ASKS = {
  photos: "More photos", sketch: "Measurements or sketch", why: "A note on why an item is needed", moisture: "Moisture readings or drying log",
  code: "Permit or code paperwork", bid: "A sub's written bid", quantity: "A quantity question", overlap: "An item they think is a duplicate", matching: "Why matching materials are needed", other: "Something else",
};
export const STOP_REASONS = ["Homeowner canceled the visit", "Not a job we do", "Unsafe to finish the walk", "Started by mistake"];

// Estimate sections, top to bottom, with the items that are easy to walk past. Plain words, no line-item codes.
export const SURFACES = {
  ceiling: ["Ceiling", ["Insulation above it", "Stain sealer before paint", "Texture to match", "Paint wall to wall, not just the patch", "Lights, fans and vents down and back up"]],
  walls: ["Walls", ["Insulation in the cavity", "Primer on new drywall", "Paint to a natural break", "Outlet covers off and on", "Wallpaper or paneling to match"]],
  floor: ["Floor", ["Pad or underlayment", "Transitions at doorways", "Same floor running into the next room", "Subfloor repair or leveling", "Appliances or toilet out and back"]],
  trim: ["Millwork and trim", ["Baseboard and shoe", "Door hardware off and on", "Stain or paint to match", "Closet shelves and rods"]],
  cabinets: ["Cabinets and countertops", ["Countertop off and back on", "Sink and faucet disconnect", "Toe kick and end panels", "Backsplash damage when the top comes off", "Hardware"]],
  plumbing: ["Plumbing", ["Shutoff valves and supply lines", "Fixture out and back", "Haul off the old fixture"]],
  electrical: ["Electrical", ["Outlets or switches that got wet", "Code upgrades the city will ask for", "Smoke detectors"]],
  hvac: ["HVAC", ["Registers off, cleaned, back on", "Duct cleaning", "Thermostat or low-voltage wire"]],
  tile: ["Tile", ["Grout", "Backer board and waterproofing", "Edge trim", "Sealer", "Extra labor for small or patterned tile"]],
};
const WHOLE = ["Contents: who moves them, where they sit", "Floor protection on the path in", "Permits", "Debris: trailer, haul off or dumpster", "Delivery for heavy material", "Sub bids, with your markup", "Final clean"];
const WHOLE_BY_LOSS = { Water: ["Dry readings before you close the wall"], Fire: ["Odor sealing behind new finishes", "Soot in rooms that did not burn"], Mold: ["Clearance test before rebuild"], Storm: ["Temporary cover until repairs start"], Remodel: ["Allowances written down"] };

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
export const promptId = (group, text) => `${group}.${slugify(text)}`;

// Every "easy to miss" question for a job, by room then whole job. state: undefined | "in" | "no"
export function promptsFor(job) {
  const out = [];
  for (const r of job.rooms || []) for (const s of Object.keys(SURFACES)) if (r.surfaces?.includes(s))
    for (const text of SURFACES[s][1]) { const id = promptId(s, text); out.push({ scope: r.id, room: r.name, group: SURFACES[s][0], id, text, state: r.checks?.[id] }); }
  if (job.rooms?.length) for (const text of [...WHOLE, ...(WHOLE_BY_LOSS[job.loss] || [])]) { const id = promptId("job", text); out.push({ scope: "job", room: "Whole job", group: "Whole job", id, text, state: job.checks?.[id] }); }
  return out;
}

const ms = (iso) => (iso ? Date.parse(iso) : NaN);
export const minutesBetween = (a, b) => (ms(b) - ms(a)) / 60000;
export const daysBetween = (a, b) => (ms(b) - ms(a)) / 86400000;
export const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (n, d) => (d ? Math.floor((100 * n) / d) : null); // floor: 89.9 is not 90

// state: running | late | sent | sent-late | stopped
export function clockOf(job, now = Date.now()) {
  if (job.stoppedAt) return { state: "stopped", minutes: null, left: null };
  const end = job.sentAt ? ms(job.sentAt) : now, minutes = Math.max(0, (end - ms(job.startedAt)) / 60000), left = LIMIT_MIN - minutes;
  return { state: job.sentAt ? (left >= 0 ? "sent" : "sent-late") : left >= 0 ? "running" : "late", minutes, left };
}

// All answers from the adjuster's own taps and from what the estimator logged, oldest first.
export const answersOf = (job) => [...(job.adj?.answers || []).map((a) => ({ ...a, from: "adjuster" })), ...(job.answers || []).map((a) => ({ ...a, from: "estimator" }))].sort((a, b) => ms(a.at) - ms(b.at));
const realAnswer = (a) => a.type !== "review";

// Did someone outside the company back this job up? A homeowner who says the arrival time is wrong cancels it.
export function backing(job) {
  if (job.home?.timesRight === false) return "disputed";
  if (job.home?.confirmedAt && !job.home.sameDevice) return "backed";
  if (job.adj?.receivedAt && !job.adj.sameDevice) return "backed";
  return "none";
}

// The public record. Every started job counts. One that ran out of time counts as late, sent or not.
export function record(jobs, now = Date.now()) {
  const recent = jobs.filter((j) => now - ms(j.startedAt) <= WINDOW_DAYS * 86400000);
  const stopped = recent.filter((j) => j.stoppedAt).length;
  const done = recent.filter((j) => !j.stoppedAt && clockOf(j, now).state !== "running");
  const disputed = done.filter((j) => backing(j) === "disputed").length;
  const onTime = done.filter((j) => clockOf(j, now).state === "sent" && backing(j) !== "disputed").length;
  const backed = done.filter((j) => backing(j) === "backed").length;
  const heard = done.map((j) => j.home?.heard).filter((h) => h === true || h === false);
  const r = {
    jobs: done.length, onTime, onTimePct: pct(onTime, done.length), backed, backedPct: pct(backed, done.length), disputed, stopped,
    stoppedPct: recent.length ? Math.ceil((100 * stopped) / recent.length) : 0,
    medianMin: median(done.filter((j) => j.sentAt).map((j) => clockOf(j).minutes)),
    heardYes: heard.filter(Boolean).length, heardAll: heard.length,
    since: jobs.map((j) => j.startedAt).sort()[0] || null, allTime: jobs.filter((j) => !j.stoppedAt && j.sentAt).length,
  };
  r.needs = [
    r.jobs < STANDARD.jobs && `${STANDARD.jobs - r.jobs} more clocked job${STANDARD.jobs - r.jobs === 1 ? "" : "s"}`,
    r.jobs > 0 && r.onTimePct < STANDARD.onTime && `${STANDARD.onTime}% on time (now ${r.onTimePct}%)`,
    r.jobs > 0 && r.backedPct < STANDARD.backed && `${STANDARD.backed}% confirmed by the homeowner or adjuster (now ${r.backedPct}%)`,
    r.stoppedPct > STANDARD.stopped && `${STANDARD.stopped}% or fewer stopped clocks (now ${r.stoppedPct}%)`,
  ].filter(Boolean);
  r.earned = r.jobs > 0 && r.needs.length === 0;
  return r;
}

// What one carrier has done on these jobs: how fast it answered and what it asked for.
export function carrierMemory(jobs, carrier, now = Date.now()) {
  const sent = jobs.filter((j) => j.payer === "insurance" && j.carrier === carrier && j.sentAt && !j.stoppedAt);
  const firsts = sent.map((j) => [j, answersOf(j).find(realAnswer)]).filter(([, a]) => a);
  const asks = {};
  for (const j of sent) for (const k of new Set(answersOf(j).flatMap((a) => a.asks || []))) asks[k] = (asks[k] || 0) + 1;
  return {
    carrier, sent: sent.length, answered: firsts.length, waiting: sent.length - firsts.length,
    medianDays: median(firsts.map(([j, a]) => daysBetween(j.sentAt, a.at))),
    asSentPct: pct(firsts.filter(([, a]) => a.type === "approved").length, firsts.length),
    oldestWait: Math.max(0, ...sent.filter((j) => !answersOf(j).some(realAnswer)).map((j) => daysBetween(j.sentAt, new Date(now).toISOString()))),
    asks: Object.entries(asks).map(([id, n]) => ({ id, text: ASKS[id] || id, n })).sort((a, b) => b.n - a.n || a.text.localeCompare(b.text)),
  };
}

// Carrier numbers across companies. groups: [[clientId, jobs]]. full=true (EDIFY only) also returns the thin ones.
export function network(groups, now = Date.now(), full = false) {
  const names = new Set(groups.flatMap(([, js]) => js.filter((j) => j.payer === "insurance" && j.carrier && j.carrier !== "Other").map((j) => j.carrier)));
  return [...names].map((c) => {
    const m = carrierMemory(groups.flatMap(([, js]) => js), c, now);
    m.companies = groups.filter(([, js]) => carrierMemory(js, c, now).answered > 0).length;
    m.enough = m.companies >= NETWORK_MIN.companies && m.answered >= NETWORK_MIN.answers;
    return m;
  }).filter((m) => full || m.enough).sort((a, b) => b.answered - a.answered || a.carrier.localeCompare(b.carrier));
}

export const fmtLeft = (min) => { const s = Math.max(0, Math.round(Math.abs(min) * 60)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`; };
export const fmtMin = (min) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}`; };
export const fmtDays = (d) => (d < 1 ? `${Math.max(1, Math.round(d * 24))} hour${Math.round(d * 24) > 1 ? "s" : ""}` : `${Math.round(d * 10) / 10} day${Math.round(d * 10) / 10 === 1 ? "" : "s"}`);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Live badge for a contractor's own website and email signature.
export function badgeSvg(name, rec) {
  const big = !rec ? "No live record" : rec.earned ? `${rec.onTimePct}% on time` : "Record in progress";
  const small = !rec ? "This badge is not active" : rec.earned ? `${rec.jobs} jobs timed in the last ${WINDOW_DAYS} days` : `${rec.jobs} job${rec.jobs === 1 ? "" : "s"} timed so far`;
  const ticks = Array.from({ length: 24 }, (_, i) => { const a = (i * 15 * Math.PI) / 180, on = rec?.earned; return `<line x1="${(42 + 21 * Math.sin(a)).toFixed(1)}" y1="${(42 - 21 * Math.cos(a)).toFixed(1)}" x2="${(42 + 28 * Math.sin(a)).toFixed(1)}" y2="${(42 - 28 * Math.cos(a)).toFixed(1)}" stroke="${on ? "#E3262F" : "#6b7079"}" stroke-width="3"/>`; }).join("");
  const label = `${name || "EDIFY Clock"}: ${big}. ${small}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="84" viewBox="0 0 320 84" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><rect width="320" height="84" rx="12" fill="#1E2024"/>${ticks}<text x="42" y="48" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="16" fill="#fff">2h</text><text x="86" y="28" font-family="Arial,sans-serif" font-size="12" fill="#c9ccd2">Two-hour estimates, timed by EDIFY</text><text x="86" y="50" font-family="Arial,sans-serif" font-weight="700" font-size="20" fill="#fff">${esc(big)}</text><text x="86" y="69" font-family="Arial,sans-serif" font-size="12" fill="#c9ccd2">${esc(small)}</text></svg>`;
}
