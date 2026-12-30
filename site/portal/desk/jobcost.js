// Second Chair: job costing. Every cost on a signed job against its one budget, where that leaves the job, and the week's money check.
// Plain arithmetic on numbers a person typed or a bank file they opened. Nothing in this file is ever sent to the AI.
import { localDay } from "./logic.js";
import { budgetOf, marginOf, doneOf, extrasOf, spentOn, moneyOut, daysFrom, WHO } from "./money.js";

export const ALONG = [[0, "Not started"], [25, "A quarter done"], [50, "Half done"], [75, "Three quarters done"], [100, "Done"]];
export const JOBWIDE = "Whole job";
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0), round = Math.round;

// Where the job is headed, on purpose the careful way round. Done: it cost what it cost.
// Not done: never less than the budget. A saving only counts once the work is finished.
export function live(j, co, now = new Date()) {
  const B = budgetOf(j, co), costs = j.costs || [], spent = spentOn(costs), done = doneOf(j), along = done ? 100 : j.along?.[JOBWIDE] || 0, X = extrasOf(j), last = costs.map((c) => c.at).sort().at(-1) || "";
  const headed = done ? done.cost : along === 100 ? spent.all : Math.max(B.budget, spent.all), all = done ? done.cost : spent.all;
  const behind = B.budget > 0 && along >= 25 && along < 100 && all / B.budget > along / 100 + 0.15 ? { spent: round((all / B.budget) * 100), along } : null;
  return { ...B, X, spent, used: all, done, along, finished: along === 100, headed, behind, left: B.budget ? B.budget - round(all) : null, over: B.budget ? Math.max(0, headed - B.budget) : 0, margin: B.total > 0 ? marginOf(B.total, headed) : null,
    last, quiet: last ? daysFrom(last, now) : j.outcomeAt ? daysFrom(j.outcomeAt, now) : null, week: sum(costs.filter((c) => daysFrom(c.at, now) < 7), (c) => +c.amount || 0) };
}
// The budget a closed job is judged by, kept with it, so a percentage changed next year can't rewrite this one.
export const closing = (j, co) => { const { budget } = budgetOf(j, co); return budget ? { cost: budget, labor: 0, material: 0, sub: 0, from: "budget" } : null; };

// ---------- the week: every live job, and what needs a person ----------
export const isLive = (j) => j.outcome === "signed" && !doneOf(j);
const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(round(n)).toLocaleString("en-US");
const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;
// Why one job is where it is, in one line.
export const reason = (L) => (L.behind ? `You've spent ${L.behind.spent}% of the budget and it's ${L.behind.along === 25 ? "a quarter" : L.behind.along === 50 ? "half" : "three quarters"} done.` : "");
export function week(jobs, co, now = new Date()) {
  const rows = jobs.filter(isLive).map((j) => ({ j, L: live(j, co, now) })), M = moneyOut(jobs, now), last = (co?.weeks || []).filter((x) => x.at < localDay(now)).at(-1) || null, todo = [], add = (rank, j, tab, head, text, amt = 0) => todo.push({ rank, id: j.id, name: j.name || "No name yet", tab, head, text, amt });
  for (const { j, L } of rows) {
    if (L.over > 0.5) add(L.margin < L.least - 0.05 ? 1 : 3, j, "costs", `${money(L.over)} over budget`, L.margin < L.least - 0.05 ? `That's under your ${L.least}% floor.` : "", L.over);
    else if (L.behind) add(3, j, "costs", reason(L).replace(/\.$/, ""), "", 0);
    if (L.X.open) add(4, j, "later", `${money(L.X.waiting)} still to bill`, "Send it, or get the answer.", L.X.waiting);
    if (!j.finishedAt && L.quiet >= 10) add(6, j, "costs", L.last ? `No costs in ${days(L.quiet)}` : `Signed ${days(L.quiet)} ago, and no costs yet`, L.last ? "If it's still going, something isn't written down." : "If you've started, put them in now.", 0);
    if (j.finishedAt) add(7, j, "costs", "Finished, but not closed out", "Check the last bills are in, then close it.", 0);
  }
  for (const x of M.rows) {
    if (x.late) add(2, x.j, "paid", `${money(x.due)} finished and never billed`, "Send the bill.", x.due);
    else if (x.held > 0.5 && (x.j.finishedAt || doneOf(x.j))) add(2, x.j, "paid", `${money(x.held)} held back until they see it's done`, "Get the completion form signed and send it.", x.held);
    else if (x.days >= 30) add(5, x.j, "paid", `${money(x.due)}, ${days(x.days)} since you billed it`, `${WHO[x.who]} owes it.`, x.due);
  }
  todo.sort((a, b) => a.rank - b.rank || b.amt - a.amt);
  const known = rows.filter((x) => x.L.budget > 0); rows.sort((a, b) => (a.L.left ?? 1e12) - (b.L.left ?? 1e12));
  return { rows, todo, M, last, left: known.length ? sum(known, (x) => x.L.left) : null, budget: sum(known, (x) => x.L.budget), known: known.length, spent: sum(rows, (x) => x.L.week), bills: sum(jobs, (j) => spentOn(j.costs).open) };
}
// The week, kept with the bank balance they typed, so the cash check has something to go by.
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
