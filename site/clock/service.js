// EDIFY Clock: what each person can see and do. Runs on the server over the portal store,
// and in the browser over a Map for the demo. Times always come from now(), never from the caller.
//   clock/<clientId>/<jobId>/job    written only by the contractor
//   clock/<clientId>/<jobId>/home   written only by the homeowner's page
//   clock/<clientId>/<jobId>/adj    written only by the adjuster's page
//   clocktok/<token>                { c, j, role } for the two shared links
//   clockset/<clientId>, clockslug/<slug>   public record settings
import { CARRIERS, LOSS, PAYERS, ANSWERS, ASKS, STOP_REASONS, SURFACES, LIMIT_MIN, STANDARD, WINDOW_DAYS, clockOf, answersOf, backing, record, carrierMemory, network, promptsFor } from "./core.js";

export class ClockError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const bad = (m, s) => { throw new ClockError(m, s); };
const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const LINK_DAYS = 180;

export function makeClock({ store, now = () => Date.now(), rand, carriers = CARRIERS }) {
  const iso = () => new Date(now()).toISOString();
  const get = (k) => store.get(k, { type: "json" });
  const put = (k, v) => store.setJSON(k, v);
  const readAll = async (prefix) => {
    if (store.listJSON) return store.listJSON({ prefix });
    const { blobs } = await store.list({ prefix });
    return (await Promise.all(blobs.map(async ({ key }) => ({ key, data: await get(key) })))).filter((r) => r.data);
  };
  const group = (rows) => {
    const by = new Map();
    for (const { key, data } of rows) { const [, c, j, part] = key.split("/"); const g = by.get(`${c}/${j}`) || {}; g[part] = data; by.set(`${c}/${j}`, g); }
    const out = new Map();
    for (const [k, g] of by) if (g.job) { const c = k.split("/")[0]; if (!out.has(c)) out.set(c, []); out.get(c).push({ ...g.job, home: g.home || null, adj: g.adj || null }); }
    for (const js of out.values()) js.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return out;
  };
  const jobs = async (c) => group(await readAll(`clock/${c}/`)).get(c) || [];
  const everyone = async () => [...group(await readAll("clock/")).entries()];
  const one = async (c, j) => {
    if (!/^[\w]{6,24}$/.test(j || "")) bad("Job not found", 404);
    const [job, home, adj] = await Promise.all(["job", "home", "adj"].map((p) => get(`clock/${c}/${j}/${p}`)));
    return job ? { ...job, home, adj } : bad("Job not found", 404);
  };
  const saveJob = async (c, { home, adj, ...job }) => { await put(`clock/${c}/${job.id}/job`, job); };
  const settings = async (c) => (await get(`clockset/${c}`)) || { published: false, slug: "", name: "" };
  const company = async (c) => { const [s, k] = await Promise.all([settings(c), get(`clients/${c}`)]); return s.name || k?.company || k?.name || "Your contractor"; };

  const view = (j) => ({ ...j, clock: clockOf(j, now()), replies: answersOf(j), backing: backing(j) });
  const cleanAnswer = (b) => {
    if (!Object.hasOwn(ANSWERS, b.type)) bad("Pick an answer.");
    const asks = b.type === "changes" ? [...new Set((Array.isArray(b.asks) ? b.asks : []).filter((a) => Object.hasOwn(ASKS, a)))] : [];
    if (b.type === "changes" && !asks.length) bad("Pick at least one thing that was asked for.");
    return { type: b.type, asks, at: iso() };
  };

  // ---- contractor ----
  async function home(c) {
    const js = await jobs(c), s = await settings(c);
    const known = [...new Set(js.filter((j) => j.payer === "insurance" && j.sentAt).map((j) => j.carrier))].map((x) => carrierMemory(js, x, now())).sort((a, b) => b.sent - a.sent);
    const shared = await get("clocknet/latest");
    return { company: await company(c), now: iso(), jobs: js.map(view), record: record(js, now()), settings: s, carriers: known, carrierList: carriers, network: shared?.carriers || [] };
  }
  async function start(c, by, b) {
    const first = str(b.first, 40), estimator = str(b.estimator, 60), payer = Object.hasOwn(PAYERS, b.payer) ? b.payer : bad("Who is paying: insurance or the homeowner?");
    if (!first) bad("Add the homeowner's first name.");
    if (!estimator) bad("Add your name. The homeowner sees it.");
    const loss = LOSS.includes(b.loss) ? b.loss : bad("Pick the type of job.");
    const carrier = payer === "insurance" ? (carriers.includes(b.carrier) ? b.carrier : bad("Pick the insurance company.")) : "";
    const job = { id: rand(12), first, estimator, label: str(b.label, 60), loss, payer, carrier, by, startedAt: iso(), sentAt: null, sentTo: null, rooms: [], checks: {}, answers: [], note: "", outcome: "open", homeTok: rand(22), adjTok: payer === "insurance" ? rand(22) : null };
    await saveJob(c, job);
    await put(`clocktok/${job.homeTok}`, { c, j: job.id, role: "home" });
    if (job.adjTok) await put(`clocktok/${job.adjTok}`, { c, j: job.id, role: "adj" });
    return view(job);
  }
  async function save(c, b) {
    const j = await one(c, b.id);
    if (j.stoppedAt) bad("This clock was stopped.");
    if ("note" in b) j.note = str(b.note, 240);
    if ("rooms" in b || "checks" in b) {
      const checks = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => /^[a-z]+\.[a-z0-9-]{1,60}$/.test(k) && (v === "in" || v === "no")).slice(0, 80));
      if (Array.isArray(b.rooms)) j.rooms = b.rooms.slice(0, 40).map((r) => ({ id: /^[\w]{1,16}$/.test(r.id || "") ? r.id : rand(8), name: str(r.name, 40) || "Room", surfaces: Object.keys(SURFACES).filter((s) => r.surfaces?.includes(s)), checks: checks(r.checks) }));
      if (b.checks) j.checks = checks(b.checks);
    }
    await saveJob(c, j); return view(j);
  }
  async function sent(c, b, device = "") {
    const j = await one(c, b.id);
    if (j.stoppedAt) bad("This clock was stopped.");
    if (j.sentAt) return view(j); // a double tap never moves the time
    j.sentTo = j.payer === "insurance" && b.to !== "homeowner" ? "adjuster" : "homeowner";
    j.sentAt = iso(); j.sentFrom = device;
    const p = promptsFor(j); j.scope = { checked: p.filter((x) => x.state).length, open: p.filter((x) => !x.state).length, added: p.filter((x) => x.state === "in").length };
    await saveJob(c, j); return view(j);
  }
  async function stop(c, b) {
    const j = await one(c, b.id);
    if (j.sentAt) bad("This estimate already went out.");
    if (!STOP_REASONS.includes(b.reason)) bad("Pick a reason.");
    j.stoppedAt ||= iso(); j.stopReason = b.reason; await saveJob(c, j); return view(j);
  }
  async function answer(c, b) {
    const j = await one(c, b.id);
    if (!j.sentAt || j.payer !== "insurance") bad("Send the estimate first.");
    j.answers = [...(j.answers || []), cleanAnswer(b)].slice(-30); await saveJob(c, j); return view(j);
  }
  async function outcome(c, b) {
    const j = await one(c, b.id);
    if (!["open", "signed", "lost"].includes(b.outcome)) bad("Pick signed or lost.");
    if (!j.sentAt) bad("Send the estimate first.");
    j.outcome = b.outcome; j.decidedAt = b.outcome === "open" ? null : iso(); await saveJob(c, j); return view(j);
  }
  async function publish(c, b) {
    const s = await settings(c);
    const name = str(b.name, 80) || (await company(c)), slug = str(b.slug || name, 80).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
    if (slug.length < 3) bad("Use at least 3 letters for the web address.");
    const owner = await get(`clockslug/${slug}`);
    if (owner && owner.c !== c) bad("That web address is taken. Try adding your city.");
    if (s.slug && s.slug !== slug) await store.delete(`clockslug/${s.slug}`);
    await put(`clockslug/${slug}`, { c });
    const next = { ...s, name, slug, published: !!b.published, since: s.since || iso() };
    await put(`clockset/${c}`, next); return next;
  }

  // ---- shared links ----
  async function byToken(tok, role) {
    const t = /^[\w]{20,24}$/.test(tok || "") ? await get(`clocktok/${tok}`) : null;
    if (!t || t.role !== role) bad("This link isn't active. Ask your contractor for a new one.", 404);
    const j = await one(t.c, t.j);
    if (now() - Date.parse(j.startedAt) > LINK_DAYS * 86400000) bad("This link has expired.", 410);
    return { c: t.c, j };
  }
  async function publicRecord(slug) {
    const o = /^[a-z0-9-]{3,48}$/.test(slug || "") ? await get(`clockslug/${slug}`) : null;
    const s = o ? await settings(o.c) : null;
    if (!s?.published) return null;
    return { name: s.name, slug: s.slug, record: record(await jobs(o.c), now()), standard: STANDARD, windowDays: WINDOW_DAYS, limitMin: LIMIT_MIN };
  }
  async function homeView(tok) {
    const { c, j } = await byToken(tok, "home"), s = await settings(c), real = answersOf(j).filter((a) => a.type !== "review").at(-1);
    return { now: iso(), company: await company(c), estimator: j.estimator, first: j.first, startedAt: j.startedAt, sentAt: j.sentAt, sentTo: j.sentTo, stoppedAt: j.stoppedAt || null, note: j.note, payer: j.payer, carrier: j.carrier === "Other" ? "" : j.carrier,
      received: !!j.adj?.receivedAt, adjuster: real ? { type: real.type, at: real.at, asks: real.asks.map((a) => ASKS[a]) } : null,
      confirmed: j.home || null, clock: clockOf(j, now()), record: s.published ? { slug: s.slug, ...pick(record(await jobs(c), now())) } : null };
  }
  const pick = (r) => ({ jobs: r.jobs, onTimePct: r.onTimePct, earned: r.earned });
  async function homeConfirm(tok, b, device = "") {
    const { c, j } = await byToken(tok, "home");
    if (!j.sentAt) bad("You can confirm once it has been sent.");
    const h = j.home || {};
    if (!h.confirmedAt) { if (typeof b.timesRight !== "boolean") bad("Tap yes or no."); h.timesRight = b.timesRight; h.confirmedAt = iso(); h.sameDevice = !!device && device === j.sentFrom; }
    if (typeof b.heard === "boolean" && h.heard === undefined) h.heard = b.heard;
    await put(`clock/${c}/${j.id}/home`, h); return homeView(tok);
  }
  async function adjView(tok) {
    const { c, j } = await byToken(tok, "adj");
    if (!j.sentAt) return { now: iso(), company: await company(c), estimator: j.estimator, waiting: true };
    return { now: iso(), company: await company(c), estimator: j.estimator, label: j.label || `${j.first}, ${j.loss.toLowerCase()} job`, startedAt: j.startedAt, sentAt: j.sentAt, minutes: clockOf(j).minutes, receivedAt: j.adj?.receivedAt || null, answers: (j.adj?.answers || []) };
  }
  async function adjAct(tok, b, device = "") {
    const { c, j } = await byToken(tok, "adj");
    if (!j.sentAt) bad("This estimate hasn't been sent yet.");
    const a = j.adj || { answers: [] };
    if (!a.receivedAt) { a.receivedAt = iso(); a.sameDevice = !!device && device === j.sentFrom; }
    if (b.type) a.answers = [...a.answers, cleanAnswer(b)].slice(-30);
    await put(`clock/${c}/${j.id}/adj`, a); return adjView(tok);
  }

  // ---- EDIFY ----
  async function admin() {
    const all = await everyone();
    const shared = network(all, now()).map(({ waiting, oldestWait, sent: _s, ...m }) => m);
    await put("clocknet/latest", { at: iso(), carriers: shared }); // what members see; refreshed when EDIFY opens the page
    const tally = {};
    for (const [, js] of all) for (const j of js) if (j.sentAt) for (const p of promptsFor(j)) { const t = (tally[p.id] ||= { text: p.text, group: p.group, in: 0, no: 0, open: 0 }); t[p.state || "open"]++; }
    const flagged = all.flatMap(([c, js]) => js.filter((j) => j.home?.sameDevice || j.adj?.sameDevice || backing(j) === "disputed").map((j) => ({ c, id: j.id, startedAt: j.startedAt, why: backing(j) === "disputed" ? "Homeowner said the times are wrong" : "Confirmed from the estimator's own connection (not counted)" })));
    return { companies: await Promise.all(all.map(async ([c, js]) => ({ id: c, name: await company(c), ...(await settings(c)), record: record(js, now()) }))), carriers: network(all, now(), true), missed: Object.entries(tally).map(([id, t]) => ({ id, ...t })).sort((a, b) => b.in - a.in).slice(0, 25), flagged };
  }
  return { home, start, save, sent, stop, answer, outcome, publish, homeView, homeConfirm, adjView, adjAct, publicRecord, admin };
}
