// EDIFY Second Chair: how one estimator works, and how it learns.
// BASE is the EDIFY method, in the words of the Dec 2026 training interview, plus what EDIFY's own training jobs taught it (starter.mjs). Each company can switch a line off, and adds its own on top.
// A line is only added when a person says yes to it. No network and no storage in here.
import { strip } from "./brain.mjs";
import { STARTER } from "./starter.mjs";
import { cover, PLAIN, macroLines } from "../../../../site/portal/desk/logic.js";

export const KINDS = { walk: "Walking the house", scope: "Writing the scope", note: "Explaining it", send: "Sending it" };

const METHOD = [
  { id: "b1", kind: "walk", text: "Use their first name and offer to take your shoes off. Ask before the note taker runs." },
  { id: "b2", kind: "walk", text: "Let the homeowner tell the whole story first. Listen like a first responder and don't talk over them." },
  { id: "b3", kind: "walk", text: "Then say the plan: snap some pictures, shoot measurements, take a few notes, and get out of their hair. Invite them to come room by room." },
  { id: "b4", kind: "walk", text: "Talk the repair out loud, ceiling to floor and inside to outside, 5 to 10 minutes a room." },
  { id: "b5", kind: "walk", text: "Promise a real timeline: how many weeks out you are, and the start date if they sign this week." },
  { id: "b6", kind: "walk", text: "Show your personality. Funny, awkward or passionate all work. Hiding it loses jobs." },
  { id: "b7", kind: "scope", text: "The estimate is a story read top to bottom, with a divider for each section: ceiling, walls, floor, millwork and trim, cabinetry and countertops, plumbing, electrical, HVAC, tile, misc." },
  { id: "b8", kind: "scope", text: "Never leave out the small thing that goes with the big thing, like grout with tile." },
  { id: "b9", kind: "scope", text: "Bake in what you can see coming: contents and where they'll be stored, floor protection, and permits." },
  { id: "b10", kind: "scope", text: "Decide how the trash leaves: dump trailer, haul off or dumpster. Add delivery when material is heavy or there's a lot of it." },
  { id: "b11", kind: "scope", text: "Add labor hours when the carpentry or tile is more intricate than usual." },
  { id: "b12", kind: "scope", text: "Trade bids get their own line and a sentence that explains them." },
  { id: "b13", kind: "note", text: "Anything that needs explaining gets a short note right under the line." },
  { id: "b14", kind: "note", text: "Take a break, then read it top to bottom as if you were the homeowner or the adjuster." },
  { id: "b15", kind: "send", text: "The adjuster gets their own email first: the unusual items explained, a PDF and an ESX attached, and an open door for questions." },
  { id: "b16", kind: "send", text: "Then tell the homeowner it went to the adjuster, and that it comes to them once the adjuster approves it. You'll be the squeaky wheel so nobody forgets about them." },
  { id: "b17", kind: "send", text: "The relationship with the adjuster comes first. On small things, work the way they like to work. Tile and countertops are the ones worth holding." },
];
// Every company starts with both. What they teach it goes on top and wins.
export const BASE = [...METHOD, ...STARTER];

// The three things that really differ from one estimator to the next: who reads it first, how it's laid out, and how they sound.
// Each answer is [what it's called, the line it adds, what it looks like]. Changing one changes what gets written, so nothing else is asked.
// Research behind them (Dec 2026) is in the README. hush: lines of the base method that stop being true for that answer.
export const QUESTIONS = [
  { id: "reader", kind: "note", q: "Who reads your estimate first?", hush: { 2: ["b15", "b16", "b17"] }, a: [
    ["The adjuster", "The adjuster reads the estimate first. Put a note under anything unusual and let the ordinary work stand on its own.", "I'll explain the odd stuff and leave the rest alone."],
    ["A program reviewer", "A program reviewer reads the estimate first, against a checklist. Put one plain reason under every repair, not just the unusual ones, and say which photo proves it.", "I'll put a reason under every line."],
    ["The homeowner", "The homeowner pays for the work and reads the estimate first. Word every line so somebody who has never built anything understands it, and explain anything they'd be surprised to pay for.", "I'll skip the trade talk."]] },
  { id: "style", kind: "scope", q: "Which one looks like yours?", hush: { 2: ["b7"] }, a: [
    ["Room by room, every step", "Lay the estimate out room by room, ceiling to floor, with one line per action: take out, hang, finish, seal, paint.", ["Bedroom", "Take out wet drywall", "Hang drywall", "Tape and texture", "Paint the walls"]],
    ["Room by room, one line a repair", "Lay the estimate out room by room, ceiling to floor. Keep one line per repair, and put the steps in its note.", ["Bedroom", "Replace drywall, finished and painted", "Replace carpet and pad"]],
    ["By crew, in order", "Lay the estimate out in the order the crews show up: get ready, tear-out, then one trade at a time. Keep tear-out on its own lines, apart from what goes back.", ["Tear-out", "Bedroom drywall, carpet and pad", "Drywall", "Bedroom, hang and finish"]]] },
  { id: "talk", kind: "send", q: "\u201cAny news on my kitchen?\u201d What do you text back?", a: [
    ["Like a friend", "Write to homeowners like a friend: loose, warm, a little humor.", "Hey Karin! It's with your adjuster. I'm being the squeaky wheel so nobody forgets about you. Holler if you need me."],
    ["Warm but tidy", "Write to homeowners warmly, in clean complete sentences.", "Hi Karin, your estimate went to the adjuster this morning. I'll call you as soon as I hear back."],
    ["Short and direct", "Keep homeowner messages very short and direct.", "Hi Karin. It's with the adjuster. I'll call when it's approved."]] },
];

