// Second Chair: the job's budget, which is one number, and what a price really leaves the company once the overhead is paid. Plain arithmetic on numbers a person typed.
// Nothing in this file is ever sent to the AI, put on a PDF, or shown to another company.
import { shapeCo, byTrade, localDay, KEEP } from "./logic.js";

// Costs that hide. Each one is either in the cost of every job, in the overhead, or in neither, and the floor is wrong until we know which.
export const HIDES = [["owner", "Your own pay"], ["boss", "Supervisors and project managers"], ["trucks", "Trucks and gas"], ["gear", "Equipment, like drying gear"], ["taxes", "Payroll tax and workers' comp on the crew"]];

// Overhead share = a year of overhead / a year of sales. Everything else comes from that one number.
// null until there's enough to say it. On an estimator's own sign-in only the share arrives, never the totals behind it.
export function yourNumber(co) {
  const b = shapeCo(co).books || {}, sales = +b.sales || 0, S = b.sort || {}, want = (b.want === "" || b.want === undefined ? 10 : +b.want) / 100;
  const inJob = HIDES.filter(([k]) => S[k]?.in === "job").map(([, t]) => t);
  let share = b.share, out = {};
  if (share === undefined) {
    if (!(sales > 0) || b.over === "" || b.over === undefined) return null;
    const loose = HIDES.filter(([k]) => S[k]?.in === "none"), extra = loose.reduce((a, [k]) => a + (+S[k].amt || 0), 0), over = +b.over + extra, direct = b.direct === "" || b.direct === undefined ? null : +b.direct;
    share = over / sales;
    out = { sales, over, extra, direct, left: direct === null ? null : sales - direct - over, ask: HIDES.filter(([k]) => !S[k]?.in).map(([k]) => k), blank: loose.filter(([k]) => !(+S[k].amt > 0)).map(([k]) => k) };
  }
  const per = (s) => (s < 1 ? 1 / (1 - s) : null);
  return { ...out, share, want, inJob, floorPer: per(share), targetPer: per(share + want) };
}
// The lowest price that pays for the job and its part of the overhead, and the price that leaves what they want on top.
export const floorOf = (cost, n) => (n?.floorPer ? cost * n.floorPer : null);
export const targetOf = (cost, n) => (n?.targetPer ? cost * n.targetPer : null);
export const leftOf = (price, cost, n) => price - cost - price * n.share;
// Markup is on top of cost. Margin is out of the price. They are never the same number, so they are always named.
export const markupOf = (price, cost) => (cost > 0 ? (price / cost - 1) * 100 : null);
export const marginOf = (price, cost) => (price > 0 ? (1 - cost / price) * 100 : null);
// Up, never down: a "lowest safe price" rounded down isn't safe.
export const upTo = (n) => Math.ceil(n - 1e-6);

// ---------- one job ----------
export const lossType = (j) => j.numbers?.lossType || j.people?.lossType || "";
// Who pays decides what to do about a bad number. Insurance work is a guess until they say so.
export const payerOf = (j) => j.pays || (lossType(j) === "Other" ? "homeowner" : lossType(j) ? "insurance" : "");

// Extra work: a change the homeowner signs for, or a supplement the insurance company approves. It doesn't count until somebody has said yes.
export function extrasOf(j) { const o = { price: 0, cost: 0, waiting: 0, count: 0, open: 0 }; for (const x of j.extras || []) if (x.state === "yes") { o.price += +x.price || 0; o.cost += +x.cost || 0; o.count++; } else if (x.state !== "no") { o.waiting += +x.price || 0; o.open++; } return o; }
// What they'll pay in all: the price they signed, plus the extras they signed.
export const fullPrice = (j) => (+j.price > 0 ? Math.max(0, +j.price + extrasOf(j).price) : 0);
export const KINDS = { labor: "Crew", material: "Material", sub: "Sub", other: "Other" };
export const spentOn = (costs) => (costs || []).reduce((a, c) => { const n = +c.amount || 0; a[c.kind] += n; a.all += n; a.hours += +c.hours || 0; if (c.open) a.open += n; return a; }, { labor: 0, material: 0, sub: 0, other: 0, all: 0, hours: 0, open: 0 });

