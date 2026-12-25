// EDIFY Open Wall: what each person can see and do. The server runs it over the portal store, the demo over a Map.
//   open/<clientId>/<jobId>/job     written only by the contractor
//   open/<clientId>/<jobId>/choice  written only by the homeowner's page
//   opentok/<token>                 { c, j } for the homeowner's link
//   openset/<clientId>              the shop's own prices
//   opennet/latest                  how often each item is picked, all companies, no prices
// Never store claim numbers, insurer names, estimate lines or addresses here. This is the part of the job the claim doesn't pay for.
import { ROOMS, OPENED, WISHES, CATALOG, ITEM, MENU_MAX, suggest, blocks, stateOf, results, pickRates, total, costOf, priceOf, feeOn } from "./core.js";

export class OpenError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const bad = (m, s) => { throw new OpenError(m, s); };
const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const money = (v, max = 500000) => { const n = Math.round(+v * 100) / 100; return v !== "" && v !== null && Number.isFinite(n) && n >= 0 && n <= max ? n : bad("Enter a dollar amount."); };
const LINK_DAYS = 180, CHASE_DAYS = 45;

export function makeOpen({ store, now = () => Date.now(), rand }) {
  const iso = () => new Date(now()).toISOString();
  const get = (k) => store.get(k, { type: "json" });
  const put = (k, v) => store.setJSON(k, v);
  const readAll = async (prefix) => {
    if (store.listJSON) return store.listJSON({ prefix });
    const { blobs } = await store.list({ prefix });
    return (await Promise.all(blobs.map(async ({ key }) => ({ key, data: await get(key) })))).filter((r) => r.data);
  };
  const group = (rows) => {
    const by = new Map(), out = new Map();
    for (const { key, data } of rows) { const [, c, j, part] = key.split("/"), k = `${c}/${j}`; by.set(k, { ...by.get(k), [part]: data }); }
    for (const [k, g] of by) if (g.job) { const c = k.split("/")[0]; if (!out.has(c)) out.set(c, []); out.get(c).push({ ...g.job, choice: g.choice || null }); }
    for (const js of out.values()) js.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return out;
  };
  const jobs = async (c) => group(await readAll(`open/${c}/`)).get(c) || [];
  const one = async (c, id) => {
    if (!/^\w{6,24}$/.test(id || "")) bad("Job not found", 404);
    const [job, choice] = await Promise.all(["job", "choice"].map((p) => get(`open/${c}/${id}/${p}`)));
    return job ? { ...job, choice } : bad("Job not found", 404);
  };
  const saveJob = async (c, { choice, ...job }) => { await put(`open/${c}/${job.id}/job`, job); };
  const settings = async (c) => (await get(`openset/${c}`)) || { prices: {}, ready: false };
  const company = async (c) => { const k = await get(`clients/${c}`); return k?.company || k?.name || "Your contractor"; };
  const shared = async () => (await get("opennet/latest"))?.rates || {};
  const view = (j) => ({ ...j, state: stateOf(j), blocks: blocks(j), total: total(j.lines), picked: j.choice ? total(j.lines.filter((l) => j.choice.picks.includes(l.id))) : null });

  // ---- contractor ----
  async function me(c) {
    const js = await jobs(c), s = await settings(c), rates = await shared();
    return { company: await company(c), now: iso(), jobs: js.map(view), results: results(js, now()), ready: s.ready,
      prices: CATALOG.map((i) => ({ id: i.id, name: i.name, unit: i.unit, swap: !!i.swap, ...priceOf(i.id, s.prices), pct: rates[i.id]?.pct ?? null })) };
  }
  async function prices(c, b) {
    const s = await settings(c), next = { ...s.prices };
    for (const p of (Array.isArray(b.prices) ? b.prices : []).slice(0, 100)) {
      if (!Object.hasOwn(ITEM, p.id)) continue;
      const price = money(p.price), cost = money(p.cost);
      if (p.on !== false && cost > price) bad(`${ITEM[p.id].name}: your cost is higher than your price.`);
      next[p.id] = { price, cost, on: p.on !== false };
    }
    await put(`openset/${c}`, { prices: next, ready: true, at: iso() }); return me(c);
  }
  async function create(c, b) {
    const s = await settings(c);
    if (!s.ready) bad("Set your own prices first. The ones shown are only examples.");
    const first = str(b.first, 40) || bad("Add the homeowner's first name.");
    const rooms = (Array.isArray(b.rooms) ? b.rooms : []).slice(0, 12).map((r) => ({ id: rand(6), type: Object.hasOwn(ROOMS, r.type) ? r.type : bad("Pick a room."), opened: Object.keys(OPENED).filter((o) => r.opened?.includes(o)) })).filter((r) => r.opened.length);
    if (!rooms.length) bad("Tap what's open in at least one room.");
    const wishes = Object.keys(WISHES).filter((w) => b.wishes?.includes(w));
    const job = { id: rand(12), first, label: str(b.label, 60), from: str(b.from, 60), rooms, wishes, note: str(b.note, 240), closes: /^\d{4}-\d\d-\d\d$/.test(b.closes || "") ? b.closes : "", approved: !!b.approved, createdAt: iso(), tok: rand(22) };
    job.lines = suggest(job, s.prices, await shared());
    if (!job.lines.length) bad("Nothing on your price list fits those rooms. Turn more items on.");
    await saveJob(c, job); await put(`opentok/${job.tok}`, { c, j: job.id });
    return view(job);
  }
  async function save(c, b) {
    const j = await one(c, b.id);
    if (j.sentAt) bad("This menu already went out. Start a new one to change it.");
    if ("approved" in b) j.approved = !!b.approved;
    if ("note" in b) j.note = str(b.note, 240);
    if (Array.isArray(b.lines)) j.lines = b.lines.slice(0, MENU_MAX).map((l) => {
      const was = j.lines.find((x) => x.id === l.id) || bad("Choice not found.", 404), qty = +l.qty;
      if (!(qty > 0 && qty <= 5000)) bad("Check the quantity.");
      return { ...was, qty, price: money(l.price), cleared: !!l.cleared || !ITEM[was.item].claim };
    });
    await saveJob(c, j); return view(j);
  }
  async function send(c, b) {
    const j = await one(c, b.id);
    if (j.sentAt) return view(j);
    const why = blocks(j); if (why.length) bad(why[0] + ".");
    j.sentAt = iso(); await saveJob(c, j); return view(j);
  }
  // The homeowner's picks aren't a contract. The contractor writes and signs their own agreement, then records it here.
  async function signed(c, b) {
    const j = await one(c, b.id);
    if (!j.sentAt || !j.choice || j.choice.none) bad("The homeowner hasn't picked anything yet.");
    if (j.signedAt) bad("This one is already signed.");
    const lines = j.lines.filter((l) => j.choice.picks.includes(l.id));
    j.signed = money(b.amount); if (!j.signed) bad("Enter the amount on the signed agreement.");
    j.costSigned = costOf(lines); j.signedAt = iso(); await saveJob(c, j); return view(j);
  }
  async function collected(c, b) {
    const j = await one(c, b.id);
    if (!j.signedAt || j.cancelledAt) bad("Record the signed agreement first.");
    const n = money(b.amount); if (n > j.signed) bad("That's more than the signed amount.");
    j.log = [...(j.log || []), { at: iso(), amount: n }]; j.collected = n; // the log keeps every change, and fees are counted from it
    await saveJob(c, j); return view(j);
  }
  async function cancel(c, b) {
    const j = await one(c, b.id);
    if (!j.signedAt) bad("Nothing is signed yet.");
    if (j.collected) bad("Give the money back first: set collected to 0.");
    j.cancelledAt = iso(); await saveJob(c, j); return view(j);
  }

  // ---- homeowner ----
  async function byToken(tok) {
    const t = /^\w{20,24}$/.test(tok || "") ? await get(`opentok/${tok}`) : null;
    const j = t && (await one(t.c, t.j));
    if (!j?.sentAt) bad("This link isn't active. Ask your contractor for a new one.", 404);
    if (now() - Date.parse(j.sentAt) > LINK_DAYS * 86400000) bad("This link has expired.", 410);
    return { c: t.c, j };
  }
  async function menu(tok) {
    const { c, j } = await byToken(tok);
    return { company: await company(c), first: j.first, from: j.from, note: j.note, closes: j.closes, wishes: j.wishes, rooms: j.rooms, choice: j.choice, state: stateOf(j), signed: j.signed || null,
      lines: j.lines.map(({ id, item, room, qty, price, wish }) => ({ id, item, room, qty, price, wish })) }; // never the contractor's cost
  }
  async function choose(tok, b) {
    const { c, j } = await byToken(tok);
    if (j.signedAt) bad("You've already signed for these. Call your contractor to change anything.");
    const picks = j.lines.map((l) => l.id).filter((id) => b.picks?.includes(id));
    if (!picks.length && !b.none) bad("Pick something, or tap No thanks.");
    await put(`open/${c}/${j.id}/choice`, { picks: b.none ? [] : picks, none: !!b.none, question: str(b.question, 300), at: iso() });
    return menu(tok);
  }

  // ---- EDIFY ----
  async function admin() {
    const all = [...group(await readAll("open/")).entries()], rates = pickRates(all), t = now();
    await put("opennet/latest", { at: iso(), rates: Object.fromEntries(Object.entries(rates).filter(([, r]) => r.enough).map(([id, r]) => [id, { pct: r.pct }])) });
    const companies = await Promise.all(all.map(async ([c, js]) => ({ id: c, name: await company(c), ...results(js, t) })));
    const chase = all.flatMap(([c, js]) => js.filter((j) => ["picked", "signed"].includes(stateOf(j)) && t - Date.parse(j.signedAt || j.choice.at) > CHASE_DAYS * 86400000).map((j) => ({ c, state: stateOf(j), amount: j.signed || view(j).picked, since: j.signedAt || j.choice.at })));
    const sum = (k) => companies.reduce((s, x) => s + x[k], 0);
    return { companies, chase, memory: { answers: all.reduce((n, [, js]) => n + js.filter((j) => j.choice).length, 0), companies: all.filter(([, js]) => js.some((j) => j.choice)).length, learned: Object.values(rates).filter((r) => r.enough).length }, items: Object.entries(rates).filter(([id]) => ITEM[id]).map(([id, r]) => ({ id, name: ITEM[id].name, ...r })).sort((a, b) => b.pct - a.pct), totals: { sent: sum("sent"), bought: sum("bought"), collected: sum("collected"), fee: feeOn(sum("collected")), feeThisMonth: feeOn(sum("thisMonth")) } };
  }
  return { me, prices, create, save, send, signed, collected, cancel, menu, choose, admin };
}
