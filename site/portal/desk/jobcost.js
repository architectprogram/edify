// Second Chair: job costing. Every cost on a signed job against what it was planned at, where that leaves the job, and the week's money check.
// Plain arithmetic on numbers a person typed or a bank file they opened. Nothing in this file is ever sent to the AI.
import { budget, KEEP, localDay } from "./logic.js";
import { yourNumber, planOf, leftOf, marginOf, over, doneOf, extrasOf, fullPrice, spentOn, owed, moneyOut, daysFrom, WHO } from "./money.js";

export const ALONG = [[0, "Not started"], [25, "A quarter done"], [50, "Half done"], [75, "Three quarters done"], [100, "Done"]];
export const JOBWIDE = "Whole job";
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0), round = Math.round;

// The plan a job is measured against. It's kept as it stood when they signed, so changing the budget later can't hide a miss.
export function planNow(j, co, byTrade = false) {
  const p = planOf(byTrade ? { ...j, cost: "" } : j, co); if (p.open || !p.cost) return null;
  if (p.from === "typed") return { from: "typed", cost: p.cost, rows: {} };
  const rows = Object.fromEntries(budget(j, co).rows.map((r) => [r.trade, r.sub ? { labor: 0, material: 0, sub: round(r.cost) } : { labor: round(r.pay), material: round(r.buy), sub: 0 }]));
  return { from: "budget", cost: sum(Object.values(rows), (r) => r.labor + r.material + r.sub), rows };
}
export const planFor = (j, co) => j.plan || planNow(j, co);
// The budget was changed after they signed. Say so, and let a person decide.
export function drift(j, co) { if (!j.plan || doneOf(j)) return null; const p = planNow(j, co, true); return p && (j.plan.from === "typed" ? p : JSON.stringify(p.rows) !== JSON.stringify(j.plan.rows) ? p : null); }