// ---------- the budget: one number ----------
// The whole estimate, times what's left after the margin they want. At 43%, a job can cost 57 cents of every dollar in the estimate.
// Every screen, page and check reads it from here, so there is never a second one. Approved extras are in the estimate total, so they're budgeted at the same percentage.
// Sales tax stays in the total, because the material receipts it's measured against have tax on them too.
export const goalOf = (j, co) => (Number.isFinite(j.target) ? j.target : shapeCo(co).target);
export function budgetOf(j, co) {
  const goal = goalOf(j, co), X = extrasOf(j), total = +j.price > 0 ? fullPrice(j) : Math.max(0, byTrade(j, co).price + X.price), budget = Math.round((total * (100 - goal)) / 100);
  return { total, goal, pct: Math.round((100 - goal) * 10) / 10, budget, keep: Math.round(total) - budget, extras: X.price, least: shapeCo(co).least };
}
// What to offer each crew or sub: the trade's labor in the estimate, less the share they keep on that trade. Material is what's left to buy it with.
// These come off the one budget, they never make a second one. left is what the budget still has after every offer, and it can be negative.
export function offersOf(j, co) {
  const c = shapeCo(co), { budget } = budgetOf(j, co), R = j.budget?.rows || {}, rows = [];
  for (const trade of Object.keys(KEEP)) {
    const r = R[trade]; if (!r) continue;
    // A credit takes its work off, labor and material alike, by how the trade splits.
    const h = r.home || {}, l = (+r.labor || 0) + (+h.labor || 0), m = (+r.material || 0) + (+h.material || 0), on = l + m ? Math.max(0, 1 - (+h.credit || 0) / (l + m)) : 0, labor = Math.round(l * on), material = Math.round(m * on);
    if (labor || material) rows.push({ trade, labor, material, keep: c.keep[trade], offer: Math.round((labor * (100 - c.keep[trade])) / 100), buy: Math.round((material * (100 - c.material)) / 100) });
  }
  const material = rows.reduce((a, r) => a + r.material, 0), buy = rows.reduce((a, r) => a + r.buy, 0), all = rows.reduce((a, r) => a + r.offer, buy);
  return { rows, material, keep: c.material, buy, all, left: budget - all };
}

// The live tracker: every bucket's budget, what's gone out of it, and what's left. A sub is paid out of the trade's labor.
// Every cost lands in exactly one row, so the rows always add up to what was spent, and the budgets plus spare add up to the one budget.
export function bucketsOf(j, co) {
  const T = offersOf(j, co), B = budgetOf(j, co), group = (kinds, key) => {
    const rows = new Map(T.rows.filter((r) => r[key]).map((r) => [r.trade, { trade: r.trade, budget: r[key], spent: 0 }]));
    for (const c of j.costs || []) if (kinds.includes(c.kind)) { const t = c.trade || ""; if (!rows.has(t)) rows.set(t, { trade: t, budget: 0, spent: 0 }); rows.get(t).spent += +c.amount || 0; }
    const at = Object.keys(KEEP), all = [...rows.values()].sort((a, b) => (a.trade ? at.indexOf(a.trade) : 99) - (b.trade ? at.indexOf(b.trade) : 99)).map((r) => ({ ...r, left: r.budget - r.spent }));
    return { rows: all, budget: all.reduce((a, r) => a + r.budget, 0), spent: all.reduce((a, r) => a + r.spent, 0) };
  };
  const labor = group(["labor", "sub"], "offer"), material = group(["material"], "buy"), other = (j.costs || []).reduce((a, c) => a + (c.kind === "other" ? +c.amount || 0 : 0), 0);
  return { labor, material, other, spare: T.rows.length ? B.budget - labor.budget - material.budget : 0, set: T.rows.length > 0, spent: labor.spent + material.spent + other };
}

