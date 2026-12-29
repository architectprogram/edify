// Changes to one Second Chair job. No storage in here, so the portal and the preview page behave the same.
import { strip, LIMITS, SECTIONS, ACTIONS } from "./brain.mjs";
import { KEEP, called, cash } from "../../../../site/portal/desk/logic.js";

export const now = () => new Date().toISOString();
const str = (v, max = 300) => String(v ?? "").trim().slice(0, max);
export const when = (v) => { const s = str(v, 30); return s && !Number.isNaN(Date.parse(s)) ? s : ""; };

export const blankJob = (id, company = "", by = "") => ({ id, createdAt: now(), createdBy: by, name: "", estimator: "", company, walkedAt: "", transcript: "", notes: "", price: "", consent: false, marks: {}, notesFor: {}, edits: {}, added: [], touches: [], replies: [] });

// The parts of a job that are typed as a whole. If someone else saved one since this person opened it, theirs isn't quietly replaced.
const WHOLE = { transcript: "job walk", mine: "scope you wrote", notes: "notes", handoff: "PM handoff", price: "price", cost: "job cost" };
const plain = (v) => String(v ?? "").trim().replace(/\s+/g, " ");
export function slotsOf(j, p) {
  const out = [], own = (o) => plain([o?.last, o?.first, o?.address, o?.phone, o?.email].join("|"));
  for (const [k, name] of Object.entries(WHOLE)) if (k in p && plain(p[k]).replace(/^\$|,(?=\d{3})/g, "") !== plain(k === "handoff" ? j.handoff?.body : j[k])) out.push([k, name]);
  if ("final" in p) out.push(["final", "final scope"]);
  if (p.owner && own({ ...j.owner, ...p.owner }) !== own(j.owner)) out.push(["owner", "homeowner's details"]);
  if (p.numbers) out.push(["numbers", "scorecard numbers"]); if (p.item) out.push(["item:" + p.item.id, "that item"]); if (p.line) out.push(["line:" + p.line.id, "that line"]);
  if (p.spend?.id) out.push(["spend:" + p.spend.id, "that cost"]); if (p.extra?.id) out.push(["extra:" + p.extra.id, "that extra work"]);
  for (const t of Object.keys(p.budget?.rows || {})) if (Object.hasOwn(KEEP, t)) out.push(["budget:" + t, `${t.toLowerCase()} budget`]);
  return out;
}
// Returns who got there first, or null. Saving again after being told goes through, because by then they've seen the newer job.
export function clash(j, p, by, from) { if (!Number.isInteger(from)) return null; for (const [k, name] of slotsOf(j, p)) { const s = j.slots?.[k]; if (s && s.by !== by && s.rev > from) return { by: s.by, name }; } return null; }
export function stamp(j, p, by) { const mine = slotsOf(j, p); if (mine.length) { j.slots ||= {}; for (const [k] of mine) j.slots[k] = { by, rev: (j.rev || 0) + 1 }; } }

