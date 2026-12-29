// Second Chair: the bottom line. What a price really leaves once the overhead is paid. Plain arithmetic on numbers a person typed.
// Nothing in this file is ever sent to the AI, put on a PDF, or shown to another company.
import { shapeCo, budget, localDay } from "./logic.js";

// Costs that hide. Each one is either in the cost of every job, in the overhead, or in neither, and the floor is wrong until we know which.
export const HIDES = [["owner", "Your own pay"], ["boss", "Supervisors and project managers"], ["trucks", "Trucks and gas"], ["gear", "Equipment, like drying gear"], ["taxes", "Payroll tax and workers' comp on the crew"]];
const usdOf = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");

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
export const over = (co, k) => { const n = +(co?.run || {})[k]; return Number.isFinite(n) ? n / 100 : 0; };

// What a job is planned to cost, before anything they've learned about running over. A budget with trades still empty isn't a cost yet.
export function planOf(j, co) {
  if (+j.cost > 0) return { cost: +j.cost, from: "typed", labor: 0, material: 0, sub: 0, open: 0 };
  const b = budget(j, co), R = j.budget?.rows || {}, zero = (r) => ["labor", "material", "bid"].some((k) => R[r.trade]?.[k] === 0), open = b.rows.filter((r) => !r.set && !zero(r)), own = b.rows.filter((r) => !r.sub), sum = (rs, f) => rs.reduce((a, r) => a + f(r), 0);
  return { cost: b.set && !open.length ? b.cost : 0, from: b.set ? "budget" : "", labor: sum(own, (r) => r.pay), material: sum(own, (r) => r.buy), sub: sum(b.rows.filter((r) => r.sub), (r) => r.cost), open: b.set ? open.length : 0, price: b.price };
}
// Extra work: a change the homeowner signs for, or a supplement the insurance company approves. It doesn't count until somebody has said yes.
export function extrasOf(j) { const o = { price: 0, cost: 0, waiting: 0, count: 0, open: 0 }; for (const x of j.extras || []) if (x.state === "yes") { o.price += +x.price || 0; o.cost += +x.cost || 0; o.count++; } else if (x.state !== "no") { o.waiting += +x.price || 0; o.open++; } return o; }
// What they'll pay in all: the price they signed, plus the extras they signed.
export const fullPrice = (j) => (+j.price > 0 ? Math.max(0, +j.price + extrasOf(j).price) : 0);
// Sales tax comes in with the price and goes right back out, so it never counts as money made. Only known when the final scope said how much.
export const workPrice = (j) => Math.max(0, fullPrice(j) - (+j.tax || 0));
export const KINDS = { labor: "Crew", material: "Material", sub: "Sub", other: "Other" };
export const spentOn = (costs) => (costs || []).reduce((a, c) => { const n = +c.amount || 0; a[c.kind] += n; a.all += n; a.hours += +c.hours || 0; if (c.open) a.open += n; return a; }, { labor: 0, material: 0, sub: 0, other: 0, all: 0, hours: 0, open: 0 });
export function bottom(j, co) {
  const n = yourNumber(co), p = planOf(j, co), b = budget(j, co), price = workPrice(j) || (b.set && !p.open ? b.price : 0), c = shapeCo(co);
  const extra = !p.cost ? 0 : p.from === "typed" ? p.cost * over(c, "all") : p.labor * over(c, "labor") + p.material * over(c, "material") + p.sub * over(c, "sub"), done = doneOf(j), cost = done ? done.cost : p.cost + extra;
  const o = { n, price, cost, margin: price && cost ? marginOf(price, cost) : null, least: c.least, goal: c.target, plan: p, extra: done ? 0 : extra, done, payer: payerOf(j), off: p.from === "budget" && !p.open && +j.price > 0 && Math.abs(b.price - (j.price - (+j.tax || 0))) > j.price * 0.1 ? b.price : 0 };
  if (!n || !cost) return { ...o, left: null, state: !n ? "number" : "cost", floor: cost ? floorOf(cost, n) : null, target: cost ? targetOf(cost, n) : null };
  const left = price ? leftOf(price, cost, n) : null;
  return { ...o, left, floor: floorOf(cost, n), target: targetOf(cost, n), overhead: price * n.share, markup: price ? markupOf(price, cost) : null, state: left === null ? "price" : left < -0.5 ? "loss" : left < price * n.want - 0.5 ? "thin" : "good" };
}