const str = (v, n) => strip(String(v ?? "").slice(0, n)).text.replace(/\s+/g, " ").trim();
const day = () => new Date().toISOString().slice(0, 10);
const rid = () => Math.random().toString(36).slice(2, 9);
const kind = (k) => (k in KINDS ? k : "scope");
// Scopes they wrote are kept for the last seven jobs. The job walks behind them only go along while they fit: a request has a size limit, and an hour of talking is about 55,000 characters.
const coverList = (xs) => (xs || []).map((c) => str(c, 80)).filter((c, i, a) => c && a.findIndex((y) => same(y, c)) === i).slice(0, 40);
export const LIMIT = { rules: 60, examples: 7, walks: 80000, macros: 60 };
export const blankRhythm = () => ({ off: {}, rules: [], proposed: [], answers: {}, picks: {}, passed: {}, examples: [], macros: [] });
export const shape = (r) => ({ ...blankRhythm(), ...(r || {}) });

// Every change a person can make to the rhythm.
export function patchRhythm(r, p) {
  if (p.off && BASE.some((b) => b.id === p.off.id)) { if (p.off.v) r.off[p.off.id] = true; else delete r.off[p.off.id]; }
  if (p.add) { const text = str(p.add.text, 400); if (text) r.rules.push({ id: "r" + rid(), kind: kind(p.add.kind), text, from: "You told me", at: day() }); }
  if (p.edit) { const x = r.rules.find((y) => y.id === p.edit.id), text = str(p.edit.text, 400); if (x && text) x.text = text; }
  if (p.drop) { r.rules = r.rules.filter((x) => x.id !== p.drop); for (const [q, id] of Object.entries(r.answers)) if (id === p.drop) { delete r.answers[q]; delete r.picks[q]; for (const b of Object.values(QUESTIONS.find((x) => x.id === q)?.hush || {}).flat()) delete r.off[b]; } }
  if (p.keep) { const x = r.proposed.find((y) => y.id === p.keep.id); if (x) { if (x.replaces) { if (BASE.some((b) => b.id === x.replaces)) r.off[x.replaces] = true; else patchRhythm(r, { drop: x.replaces }); } r.rules.push({ id: "r" + rid(), kind: x.kind, text: str(p.keep.text, 400) || x.text, from: x.from, at: day() }); r.proposed = r.proposed.filter((y) => y !== x); } }
  if (p.pass) r.proposed = r.proposed.filter((x) => x.id !== p.pass);
  // Something it noticed by counting. A no is remembered with how many jobs were behind it, so it isn't asked again until there's more to go on.
  if (p.notice && /^\w{3,12}:(yes|no)$/.test(p.notice.key)) { const { key, n, yes } = p.notice, text = str(p.notice.text, 400); if (yes && text) { r.rules = r.rules.filter((x) => x.key !== key); r.rules.push({ id: "r" + rid(), key, kind: kind(p.notice.kind), text, from: "Your last few jobs", at: day() }); } else r.passed[key] = Math.min(999, Math.max(1, Number(n) || 1)); }
  if (p.answer) {
    const q = QUESTIONS.find((x) => x.id === p.answer.q); if (q) {
      const picked = q.a[p.answer.i], own = str(p.answer.text, 300);
      for (const b of Object.values(q.hush || {}).flat()) delete r.off[b]; for (const b of q.hush?.[p.answer.i] || []) r.off[b] = true;
      if (picked) r.picks[q.id] = p.answer.i; else delete r.picks[q.id];
      if (r.answers[q.id]) r.rules = r.rules.filter((x) => x.id !== r.answers[q.id]);
      if (picked || own) { const id = "r" + rid(); r.rules.push({ id, kind: q.kind, text: picked ? picked[1] : `${q.q} ${own}`, from: "You answered", at: day() }); r.answers[q.id] = id; } else r.answers[q.id] = "skip";
    }
  }
  // Their macros, typed one to a line: the name, then what they say out loud on a job that needs it. The same name again replaces the words.
  if (p.macros) for (const m of macroLines(String(p.macros).slice(0, 12000))) { const name = str(m.name, 80), cues = [...new Set(m.cues.map((c) => str(c, 60)).filter(Boolean))].slice(0, 20), was = name && r.macros.find((x) => same(x.name, name)), covers = coverList(m.covers); if (was) Object.assign(was, { name, cues, ...(covers.length ? { covers } : {}) }); else if (name && r.macros.length < LIMIT.macros) r.macros.push({ id: "m" + rid(), name, cues, ...(covers.length ? { covers } : {}) }); }
  if (p.macro) { const x = r.macros.find((y) => y.id === p.macro.id), [m] = macroLines(String(p.macro.text || "").slice(0, 1500)), name = str(m?.name, 80); if (x && name) Object.assign(x, { name, cues: m.cues.map((c) => str(c, 60)).filter(Boolean).slice(0, 20), covers: coverList(m.covers) }); }
  if (p.cue) { const x = r.macros.find((y) => y.id === p.cue.id), c = str(p.cue.text, 60); if (x && c && !x.cues.some((y) => same(y, c))) x.cues = [...x.cues, c].slice(-20); }
  // What a macro already puts in by itself. Learned from a tap in the QC check, so nobody has to list it.
  if (p.cover) { const x = r.macros.find((y) => y.id === p.cover.id); if (x) x.covers = coverList([...(x.covers || []), p.cover.text]); if (x && p.cover.off) x.covers = x.covers.filter((c) => !same(c, str(p.cover.text, 80))); }
  if (p.dropMacro) r.macros = r.macros.filter((x) => x.id !== p.dropMacro);
  if (p.forget) r.examples = r.examples.filter((x) => x.id !== p.forget && x.job !== p.forget);
  r.rules = r.rules.slice(-LIMIT.rules);
  return r;
}

