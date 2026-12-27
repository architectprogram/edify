// EDIFY Second Chair: how one estimator works, and how it learns.
// BASE is the EDIFY method, in the words of the Dec 2026 training interview. Each company can switch a line off, and adds its own on top.
// A line is only added when a person says yes to it. No network and no storage in here.
import { strip } from "./brain.mjs";
import { cover, PLAIN } from "../../../../site/portal/desk/logic.js";

export const KINDS = { walk: "Walking the house", scope: "Writing the scope", note: "Explaining it", send: "Sending it" };

export const BASE = [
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

// Questions about calls that good estimators make differently. The answer becomes a line in the rhythm. No right answers.
export const QUESTIONS = [
  { id: "cut", kind: "scope", q: "The dry-out crew cut the drywall two feet up. What do you hang?", a: [["Just the two feet", "When drywall is cut at two feet, hang only the two feet that came out."], ["A full four foot sheet", "When drywall is cut at two feet, cut up to four feet and hang a full sheet, so there's one clean seam."]] },
  { id: "paint", kind: "scope", q: "One wall gets new drywall. What gets painted?", a: [["That wall, corner to corner", "Paint only the repaired wall, corner to corner."], ["Every wall in the room", "When one wall is repaired, paint every wall in the room so it matches."], ["Walls and ceiling", "When one wall is repaired, paint the whole room, ceiling included."]] },
  { id: "ceil", kind: "scope", q: "A water stain the size of a pizza on a textured ceiling?", a: [["Seal and patch the spot, paint it all", "For a small ceiling stain, seal and patch the spot, then paint the whole ceiling."], ["Retexture the whole ceiling", "For any repair to a textured ceiling, retexture and paint the whole ceiling, since patches show."]] },
  { id: "base", kind: "scope", q: "Baseboard is swollen on one wall. How much comes out?", a: [["That wall only", "Replace baseboard only on the walls that were damaged."], ["The whole room", "Replace the baseboard in the whole room so the profile and paint match."]] },
  { id: "floor", kind: "scope", q: "Half of a wood floor is wet, and it runs into the next room. Where do you stop?", a: [["At the doorway", "Stop a floor at the nearest doorway with a transition."], ["At the next natural break", "A continuous floor is one floor. Replace it to the next natural break, even in rooms that stayed dry."]] },
  { id: "cab", kind: "scope", q: "Two lower cabinets are ruined and the rest are fine. What goes in?", a: [["Those two, matched", "Replace only the damaged cabinets and match the finish."], ["All the lowers", "When some lower cabinets are ruined, replace the whole run of lowers so they match."], ["I call the cabinet shop first", "Get the cabinet shop's word on matching before deciding how many cabinets to replace."]] },
  { id: "size", kind: "scope", q: "How fine do you break the work down?", a: [["Every action gets a line", "Break work into one line per action: take out, hang, finish, seal, paint."], ["One line per repair", "Keep one line per repair, and put the steps in its note."]] },
  { id: "order", kind: "scope", q: "How do you lay out the estimate?", a: [["Room by room, ceiling to floor", "Lay the estimate out room by room, and ceiling to floor inside each room."], ["By section, then by room", "Lay the estimate out by section first (all ceilings, all walls), then by room."]] },
  { id: "prot", kind: "scope", q: "When do you add floor protection and dust walls?", a: [["Every job", "Put floor protection and dust control on every job."], ["When someone lives there", "Add floor protection and dust control when people live in the house during the work."], ["When finished floors stay", "Add floor protection only where finished floors stay in the path of work."]] },
  { id: "talk", kind: "send", q: "How do you sound in a text to a homeowner?", a: [["Like a friend", "Write to homeowners like a friend: loose, warm, a little humor."], ["Warm but tidy", "Write to homeowners warmly, in clean complete sentences."], ["Short and direct", "Keep homeowner messages very short and direct."]] },
];

const str = (v, n) => strip(String(v ?? "").slice(0, n)).text.replace(/\s+/g, " ").trim();
const rid = () => Math.random().toString(36).slice(2, 9);
const kind = (k) => (k in KINDS ? k : "scope");
// Scopes they wrote are kept for the last seven jobs. The job walks behind them only go along while they fit: a request has a size limit, and an hour of talking is about 55,000 characters.
export const LIMIT = { rules: 60, examples: 7, walks: 80000 };
export const blankRhythm = () => ({ off: {}, rules: [], proposed: [], answers: {}, examples: [] });
export const shape = (r) => ({ ...blankRhythm(), ...(r || {}) });

// Every change a person can make to the rhythm.
export function patchRhythm(r, p) {
  if (p.off && BASE.some((b) => b.id === p.off.id)) { if (p.off.v) r.off[p.off.id] = true; else delete r.off[p.off.id]; }
  if (p.add) { const text = str(p.add.text, 400); if (text) r.rules.push({ id: "r" + rid(), kind: kind(p.add.kind), text, from: "You told me" }); }
  if (p.edit) { const x = r.rules.find((y) => y.id === p.edit.id), text = str(p.edit.text, 400); if (x && text) x.text = text; }
  if (p.drop) { r.rules = r.rules.filter((x) => x.id !== p.drop); for (const [q, id] of Object.entries(r.answers)) if (id === p.drop) delete r.answers[q]; }
  if (p.keep) { const x = r.proposed.find((y) => y.id === p.keep.id); if (x) { r.rules.push({ id: "r" + rid(), kind: x.kind, text: str(p.keep.text, 400) || x.text, from: x.from }); r.proposed = r.proposed.filter((y) => y !== x); } }
  if (p.pass) r.proposed = r.proposed.filter((x) => x.id !== p.pass);
  if (p.answer) {
    const q = QUESTIONS.find((x) => x.id === p.answer.q); if (q) {
      const picked = q.a[p.answer.i], own = str(p.answer.text, 300);
      if (r.answers[q.id]) r.rules = r.rules.filter((x) => x.id !== r.answers[q.id]);
      if (picked || own) { const id = "r" + rid(); r.rules.push({ id, kind: q.kind, text: picked ? picked[1] : `${q.q} ${own}`, from: "You answered" }); r.answers[q.id] = id; } else r.answers[q.id] = "skip";
    }
  }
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
  for (const x of result.rules) if (![...r.rules, ...r.proposed, ...BASE].some((y) => same(y.text, x.text))) r.proposed.push({ id: "p" + rid(), kind: kind(x.kind), text: str(x.text, 400), why: x.why, from, job });
  r.proposed = r.proposed.slice(-12);
  if (example) r.examples = fitWalks([...r.examples.filter((x) => !job || x.job !== job), { id: "e" + rid(), job, at: new Date().toISOString(), walk: example.walk, mine: example.mine }].slice(-LIMIT.examples));
  return r;
}

// What the AI is told before it reads. A job never gets its own scope back as an example, so a second run is still a fair one.
export function rhythmFor(r, job = "") {
  const s = shape(r); s.examples = s.examples.filter((x) => !job || x.job !== job);
  return { lines: [...BASE.filter((b) => !s.off[b.id]), ...s.rules].map(({ kind, text }) => ({ when: KINDS[kind], rule: text })), examples: s.examples.map(({ walk, mine }) => ({ ...(walk ? { walkthrough: walk } : {}), scope_they_wrote: mine })) };
}
// What the screen shows.
export const rhythmView = (r) => { const s = shape(r); return { base: BASE.map((b) => ({ ...b, off: !!s.off[b.id] })), rules: s.rules, proposed: s.proposed, questions: QUESTIONS.map(({ id, q, a }) => ({ id, q, a: a.map(([t]) => t), done: !!s.answers[id], pick: a.findIndex(([, line]) => line === s.rules.find((r) => r.id === s.answers[id])?.text) })), examples: s.examples.map(({ walk, mine, ...e }) => e) }; };