// Where each trade is headed. The rules, on purpose the careful way round:
//   Done: it cost what it cost.
//   Not done: never less than the plan. A saving only counts once the trade is finished.
//   Crew hours: if half the work took 80% of the labor money, the other half is expected to as well.
//   Everything that isn't crew: whatever is bought so far, or the plan, whichever is more.
function headed(r) {
  const p = r.plan, s = r.spent; if (r.pct === 100) return s.all;
  const planned = p.labor + p.stuff + p.any, stuff = s.all - s.labor;
  if (s.sub > 0 && !s.labor && p.labor > 0) return Math.max(planned, s.all); // planned for the crew, then subbed out
  const pace = r.pct >= 25 && p.labor > 0 ? s.labor / (r.pct / 100) : s.labor;
  return Math.max(planned, Math.max(p.labor, pace) + Math.max(p.stuff, stuff) + Math.min(0, p.any));
}
export function live(j, co, now = new Date()) {
  const n = yourNumber(co), base = planFor(j, co), X = extrasOf(j), costs = j.costs || [], whole = !base || base.from === "typed", done = doneOf(j), at = {};
  const row = (t) => (at[t] ||= { trade: t, plan: { labor: 0, stuff: 0, any: 0 }, costs: [], pct: done ? 100 : j.along?.[t] || 0 });
  if (base) { if (whole) row(JOBWIDE).plan.any = base.cost; else for (const [t, p] of Object.entries(base.rows)) { const r = row(t); r.plan.labor = p.labor; r.plan.stuff = p.material + p.sub; } }
  for (const x of j.extras || []) if (x.state === "yes") row(whole ? JOBWIDE : x.trade || "General").plan.any += +x.cost || 0;
  for (const c of costs) row(whole && base ? JOBWIDE : c.trade || "General").costs.push(c);
  const order = [JOBWIDE, ...Object.keys(KEEP)], rows = Object.values(at).sort((a, b) => order.indexOf(a.trade) - order.indexOf(b.trade)).map((r) => { const o = { ...r, spent: spentOn(r.costs) }; o.planned = r.plan.labor + r.plan.stuff + r.plan.any; o.headed = headed(o); o.over = base ? o.headed - o.planned : 0; return o; });
  const spent = spentOn(costs), planned = base ? sum(rows, (r) => r.planned) : 0, finished = rows.length > 0 && rows.every((r) => r.pct === 100), price = fullPrice(j);
  // What their finished jobs have taught it to expect, until this job's own costs say more.
  const b = base?.rows || {}, usual = !base || finished ? 0 : whole ? base.cost * over(co, "all") : sum(Object.values(b), (r) => r.labor * over(co, "labor") + r.material * over(co, "material") + r.sub * over(co, "sub"));
  const run = sum(rows, (r) => r.headed), extra = !costs.length ? usual : Math.max(0, usual - Math.max(0, run - planned)), end = done ? done.cost : run + extra;
  const left = n && price && (base || done) ? leftOf(price, end, n) : null, hoped = n && price && base ? leftOf(price, planned, n) : null, bad = [...rows].filter((r) => r.over > Math.max(50, r.planned * 0.02)).sort((a, c) => c.over - a.over);
  const last = costs.map((c) => c.at).sort().at(-1) || "", behind = whole && base && planned > 0 && rows[0]?.pct >= 25 && rows[0].pct < 100 && spent.all / planned > rows[0].pct / 100 + 0.15 ? { spent: round((spent.all / planned) * 100), pct: rows[0].pct } : null;
  return { n, base, whole, rows, spent, planned, headed: end, togo: done ? 0 : Math.max(0, end - spent.all), extra, price, X, left, hoped, share: n ? price * n.share : 0, margin: price && (base || done) ? marginOf(price, end) : null, signedAt: price && planned ? marginOf(price, planned) : null, bad, behind, finished, done,
    last, quiet: last ? daysFrom(last, now) : j.outcomeAt ? daysFrom(j.outcomeAt, now) : null, week: sum(costs.filter((c) => daysFrom(c.at, now) < 7), (c) => +c.amount || 0) };
}
// The plan a closed job is judged by, with the extras they signed in it, so extra work never looks like running over.
export function closing(j, co) {
  const p = planFor(j, co); if (!p) return null; const x = extrasOf(j).cost, k = sum(Object.values(p.rows), (r) => r.labor + r.material + r.sub), part = (f) => sum(Object.values(p.rows), (r) => r[f]);
  const of = (f) => round(part(f) + (k > 0 ? (x * part(f)) / k : 0)); return { cost: round(p.cost + x), labor: of("labor"), material: of("material"), sub: of("sub"), from: p.from };
}