const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Newest first, a whole walk or none of it. Half a walk beside a whole scope would teach it to make things up.
function fitWalks(list) { let room = LIMIT.walks; return [...list].reverse().map((e) => { const walk = e.walk && e.walk.length <= room ? e.walk : ""; room -= walk.length; return { ...e, walk }; }).reverse(); }
// A job and the scope they wrote for it, ready to compare. The things it asked about count as things it had.
export const teaching = (j) => ({ mine: j.mine || "", first: [...(j.scope?.lines || []).map(({ room, section, work, size }) => ({ room, section, work, size })), ...(j.scope?.missing || []).map(({ room, work }) => ({ room, work, size: "", raised_as_a_question: true }))] });
// What is kept from that job afterward: the words, without the name or address.
export const example = (j) => { const hide = cover(j.owner, PLAIN).text; return { walk: hide(j.transcript || ""), mine: hide(j.mine || "") }; };
// Puts what the AI noticed in front of the person. Nothing is used until they say yes.
export function landRhythm(r, result, { from, job = "", example }) {
  for (const x of result.rules) if (![...r.rules, ...r.proposed, ...BASE].some((y) => same(y.text, x.text))) { const old = x.replaces && [...r.rules, ...BASE].find((y) => same(y.text, x.replaces)); r.proposed.push({ id: "p" + rid(), kind: kind(x.kind), text: str(x.text, 400), why: x.why, from, job, ...(old ? { replaces: old.id } : {}) }); }
  r.proposed = r.proposed.slice(-12);
  if (example) r.examples = fitWalks([...r.examples.filter((x) => !job || x.job !== job), { id: "e" + rid(), job, at: new Date().toISOString(), walk: example.walk, mine: example.mine }].slice(-LIMIT.examples));
  return r;
}

// What the AI is told before it reads. A job never gets its own scope back as an example, so a second run is still a fair one.
export function rhythmFor(r, job = "") {
  const s = shape(r); s.examples = s.examples.filter((x) => !job || x.job !== job);
  return { macros: s.macros.map(({ id, name, cues, covers }) => ({ id, name, they_say: cues, ...(covers?.length ? { already_puts_in: covers } : {}) })), taught: s.examples.map((x) => x.job).filter(Boolean), lines: [...BASE.filter((b) => !s.off[b.id] && !s.rules.some((x) => same(x.text, b.text))).map(({ kind, text }) => ({ when: KINDS[kind], rule: text })), ...s.rules.map(({ kind, text }) => ({ when: KINDS[kind], rule: text, theirs: true }))], examples: s.examples.map(({ walk, mine }) => ({ ...(walk ? { walkthrough: walk } : {}), scope_they_wrote: mine })) };
}
// What the screen shows. The EDIFY method and the words behind each answer stay on the server: a client sees their own rules, never ours.
export const rhythmView = (r, all_ = false) => {
  const s = shape(r), all = [...s.rules, ...BASE], pick = (q) => s.picks[q.id] ?? q.a.findIndex(([, line]) => line === s.rules.find((x) => x.id === s.answers[q.id])?.text);
  return { macros: s.macros, base: all_ ? BASE.map((b) => ({ ...b, off: !!s.off[b.id] })) : [], rules: s.rules.filter((x) => all_ || x.from !== "You answered"), passed: s.passed, proposed: s.proposed.map((p) => (p.replaces ? { ...p, was: (all_ ? all : s.rules).find((x) => x.id === p.replaces)?.text || "" } : p)), questions: QUESTIONS.map((q) => ({ id: q.id, q: q.q, a: q.a.map(([t, , look]) => ({ t, look })), pick: pick(q), done: pick(q) >= 0 })), examples: s.examples.map(({ walk, mine, ...e }) => e) };
};