// Field-by-field, so an AI answer landing at the same moment is never overwritten.
export function applyPatch(j, p) {
  let removed = 0;
  const text = (v, max) => { const s = strip(String(v ?? "").slice(0, max)); removed += s.removed; return s.text; };
  for (const [k, max] of [["name", 120], ["estimator", 80]]) if (k in p) j[k] = str(p[k], max);
  // Who the job is for. Typed by a person, and never sent to the AI (see cover() in logic.js).
  if (p.owner && typeof p.owner === "object") { j.owner = { last: str(p.owner.last, 60), first: str(p.owner.first, 60), address: str(p.owner.address, 160), ...Object.fromEntries([["phone", 40], ["email", 120]].map(([k, n]) => [k, k in p.owner ? str(p.owner[k], n) : j.owner?.[k] || ""]).filter(([, v]) => v)) }; j.name = called(j.owner) || j.name; }
  if ("walkedAt" in p) j.walkedAt = when(p.walkedAt);
  if ("consent" in p) j.consent = !!p.consent;
  if ("price" in p) { const n = Number(String(p.price).replace(/[$,\s]/g, "")); j.price = p.price === "" || !(n > 0) ? "" : n; if (!("tax" in p)) delete j.tax; }
  if ("transcript" in p) { const t = text(p.transcript, LIMITS.transcript); if (t !== j.transcript) { j.transcript = t; delete j.people; delete j.scope; delete j.read; delete j.send; delete j.items; delete j.handoff; j.marks = {}; j.notesFor = {}; j.edits = {}; j.added = []; delete j.agreedAt; delete j.compare; delete j.blind; delete j.asking; delete j.macroMarks; delete j.qc; } }
  // The scope they wrote themselves. brief() never carries it, so the AI writes its own without seeing this one.
  if ("mine" in p) { const t = text(p.mine, LIMITS.mine); if (t !== (j.mine || "")) { j.mine = t; delete j.compare; delete j.blind; } }
  if ("notes" in p) j.notes = text(p.notes, LIMITS.notes);
  if (p.mark) for (const [id, v] of Object.entries(p.mark).slice(0, 200)) { if (!/^[sma]\d{1,3}$/.test(id)) continue; if (["in", "caught", "no"].includes(v)) j.marks[id] = v; else delete j.marks[id]; }
  if (p.noteFor) for (const [id, v] of Object.entries(p.noteFor).slice(0, 50)) if (/^[smaq]\d{1,3}$/.test(id)) j.notesFor[id] = text(v, 600);
  // The person's own version of a line. The AI's stays beside it, because the difference is what it learns from.
  if (p.line && /^[sma]\d{1,3}$/.test(p.line.id)) {
    const l = { work: text(p.line.work, 300), size: text(p.line.size, 80), ...(SECTIONS.includes(p.line.section) ? { section: p.line.section } : {}) };
    const a = (j.added || []).find((x) => x.id === p.line.id);
    if (l.work) { if (a) Object.assign(a, l); else (j.edits ||= {})[p.line.id] = l; }
  }
  if (p.addLine) { const work = text(p.addLine.work, 300); if (work && (j.added || []).length < 60) { const n = Math.max(0, ...(j.added || []).map((x) => +x.id.slice(1))) + 1; (j.added ||= []).push({ id: "a" + n, room: str(p.addLine.room, 60), section: SECTIONS.includes(p.addLine.section) ? p.addLine.section : "Misc", work, size: text(p.addLine.size, 80) }); } }
  // Line items: their version of an item, items they added or took out, and which ones are already entered.
  const num = (v) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return String(v ?? "").trim() !== "" && n >= 0 && n < 1e7 ? n : ""; };
  const item = (x) => ({ item: text(x.item, 200), ...(ACTIONS.includes(x.action) ? { action: x.action } : {}), qty: num(x.qty), unit: str(x.unit, 6).toUpperCase().replace(/[^A-Z]/g, ""), ...(/^\d[\d.]*( x \d[\d.]*){1,2}$/.test(x.how) ? { how: str(x.how, 40) } : {}) });
  if (p.item && /^[ix]\d{1,3}$/.test(p.item.id)) { const v = item(p.item), a = (j.itemsAdded || []).find((x) => x.id === p.item.id); if (v.item) { if (a) Object.assign(a, v); else (j.itemEdits ||= {})[p.item.id] = v; } }
  // One room size, worked out into a size for each item it covers. Only the sizes change.
  if (p.sizes && typeof p.sizes === "object") for (const [id, z] of Object.entries(p.sizes).slice(0, 200)) { if (!/^[ix]\d{1,3}$/.test(id) || !z || typeof z !== "object") continue; const a = (j.itemsAdded || []).find((x) => x.id === id), src = a || { ...(j.items?.items || []).find((x) => x.id === id), ...(j.itemEdits || {})[id] }; if (!src.item) continue; const v = item({ item: src.item, action: src.action, qty: z.qty, how: z.how, unit: z.unit }); if (v.qty === "") continue; if (a) Object.assign(a, v); else (j.itemEdits ||= {})[id] = v; }
  if (p.addItem) { const v = item(p.addItem), list = (j.itemsAdded ||= []); if (v.item && list.length < 60) list.push({ id: "x" + (Math.max(0, ...list.map((x) => +x.id.slice(1))) + 1), room: str(p.addItem.room, 60), section: "Misc", action: "Install", ...v }); }
  // The check before it goes out: one answer to a question, and the items that answer put on the list. Taking the answer back takes those off too.
  if (p.qc && /^[a-z]{2,20}$/.test(p.qc.id)) {
    const { id, v } = p.qc, list = (j.itemsAdded || []).filter((x) => x.qc !== id); if (j.itemsAdded) j.itemsAdded = list;
    if (["add", "in", "no", "macro", "fixed"].includes(v)) (j.qc ||= {})[id] = v; else { if (j.qc) delete j.qc[id]; if (j.numbers) delete j.numbers.usedQC; }
    if (v === "add") for (const a of (Array.isArray(p.qc.items) ? p.qc.items : []).slice(0, 20)) { const w = item(a); j.itemsAdded = list; if (w.item && list.length < 60) list.push({ id: "x" + (Math.max(0, ...list.map((x) => +x.id.slice(1))) + 1), room: str(a.room, 60), section: "Misc", action: "Install", ...w, qc: id }); }
  }
  // Walking in the door starts the two-hour clock.
  if ("here" in p) { if (!p.here) delete j.hereAt; else j.hereAt ||= now(); }
  if (p.macroMark) for (const [id, v] of Object.entries(p.macroMark).slice(0, 60)) { if (!/^m[a-z0-9]{3,12}$/.test(id)) continue; if (["in", "no", "add"].includes(v)) (j.macroMarks ||= {})[id] = v; else if (j.macroMarks) delete j.macroMarks[id]; }
  if (p.itemMark) for (const [id, v] of Object.entries(p.itemMark).slice(0, 200)) { if (!/^[ix]\d{1,3}$/.test(id)) continue; if (id[0] === "x" && v === "no") j.itemsAdded = (j.itemsAdded || []).filter((x) => x.id !== id); else if (["in", "no"].includes(v)) (j.itemMarks ||= {})[id] = v; else if (j.itemMarks) delete j.itemMarks[id]; }
  if ("handoff" in p && j.handoff) j.handoff.body = text(p.handoff, 8000);
  // The numbers behind the scorecard. Same names as the client's job log.
  if (p.numbers) { const n = p.numbers, o = (j.numbers ||= {}); for (const k of ["siteMin", "writeMin", "rooms", "trades", "qcAdded"]) if (k in n) o[k] = num(n[k]); if ("location" in n) o.location = str(n.location, 80); if (["Water", "Fire", "Storm", "Mold", "Other"].includes(n.lossType)) o.lossType = n.lossType; for (const k of ["usedQC", "pmBudget"]) if (k in n) o[k] = !!n[k]; }
  // Notes and calls after the walk. Searchable, and read by the steps that come after.
  if (p.log) { const t = text(p.log.text, 4000); if (t) j.log = [...(j.log || []), { id: "n" + (Math.max(0, ...(j.log || []).map((x) => +x.id.slice(1))) + 1), at: now(), text: t }].slice(-200); }
  if (p.dropLog) j.log = (j.log || []).filter((x) => x.id !== p.dropLog);
  // Totals by trade, typed by a person. brief() never carries these, so the AI never sees them.
  if (p.budget) {
    const B = (j.budget ||= { rows: {} });
    for (const [t, r] of Object.entries(p.budget.rows || {})) if (Object.hasOwn(KEEP, t)) { if (r === null) delete B.rows[t]; else { const h = "home" in r ? r.home : B.rows[t]?.home, home = h && Object.fromEntries(["labor", "material", "credit"].map((k) => [k, num(h[k])])); B.rows[t] = { labor: num(r.labor), material: num(r.material), bid: num(r.bid), sub: !!r.sub, ...(home && Object.values(home).some((n) => n > 0) ? { home } : {}) }; } }
    if ("op" in p.budget) { const n = num(p.budget.op); if (n !== "" && n <= 90) B.op = n; else delete B.op; }
    (j.numbers ||= {}).pmBudget = Object.values(B.rows).some((r) => r.labor || r.material || r.bid || r.home);
  }
  // The approved scope, read off their PDF on their own computer (scopepdf.js). It's kept whole, prices and all, and brief() never carries it, so the AI never sees it.
  if ("final" in p) {
    const f = p.final, n2 = (v) => (Number.isFinite(+v) && Math.abs(+v) < 1e8 ? Math.round(+v * 100) / 100 : 0);
    if (!f || !Array.isArray(f.lines)) delete j.final;
    else j.final = { at: now(), said: f.said === null ? null : n2(f.said), got: n2(f.got), ok: !!f.ok, asked: !!f.asked, parts: !!f.parts, lines: f.lines.slice(0, 1500).map((l) => ({ n: n2(l.n), room: str(l.room, 80), what: str(l.what, 240), qty: n2(l.qty), unit: str(l.unit, 4), total: n2(l.total), base: n2(l.base), trade: Object.hasOwn(KEEP, l.trade || "") ? l.trade : "General", ...(l.op ? { op: n2(l.op) } : {}), ...(l.note ? { note: str(l.note, 400) } : {}), ...(l.material !== undefined ? { material: n2(l.material) } : {}), ...(l.own ? { own: true } : {}), ...(l.doc === 2 ? { doc: 2 } : {}) })) };
  }
  if ("tax" in p) { const n = num(p.tax); if (n) j.tax = n; else delete j.tax; }
  // The bottom line on this job: what it'll cost, who pays, what it really cost, and what's come in. brief() never carries any of it.
  const amount = (v) => { const n = cash(v); return n === null || n >= 1e7 ? "" : n; }, dated = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") && !Number.isNaN(Date.parse(v)) ? v : "");
  if ("cost" in p) j.cost = amount(p.cost);
  for (const [k, ok] of [["pays", ["homeowner", "insurance"]], ["owes", ["homeowner", "insurance", "mortgage"]]]) if (k in p) j[k] = ok.includes(p[k]) ? p[k] : "";
  if ("billedAt" in p) j.billedAt = dated(p.billedAt);
  if ("done" in p) {
    if (!p.done || typeof p.done !== "object") delete j.done;
    else { const d = p.done, w = d.plan && typeof d.plan === "object" ? d.plan : null; j.done = { at: j.done?.at || now(), ...Object.fromEntries(["hours", "labor", "material", "sub", "other"].map((k) => [k, amount(d[k])])), ...(d.log ? { log: true } : {}), plan: j.done?.plan || (w && { ...Object.fromEntries(["cost", "labor", "material", "sub"].map((k) => [k, amount(w[k]) || 0])), from: w.from === "typed" ? "typed" : "budget" }) || null }; }
  }
  if (p.payment) { const n = amount(p.payment.amount); if (n > 0) j.pay = [...(j.pay || []), { id: "p" + (Math.max(0, ...(j.pay || []).map((x) => +x.id.slice(1))) + 1), at: dated(p.payment.at) || now().slice(0, 10), amount: n }].slice(-60); }
  if (p.payment && ["deductible", "held", "change"].includes(p.payment.what) && j.pay?.length && amount(p.payment.amount) > 0) j.pay.at(-1).what = p.payment.what;
  for (const k of ["deductible", "held", "change"]) if (k in p) j[k] = amount(p[k]);
  if ("finishedAt" in p) j.finishedAt = dated(p.finishedAt);
  // ---------- job costing: the plan as it stood when they signed, every cost since, how far along each trade is, and extra work ----------
  const trade = (v) => (Object.hasOwn(KEEP, v || "") ? v : ""), signed = (v) => { const t = String(v ?? "").trim(), n = amount(t.replace(/^-/, "")); return n === "" ? "" : t[0] === "-" ? -n : n; }, next = () => (j.count = (j.count || 0) + 1);
  if ("plan" in p) {
    if (!p.plan || typeof p.plan !== "object") delete j.plan;
    else { const rows = {}; for (const [t, r] of Object.entries(p.plan.rows || {})) if (trade(t) && r && typeof r === "object") rows[t] = Object.fromEntries(["labor", "material", "sub"].map((k) => [k, amount(r[k]) || 0])); const typed = p.plan.from === "typed", cost = typed ? amount(p.plan.cost) || 0 : Object.values(rows).reduce((a, r) => a + r.labor + r.material + r.sub, 0); if (cost > 0) j.plan = { at: now(), from: typed ? "typed" : "budget", cost, rows: typed ? {} : rows }; }
  }
  if (p.spend && typeof p.spend === "object") {
    const s = p.spend, was = s.id && (j.costs || []).find((c) => c.id === s.id), v = { at: dated(s.at) || was?.at || now().slice(0, 10), trade: trade(s.trade), kind: ["labor", "material", "sub", "other"].includes(s.kind) ? s.kind : "material", amount: signed(s.amount), hours: s.kind === "labor" ? amount(s.hours) : "", who: str(s.who, 60), note: str(s.note, 200), open: !!s.open };
    // A charge off a bank file carries its own mark, so tapping it twice never counts it twice.
    const src = /^[a-z0-9.]{4,20}$/.test(s.src || "") ? s.src : ""; if (v.amount) { if (was) Object.assign(was, v); else if (!s.id && !(src && (j.costs || []).some((c) => c.src === src)) && (j.costs || []).length < 600) (j.costs ||= []).push({ id: "c" + next(), ...v, ...(src ? { src } : {}) }); }
  }
  if (p.paidUp) { const c = (j.costs || []).find((x) => x.id === p.paidUp); if (c) c.open = false; }
  if (p.dropSpend) j.costs = (j.costs || []).filter((c) => c.id !== p.dropSpend);
  if (p.along && typeof p.along === "object") for (const [t, n] of Object.entries(p.along)) if ((trade(t) || t === "Whole job") && [0, 25, 50, 75, 100].includes(+n)) (j.along ||= {})[t] = +n;
  if (p.extra && typeof p.extra === "object") {
    const x = p.extra, was = x.id && (j.extras || []).find((e) => e.id === x.id), v = { what: str(x.what, 400), price: signed(x.price), cost: signed(x.cost), trade: trade(x.trade), from: x.from === "insurance" ? "insurance" : "homeowner", ...(/^c\d+$/.test(x.src || "") ? { src: x.src } : {}) };
    if (v.what && (v.price || v.cost)) { if (was) Object.assign(was, v); else if (!x.id && (j.extras || []).length < 60) (j.extras ||= []).push({ id: "e" + next(), n: Math.max(0, ...(j.extras || []).map((e) => e.n || 0)) + 1, at: now(), state: "", ...v }); }
  }
  if (p.extraIs) { const x = (j.extras || []).find((e) => e.id === p.extraIs.id); if (x) { x.state = ["yes", "no", "sent"].includes(p.extraIs.state) ? p.extraIs.state : ""; x.saidAt = x.state ? now() : ""; } }
  if (p.dropExtra) j.extras = (j.extras || []).filter((e) => e.id !== p.dropExtra);
  if (p.dropPay) j.pay = (j.pay || []).filter((x) => x.id !== p.dropPay);
  if (p.dropLine) { j.added = (j.added || []).filter((x) => x.id !== p.dropLine); delete j.marks[p.dropLine]; }
  if (p.agree) { for (const l of j.scope?.lines || []) if (!j.marks[l.id]) j.marks[l.id] = "in"; j.agreedAt = now(); }
  if (p.fixed) { j.fixed ||= {}; for (const [id, v] of Object.entries(p.fixed).slice(0, 20)) if (/^q\d{1,2}$/.test(id)) j.fixed[id] = !!v; }
  if ("sentAt" in p) { j.sentAt = when(p.sentAt); }
  if (p.touch) j.touches = [...(j.touches || []), { at: when(p.touch.at) || now(), to: str(p.touch.to, 20), text: str(p.touch.text, 4000), ...(Number.isInteger(p.touch.step) ? { step: p.touch.step } : {}) }].slice(-60);
  if (p.handled && (j.replies || [])[p.handled.i]) j.replies[p.handled.i].handled = true;
  if ("outcome" in p) { j.outcome = ["signed", "lost"].includes(p.outcome) ? p.outcome : ""; j.outcomeAt = j.outcome ? now() : ""; j.outcomeWhy = str(p.outcomeWhy, 400); }
  if (p.forget) { j.transcript = ""; j.mine = ""; j.erased = true; }
  return removed;
}