// ---------- the week: every live job, and what needs a person ----------
export const isLive = (j) => j.outcome === "signed" && !doneOf(j);
const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(round(n)).toLocaleString("en-US");
const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;
// Why one job is where it is, in one line.
export function reason(L) {
  const [r, more] = L.bad, k = r?.trade === JOBWIDE ? "The job is" : `${r?.trade} is`;
  if (r) return `${k} ${r.pct === 100 ? "done, and it went" : "running"} ${money(r.over)} over.${more ? ` So ${L.bad.length === 2 ? `is ${more.trade.toLowerCase()}, by ${money(more.over)}` : `are ${L.bad.length - 1} more`}.` : ""}`;
  if (L.behind) return `You've spent ${L.behind.spent}% of the plan and it's ${L.behind.pct === 25 ? "a quarter" : L.behind.pct === 50 ? "half" : "three quarters"} done.`;
  return "";
}
// Worth stopping for, and not just worth showing on the job.
export const big = (r) => r.over >= Math.max(250, r.planned * 0.05);
export function week(jobs, co, now = new Date()) {
  const rows = jobs.filter(isLive).map((j) => ({ j, L: live(j, co, now) })), M = moneyOut(jobs, now), last = (co?.weeks || []).filter((x) => x.at < localDay(now)).at(-1) || null, todo = [], add = (rank, j, tab, head, text, amt = 0) => todo.push({ rank, id: j.id, name: j.name || "No name yet", tab, head, text, amt });
  for (const { j, L } of rows) {
    if (L.left !== null && L.left < -0.5) add(1, j, "costs", `Headed to lose ${money(-L.left)}`, reason(L) || (L.hoped < 0 ? "It was signed under your floor." : "Your jobs usually run over the plan."), -L.left);
    else if (L.bad.some(big)) add(3, j, "costs", reason(L).split(". ")[0].replace(/\.$/, ""), L.left !== null ? `Still headed to keep ${money(L.left)}.` : "", L.bad[0].over);
    if (L.X.open) add(4, j, "costs", `${money(L.X.waiting)} of extra work isn't signed`, "Get the yes before you do the work.", L.X.waiting);
    if (!j.finishedAt && L.quiet >= 10) add(6, j, "costs", L.last ? `No costs in ${days(L.quiet)}` : `Signed ${days(L.quiet)} ago, and no costs yet`, L.last ? "If it's still going, something isn't written down." : "If you've started, put them in now.", 0);
    if (j.finishedAt) add(7, j, "costs", "Finished, but not closed out", "Check the last bills are in, then close it.", 0);
  }
  for (const x of M.rows) {
    if (x.late) add(2, x.j, "paid", `${money(x.due)} finished and never billed`, "Send the bill.", x.due);
    else if (x.held > 0.5 && (x.j.finishedAt || doneOf(x.j))) add(2, x.j, "paid", `${money(x.held)} held back until they see it's done`, "Get the completion form signed and send it.", x.held);
    else if (x.days >= 30) add(5, x.j, "paid", `${money(x.due)}, ${days(x.days)} since you billed it`, `${WHO[x.who]} owes it.`, x.due);
  }
  todo.sort((a, b) => a.rank - b.rank || b.amt - a.amt);
  const known = rows.filter((x) => x.L.left !== null), was = (x) => last?.left?.[x.j.id];
  for (const x of rows) x.moved = x.L.left !== null && Number.isFinite(was(x)) ? round(x.L.left - was(x)) : null;
  rows.sort((a, b) => (a.L.left ?? 1e12) - (b.L.left ?? 1e12));
  return { rows, todo, M, last, since: last ? daysFrom(last.at, now) : null, left: known.length ? sum(known, (x) => x.L.left) : null, hoped: known.length ? sum(known, (x) => x.L.hoped ?? 0) : null, known: known.length, spent: sum(rows, (x) => x.L.week), bills: sum(jobs, (j) => spentOn(j.costs).open) };
}
// What gets remembered when they say the week is done, so the next one can say what moved.
export const stampWeek = (W, bank, bills) => ({ at: localDay(), left: Object.fromEntries(W.rows.filter((x) => x.L.left !== null).map((x) => [x.j.id, round(x.L.left)])), owed: round(W.M.total), bank, bills });

// ---------- a bank or card file, read on their own computer ----------
export function csv(text) {
  const out = []; let row = [], cell = "", q = false; const s = String(text).replace(/^\ufeff/, "");
  const cut = (s.split(/\r?\n/).find((l) => /[,;\t]/.test(l)) || "").replace(/"[^"]*"/g, ""), sep = [",", ";", "\t"].sort((a, b) => cut.split(b).length - cut.split(a).length)[0];
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ""; } else if (c === "\n") { row.push(cell); out.push(row); row = []; cell = ""; } else if (c !== "\r") cell += c; }
  if (cell || row.length) { row.push(cell); out.push(row); } return out.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}