// ---------- closing a job: what it really cost ----------
// Closed off its own list of costs, a bill that shows up late still counts.
export const doneOf = (j) => { let d = j.done; if (!d) return null; if (d.log) { const s = spentOn(j.costs); d = { ...d, labor: s.labor, material: s.material, sub: s.sub, other: s.other, hours: s.hours || "" }; } const parts = ["labor", "material", "sub", "other"].map((k) => +d[k] || 0), cost = parts.reduce((a, x) => a + x, 0); return cost > 0 ? { ...d, cost } : null; };
// An hour of crew: the wage plus what rides along with it. Never an estimator's pay.
export const hourOf = (co) => { const b = co?.books || {}; return +b.hour > 0 ? +b.hour : +b.wage > 0 ? +b.wage * (1 + (+b.burden || 0) / 100) : null; };
const PARTS = [["labor", "Labor"], ["material", "Material"], ["sub", "Subs"]];
export function missBy(j, k) { const d = doneOf(j), p = d?.plan; if (!p) return null; const was = k === "all" ? +p.cost : +p[k], is = k === "all" ? d.cost : +d[k] || 0; return was > 0 ? (is / was - 1) * 100 : null; }
const lately = (jobs) => jobs.filter(doneOf).sort((a, b) => String(a.done.at).localeCompare(String(b.done.at)));
// Three jobs running the same way isn't luck. The middle one of the three is what it asks to plan on, so one bad job can't set it.
export const THREE = 3;
export function runovers(jobs, co) {
  const all = lately(jobs), out = [];
  for (const [k, name] of [...PARTS, ["all", "The whole job"]]) {
    const xs = all.map((j) => ({ j, v: missBy(j, k) })).filter((x) => x.v !== null && (k !== "all" || x.j.done.plan.from === "typed")), last = xs.slice(-THREE); if (last.length < THREE) continue;
    const now = over(co, k) * 100, gaps = last.map((x) => x.v - now), mid = [...last].sort((a, b) => a.v - b.v)[1].v; if (!(gaps.every((g) => g >= 3) || gaps.every((g) => g <= -3)) || Math.abs(mid - now) < 5) continue;
    const passed = co?.runPass?.[k]; if (passed && xs.length < passed + THREE) continue;
    out.push({ k, name, pct: Math.max(-50, Math.min(100, Math.round(mid))), n: xs.length, jobs: last.map((x) => ({ id: x.j.id, name: x.j.name, v: Math.round(x.v) })) });
  }
  return out;
}
// What finished jobs like this one really cost, out of every dollar charged.
export function likeIt(jobs, j = null) {
  const done = lately(jobs).filter((x) => x.id !== j?.id && +x.price > 0), t = j && lossType(j), same = t ? done.filter((x) => lossType(x) === t) : [], use = (same.length >= 2 ? same : done).slice(-5); if (use.length < 2) return null;
  const price = use.reduce((a, x) => a + workPrice(x), 0), cost = use.reduce((a, x) => a + doneOf(x).cost, 0); return { n: use.length, type: same.length >= 2 ? t : "", share: cost / price };
}
export function finished(jobs, co) { const n = yourNumber(co); return lately(jobs).reverse().map((j) => { const d = doneOf(j), price = workPrice(j); return { j, price, cost: d.cost, left: n && price ? leftOf(price, d.cost, n) : null }; }); }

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

// ---------- the words ----------
// The one line under a price. It never says to raise an insurance price: the scope sets that, so the fix is missed work or a cheaper way to do it.
export function verdict(B, j) {
  const usd = usdOf, up = (n) => (n ? usd(upTo(n)) : "");
  // Under the lowest margin they take. The way out always aims at the margin they want, not at the floor.
  const signedOn = j.outcome === "signed", under = !B.done && B.state !== "loss" && B.margin !== null && B.margin < B.least - 0.05, need = B.cost / (1 - B.goal / 100), cut = B.cost - B.price * (1 - B.goal / 100);
  if (under) return { tone: "loss", head: `${Math.round(B.margin * 10) / 10}% margin, under your ${B.least}% floor`, text: `Take ${usd(cut)} out of the cost to get to ${B.goal}%${B.payer === "insurance" ? ", or look for work that got missed" : signedOn ? "" : `, or price it at ${up(need)}`}.` };
  if (B.state === "number") return B.price ? { tone: "ask", head: "Is that a safe price?", text: "Give me three numbers from last year and I'll tell you on every job." } : null;
  if (B.state === "cost") return B.price || B.plan.open ? { tone: "ask", head: "What will this one cost you?", text: B.plan.open ? `${B.plan.open} ${B.plan.open === 1 ? "trade has" : "trades have"} no number in the budget yet.` : "I'll tell you what's left after your overhead." } : null;
  if (B.state === "price") return { tone: "ask", head: `Don't go under ${up(B.floor) || "your costs"}`, text: "That's what it takes to pay for the job and its share of your overhead." };
  if (B.done) return B.left < -0.5 ? { tone: "loss", head: `This one lost ${usd(-B.left)}`, text: "That's after the job costs and its share of your overhead." } : { tone: "good", head: `You kept ${usd(B.left)}`, text: "That's after the job costs and its share of your overhead." };
  const ins = B.payer === "insurance", signed = j.outcome === "signed";
  if (B.state === "loss") return { tone: "loss", head: signed ? `This one is set to lose ${usd(-B.left)}` : "Don't sign that yet", text: `${signed ? "" : `You'd lose ${usd(-B.left)} at this price. `}${B.floor ? `It takes ${up(B.floor)} to break even. ` : ""}${ins ? "Look for work that got missed, or a cheaper way to do it." : signed ? "Get the cost down before you start." : ""}`.trim() };
  return { tone: B.state, head: `You keep ${usd(B.left)}`, text: `After overhead. ${B.state === "thin" ? `Short of the ${Math.round(B.n.want * 1000) / 10}% you want.` : `Your floor on this one is ${up(B.floor)}.`}` };
}