// Puts a finished AI answer on the job. Returns false when the step keeps nothing on the job (a check-in draft).
export function land(j, step, result, extra = {}, runId = "") {
  if (["nudge", "learn"].includes(step)) return false;
  if (step === "reply") j.replies = [...(j.replies || []), { at: now(), text: extra.reply || "", ...result }].slice(-30);
  else if (step === "teach") {
    j.compare = { got: result.got, missed: result.missed, extra: result.extra };
    j.blind ||= { got: result.got.length, of: result.got.length + result.missed.length }; // the first score is the honest one: after that it has seen the answers
  }
  else j[step] = result;
  if (step === "people" && !j.name) j.name = result.homeowner || "";
  if (step === "scope") { delete j.compare; delete j.macroMarks; delete j.qc; j.marks = {}; j.notesFor = {}; j.edits = {}; j.added = []; delete j.agreedAt; delete j.read; delete j.send; delete j.items; delete j.handoff; }
  if (step === "items") { delete j.qc; j.itemEdits = {}; j.itemsAdded = []; j.itemMarks = {}; }
  if (step === "read") { delete j.send; j.fixed = {}; for (const k of Object.keys(j.notesFor || {})) if (k[0] === "q") delete j.notesFor[k]; }
  j.did = { ...j.did, [step]: now() };
  j.landed = { ...j.landed, [step]: runId };
  return true;
}