// ---------- closing a job: what it really cost ----------
// Closed off its own list of costs, a bill that shows up late still counts.
export const doneOf = (j) => { let d = j.done; if (!d) return null; if (d.log) { const s = spentOn(j.costs); d = { ...d, labor: s.labor, material: s.material, sub: s.sub, other: s.other, hours: s.hours || "" }; } const parts = ["labor", "material", "sub", "other"].map((k) => +d[k] || 0), cost = parts.reduce((a, x) => a + x, 0); return cost > 0 ? { ...d, cost } : null; };
// An hour of crew: the wage plus what rides along with it. Never an estimator's pay.
export const hourOf = (co) => { const b = co?.books || {}; return +b.hour > 0 ? +b.hour : +b.wage > 0 ? +b.wage * (1 + (+b.burden || 0) / 100) : null; };
// How far a finished job landed from its budget, in percent.
export function missBy(j) { const d = doneOf(j), was = +d?.plan?.cost || 0; return was > 0 ? (d.cost / was - 1) * 100 : null; }
const lately = (jobs) => jobs.filter(doneOf).sort((a, b) => String(a.done.at).localeCompare(String(b.done.at)));
// Three jobs missing the same way isn't luck. It gets said once, and the budget never moves on its own. The middle one is the number, so one bad job can't set it.
export const THREE = 3;
export function runovers(jobs, co) {
  const xs = lately(jobs).map((j) => ({ j, v: missBy(j) })).filter((x) => x.v !== null), last = xs.slice(-THREE), passed = co?.runPass?.all; if (last.length < THREE || (passed && xs.length < passed + THREE)) return [];
  const mid = [...last].sort((a, b) => a.v - b.v)[1].v; if (!(last.every((x) => x.v >= 3) || last.every((x) => x.v <= -3)) || Math.abs(mid) < 5) return [];
  return [{ k: "all", pct: Math.round(mid), n: xs.length, jobs: last.map((x) => ({ id: x.j.id, name: x.j.name, v: Math.round(x.v) })) }];
}
export function finished(jobs, co) { const n = yourNumber(co); return lately(jobs).reverse().map((j) => { const d = doneOf(j), price = fullPrice(j); return { j, price, cost: d.cost, left: n && price ? leftOf(price, d.cost, n) : null }; }); }

// ---------- money out: what's owed, by whom, for how long ----------
export const WHO = { homeowner: "The homeowner", insurance: "The insurance company", mortgage: "The mortgage company" };
const dayNo = (v) => { const s = String(v || "").length <= 10 ? String(v || "") : localDay(v), t = Date.parse(s + "T12:00:00Z"); return Number.isNaN(t) ? null : Math.round(t / 864e5); };
export const daysFrom = (v, to = new Date()) => { const a = dayNo(v), b = dayNo(localDay(to)); return a === null ? null : Math.max(0, b - a); };
// Insurance money comes in pieces: the change order the homeowner pays, their deductible, the first check, and what they hold back until the work is done.
function pieces(j, due) {
  if (payerOf(j) !== "insurance") return {}; const got = (k) => (j.pay || []).filter((p) => p.what === k).reduce((a, p) => a + (+p.amount || 0), 0);
  const change = Math.min(due, Math.max(0, (+j.change || 0) + (j.extras || []).filter((x) => x.state === "yes" && x.from === "homeowner").reduce((a, x) => a + (+x.price || 0), 0) - got("change"))); due -= change;
  const deductible = Math.min(due, Math.max(0, (+j.deductible || 0) - got("deductible"))), held = Math.min(due - deductible, Math.max(0, (+j.held || 0) - got("held"))); return { change, deductible, held, first: due - deductible - held };
}
export function owed(j, now = new Date()) {
  const got = (j.pay || []).reduce((a, p) => a + (+p.amount || 0), 0), due = Math.max(0, fullPrice(j) - got);
  return { got, due, who: j.owes || payerOf(j) || "homeowner", billed: j.billedAt || "", days: j.billedAt ? daysFrom(j.billedAt, now) : null, late: !j.billedAt && !!(doneOf(j) || j.finishedAt) && due > 0, ...pieces(j, due) };
}
export function moneyOut(jobs, now = new Date()) {
  const rows = jobs.filter((j) => j.outcome === "signed" && +j.price > 0).map((j) => ({ j, ...owed(j, now) })).filter((x) => x.due > 0.5 && (x.billed || x.late)).sort((a, b) => (b.days ?? 1e4) - (a.days ?? 1e4) || b.due - a.due);
  const paid = jobs.filter((j) => j.billedAt && +j.price > 0 && j.pay?.length && owed(j, now).due <= 0.5).map((j) => { const last = [...j.pay].map((p) => p.at).sort().at(-1); return Math.max(0, dayNo(last) - dayNo(j.billedAt)); });
  return { rows, total: rows.reduce((a, x) => a + x.due, 0), oldest: Math.max(0, ...rows.map((x) => x.days || 0)), unbilled: rows.filter((x) => x.late), days: paid.length ? Math.round(paid.reduce((a, x) => a + x, 0) / paid.length) : null, paid: paid.length };
}
