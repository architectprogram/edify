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
  const out = [], own = (o) => plain([o?.last, o?.first, o?.address].join("|"));
  for (const [k, name] of Object.entries(WHOLE)) if (k in p && plain(p[k]).replace(/^\$|,(?=\d{3})/g, "") !== plain(k === "handoff" ? j.handoff?.body : j[k])) out.push([k, name]);
  if (p.owner && own(p.owner) !== own(j.owner)) out.push(["owner", "name or address"]);
  if (p.numbers) out.push(["numbers", "scorecard numbers"]); if (p.item) out.push(["item:" + p.item.id, "that item"]); if (p.line) out.push(["line:" + p.line.id, "that line"]);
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
  if (p.owner && typeof p.owner === "object") { j.owner = { last: str(p.owner.last, 60), first: str(p.owner.first, 60), address: str(p.owner.address, 160) }; j.name = called(j.owner) || j.name; }
  if ("walkedAt" in p) j.walkedAt = when(p.walkedAt);
  if ("consent" in p) j.consent = !!p.consent;
  if ("price" in p) { const n = Number(String(p.price).replace(/[$,\s]/g, "")); j.price = p.price === "" || !(n > 0) ? "" : n; }
  if ("transcript" in p) { const t = text(p.transcript, LIMITS.transcript); if (t !== j.transcript) { j.transcript = t; delete j.people; delete j.scope; delete j.read; delete j.send; delete j.items; delete j.handoff; j.marks = {}; j.notesFor = {}; j.edits = {}; j.added = []; delete j.agreedAt; delete j.compare; delete j.blind; delete j.asking; } }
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
  if (p.addItem) { const v = item(p.addItem), list = (j.itemsAdded ||= []); if (v.item && list.length < 60) list.push({ id: "x" + (Math.max(0, ...list.map((x) => +x.id.slice(1))) + 1), room: str(p.addItem.room, 60), section: "Misc", action: "Install", ...v }); }
  if (p.itemMark) for (const [id, v] of Object.entries(p.itemMark).slice(0, 200)) { if (!/^[ix]\d{1,3}$/.test(id)) continue; if (id[0] === "x" && v === "no") j.itemsAdded = (j.itemsAdded || []).filter((x) => x.id !== id); else if (["in", "no"].includes(v)) (j.itemMarks ||= {})[id] = v; else if (j.itemMarks) delete j.itemMarks[id]; }
  if ("handoff" in p && j.handoff) j.handoff.body = text(p.handoff, 8000);
  // The numbers behind the scorecard. Same names as the client's job log.
  if (p.numbers) { const n = p.numbers, o = (j.numbers ||= {}); for (const k of ["siteMin", "writeMin", "rooms", "trades"]) if (k in n) o[k] = num(n[k]); if ("location" in n) o.location = str(n.location, 80); if (["Water", "Fire", "Storm", "Mold", "Other"].includes(n.lossType)) o.lossType = n.lossType; for (const k of ["usedQC", "pmBudget"]) if (k in n) o[k] = !!n[k]; }
  // Notes and calls after the walk. Searchable, and read by the steps that come after.
  if (p.log) { const t = text(p.log.text, 4000); if (t) j.log = [...(j.log || []), { id: "n" + (Math.max(0, ...(j.log || []).map((x) => +x.id.slice(1))) + 1), at: now(), text: t }].slice(-200); }
  if (p.dropLog) j.log = (j.log || []).filter((x) => x.id !== p.dropLog);
  // Totals by trade, typed by a person. brief() never carries these, so the AI never sees them.
  if (p.budget) {
    const B = (j.budget ||= { rows: {} });
    for (const [t, r] of Object.entries(p.budget.rows || {})) if (Object.hasOwn(KEEP, t)) { if (r === null) delete B.rows[t]; else B.rows[t] = { labor: num(r.labor), material: num(r.material), bid: num(r.bid), sub: !!r.sub }; }
    if ("op" in p.budget) { const n = num(p.budget.op); if (n !== "" && n <= 90) B.op = n; else delete B.op; }
    (j.numbers ||= {}).pmBudget = Object.values(B.rows).some((r) => r.labor || r.material || r.bid);
  }
  // The bottom line on this job: what it'll cost, who pays, what it really cost, and what's come in. brief() never carries any of it.
  const amount = (v) => { const n = cash(v); return n === null || n >= 1e7 ? "" : n; }, dated = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") && !Number.isNaN(Date.parse(v)) ? v : "");
  if ("cost" in p) j.cost = amount(p.cost);
  for (const [k, ok] of [["pays", ["homeowner", "insurance"]], ["owes", ["homeowner", "insurance", "mortgage"]]]) if (k in p) j[k] = ok.includes(p[k]) ? p[k] : "";
  if ("billedAt" in p) j.billedAt = dated(p.billedAt);
  if ("done" in p) {
    if (!p.done || typeof p.done !== "object") delete j.done;
    else { const d = p.done, w = d.plan && typeof d.plan === "object" ? d.plan : null; j.done = { at: j.done?.at || now(), ...Object.fromEntries(["hours", "labor", "material", "sub", "other"].map((k) => [k, amount(d[k])])), plan: j.done?.plan || (w && { ...Object.fromEntries(["cost", "labor", "material", "sub"].map((k) => [k, amount(w[k]) || 0])), from: w.from === "typed" ? "typed" : "budget" }) || null }; }
  }
  if (p.payment) { const n = amount(p.payment.amount); if (n > 0) j.pay = [...(j.pay || []), { id: "p" + (Math.max(0, ...(j.pay || []).map((x) => +x.id.slice(1))) + 1), at: dated(p.payment.at) || now().slice(0, 10), amount: n }].slice(-60); }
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
  if (step === "scope") { delete j.compare; j.marks = {}; j.notesFor = {}; j.edits = {}; j.added = []; delete j.agreedAt; delete j.read; delete j.send; delete j.items; delete j.handoff; }
  if (step === "items") { j.itemEdits = {}; j.itemsAdded = []; j.itemMarks = {}; }
  if (step === "read") { delete j.send; j.fixed = {}; for (const k of Object.keys(j.notesFor || {})) if (k[0] === "q") delete j.notesFor[k]; }
  j.did = { ...j.did, [step]: now() };
  j.landed = { ...j.landed, [step]: runId };
  return true;
}