const dayOf = (v) => { let m = String(v).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); if (m) m = [0, m[1], m[2], m[3]]; else if ((m = String(v).match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) m = [0, m[3].length === 2 ? "20" + m[3] : m[3], m[1], m[2]]; if (!m) return ""; const s = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, d = new Date(s + "T12:00:00Z"); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : ""; };
const amt = (v) => { const t = String(v ?? "").replace(/[$,\s]/g, ""), neg = /^\(.*\)$|^-|-$/.test(t), n = Number(t.replace(/[()\-+]/g, "")); return t === "" || !Number.isFinite(n) ? null : neg ? -n : n; };
// The store's name the way a person would say it. Card and account numbers never get kept.
export const payee = (v) => { let t = String(v).replace(/\s+/g, " ").trim().replace(/^(pos|debit|checkcard|check card|purchase|card purchase|recurring|visa|ach|sq \*|tst\* ?|pp\*|paypal \*)[\s:*-]*(purchase|debit|withdrawal|authorized on \d\d\/\d\d)?\s*/i, ""); t = t.replace(/\b(card|acct|account)\s*(ending in|no\.?|#)?\s*[x*]*\d+\b/gi, "").replace(/[x*]{2,}\d+/gi, "").replace(/#\s*\d+/g, "").replace(/\d{4,}/g, "").replace(/\b\d\d\/\d\d(\/\d+)?\b/g, "").replace(/\s{2,}/g, " ").replace(/[\s*#-]+$/, "").trim(); return (/[a-z]/.test(t) ? t : t.toLowerCase().replace(/(^|[\s&/-])([a-z])/g, (m) => m.toUpperCase())).slice(0, 60) || "No name on it"; };
export const payKey = (who) => String(who).toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).join(" ");
const mark = (s) => { let a = 5381, b = 52711; for (const c of s) { a = (Math.imul(a, 33) ^ c.charCodeAt(0)) >>> 0; b = (Math.imul(b, 31) + c.charCodeAt(0)) >>> 0; } return (a.toString(36) + b.toString(36)).slice(0, 11); };
// Finds the date, the name and the money going out, whatever the bank calls them. flip = they said it read the file backwards.
export function charges(text, flip = false) {
  const t = csv(text), at = t.findIndex((r) => r.some((c) => /date/i.test(c)) && r.some((c) => /amount|debit|withdraw|charge/i.test(c))); if (at < 0) throw new Error("I couldn't find a date and an amount in that file. Save it from your bank as a CSV and try again.");
  const h = t[at].map((c) => c.toLowerCase()), col = (...res) => { for (const re of res) { const i = h.findIndex((c) => re.test(c)); if (i >= 0) return i; } return -1; };
  const D = col(/^(transaction |trans\.? )?date$/, /trans.*date/, /post.*date/, /date/), N = col(/description|merchant|payee/, /name/, /memo|details/), O = col(/debit|withdraw|money out|^charges?$/), A = col(/^amount/, /amount/), raw = [];
  for (const r of t.slice(at + 1)) { const day = dayOf(r[D]), n = O >= 0 && O !== A ? amt(r[O]) : amt(r[A]); if (!day || n === null || !n) continue; raw.push({ at: day, who: payee(r[N] ?? ""), n: O >= 0 && O !== A ? Math.abs(n) : n }); }
  // One amount column: on most files the charges outnumber the payments, whichever sign that bank gives them.
  const neg = raw.filter((x) => x.n < 0).length, out = O >= 0 && O !== A ? 1 : (neg * 2 >= raw.length && neg > 0 ? -1 : 1) * (flip ? -1 : 1), nth = {};
  const rows = raw.filter((x) => x.n * out > 0).map((x) => { const amount = round(Math.abs(x.n) * 100) / 100, k = `${x.at}|${x.who}|${amount}`; nth[k] = (nth[k] || 0) + 1; return { id: mark(`${k}|${nth[k]}`), at: x.at, who: x.who, amount }; });
  return { rows, total: sum(rows, (x) => x.amount), one: O < 0 || O === A };
}
// Every cost on every job, for whoever does the books. A cell that starts like a formula is made plain, so a spreadsheet never runs it.
export function costSheet(jobs) {
  const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }, kind = { labor: "Labor", material: "Material", sub: "Subcontractor", other: "Other" };
  const rows = jobs.flatMap((j) => (j.costs || []).map((c) => [c.at, j.name || "No name", c.trade || "", kind[c.kind], c.who || "", (+c.amount || 0).toFixed(2), c.hours || "", c.open ? "Not paid yet" : "Paid", c.note || ""])).sort((a, b) => a[0].localeCompare(b[0]));
  return { n: rows.length, text: [["Date", "Job", "Trade", "Type", "Paid to", "Amount", "Crew hours", "Paid", "Note"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n" };
}
