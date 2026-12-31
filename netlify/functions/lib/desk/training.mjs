// DRAFT. What the training jobs of December 30, 2026 taught, written for Second Chair. OFF everywhere: nothing on the server or in
// the portal passes `training`, so no client sees any of it until EDIFY approves it. Only the practice test and the tests turn it on.
// sure: "confirmed" = the estimator who taught it said so. "suggested" = Claude's reading of the jobs, waiting for their yes.
// Plain building words only. No names, addresses, prices or estimating-software codes: test/training.test.mjs runs shipCheck() on every line.

const C = "confirmed", S = "suggested";
export const RULES = [
  { id: "r1", sure: C, text: "Flood cut: one coat of primer on the new drywall, then two coats of paint on the walls of that room." },
  { id: "r2", sure: C, text: "Small wall patch: primer and one coat on the new wall, then one coat on every wall in the room, so new wall gets two coats in total. Never one, never three." },
  { id: "r3", sure: C, text: "Popcorn ceiling: scrape the whole ceiling, prime it, spray it. No paint." },
  { id: "r4", sure: C, text: "Knockdown texture can't be blended. Any repair means skimming, texturing, priming and painting the whole ceiling." },
  { id: "r5", sure: C, text: "Countertop off and back on: the sink, faucet and disposal always get hooked back up." },
  { id: "r6", sure: C, text: "Sanding a wood floor: dust control is its own dustless sanding line." },
  { id: "r7", sure: C, text: "Contents get moved once per room, by the size of the room, and each room is its own line." },
  { id: "r8", sure: C, text: "New cabinets with no shop bid: cabinets, toe kick, hardware, delivery and install are each a line." },
  { id: "r9", sure: C, text: "Part of a tile floor is damaged and has to match: all the tile, what it sits on and the tile base in that room get replaced." },
  { id: "r10", sure: C, text: "The owner's own person does part of the work: write the line at zero with a note that says who does it and when. Write the hookups we do." },
  { id: "r11", sure: C, text: "Water came through a ceiling: stain-blocking primer before the texture or paint." },
  { id: "r12", sure: C, text: "Tile, cement or anything heavy comes out upstairs: labor to carry it down." },
  { id: "r13", sure: C, text: "Vaulted or tall ceiling: write it at its real height, and add a line for the high work." },
  { id: "r14", sure: C, text: "Contents were everywhere: a storage pod." },
  { id: "r15", sure: C, text: "Lights, cans, chandeliers and track that come off, go back or get replaced each get a line." },
  { id: "r16", sure: C, text: "Something that stayed in place gets no off-and-on line." },
  { id: "r17", sure: C, text: "Repairs mitigation already made aren't ours to write." },
  { id: "r18", sure: C, text: "Outlet and switch covers off for paint: don't write them." },
  { id: "r19", sure: S, text: "Ceiling drywall replaced in part: a tape joint where new meets old. The same goes for every wall that gets a flood cut, in every room." },
  { id: "r20", sure: S, text: "Insulation comes out of an exterior wall: a vapor barrier goes back with it. A bathroom flood cut gets both, even on an inside wall." },
  { id: "r21", sure: S, text: "Undamaged walls get one coat in every room with ceiling or wall work, even when only the ceiling was hurt." },
  { id: "r22", sure: S, text: "Wood floor refinish: extra coats of finish are their own line. Baseboard or shoe comes off, goes back and gets caulked and painted or stained, in every room that gets sanded." },
  { id: "r23", sure: S, text: "New stained trim, doors, paneling or cabinet faces next to old: painter hours to match the color." },
  { id: "r24", sure: S, text: "New prehung door: the door, both sides painted or stained, the casing and its finish, and the old knob off and onto the new door." },
  { id: "r25", sure: S, text: "New tile: a line to remove the old tile, floor leveling once the old bed is out, grout sealer, and silicone where tile meets a tub, counter or toilet." },
  { id: "r26", sure: S, text: "A vanity that comes out leaves a print on the wall: skim it. Toilet, sink, faucet and P-trap are separate lines." },
  { id: "r27", sure: S, text: "Paneling: corner trim and its stain. Crown that comes off for wallpaper gets stained or painted when it goes back." },
  { id: "r28", sure: S, text: "Furring on block: remove what's left of the old, new furring, anchors into the block, vapor barrier." },
  { id: "r29", sure: S, text: "Ceiling work: mask the walls and floor. Work above cabinets or carpet: cover them." },
  { id: "r30", sure: S, text: "Every job: haul off, a final clean for each floor of the house, and floor protection on the path in, down the stairs and in any carpeted room we work through." },
  { id: "r31", sure: S, text: "Carpet runs into a closet: tear-out, carpet, and the closet doors off and on. Carpeted stairs are priced on their own." },
  { id: "r32", sure: S, text: "Water or sanding dust reached the ducts: duct cleaning and a furnace cleaning. Ask first, and get a photo." },
  { id: "r33", sure: S, text: "One backsplash tile replaced: the tile, a line for small backsplash work, and new grout across the area so it matches." },
  { id: "r34", sure: S, text: "Contents: every room that gets floor or ceiling work gets its own line to move contents out and back, kitchens and upstairs rooms included, unless they said it was empty." },
  { id: "r35", sure: S, text: "A closet, hall, landing, staircase or pantry is its own room. When the repair runs into it, it gets the same lines as the room it opens to." },
  { id: "r36", sure: S, text: "New trim of any kind gets its finish as its own line: stained when the wood around it is stained, painted when it isn't." },
];
// The macro list, version 1. The estimator hasn't reviewed it, so every one is suggested. qc is what changes from job to job.
export const MACROS = [
  ["t1", "Job wrap", ["any tear-out"], ["haul off the debris", "final clean", "floor protection on the path in"], "dumpster or small load, stairs, storage"],
  ["t2", "Contents, one room", ["move the furniture", "contents"], ["move contents out and back"], "which rooms, how long, where it goes"],
  ["t3", "Flood cut room", ["flood cut"], ["drywall up from the floor", "tape joint, new to old", "primer on the new drywall", "two coats on the walls"], "full-height walls, insulation, vapor barrier, vents, masking"],
  ["t4", "Small wall patch", ["patch the wall"], ["patch", "primer and one coat on the patch", "one coat on every wall"], "number of patches, texture, skim"],
  ["t5", "Partial ceiling, retextured", ["knockdown", "cut out part of the ceiling"], ["mask", "ceiling drywall", "tape joint", "skim the whole ceiling", "texture the whole ceiling", "prime and paint the whole ceiling"], "stain-blocking primer, lights, vents, insulation, height"],
  ["t6", "Hardwood refinish", ["sand and refinish", "refinish the hardwood"], ["sand and finish", "dustless sanding", "extra coats of finish", "baseboard or shoe off and on", "paint or stain the baseboard or shoe"], "bid, stain, floor registers, doors off, built-in shelving"],
  ["t7", "Appliances out and back", ["pull the appliances"], ["dishwasher", "refrigerator", "refrigerator water line", "range"], "gas or electric, vent, plumber"],
  ["t8", "Repaint only", ["one coat on the walls"], ["one coat on the walls"], "masking, trim in the way"],
  ["t9", "Full ceiling, flat", ["replace the whole ceiling"], ["mask", "ceiling drywall", "skim", "prime", "two coats on the ceiling"], "lights, registers, insulation, asbestos test"],
  ["t10", "Popcorn ceiling", ["popcorn"], ["mask", "scrape the whole ceiling", "prime", "spray popcorn"], "if part came down: insulation, drywall and tape joint first. Stain-blocking primer, height, lights, asbestos test"],
  ["t11", "Furring on block", ["furring strips"], ["remove the old furring", "new furring", "anchors into the block", "vapor barrier"], "insulation"],
  ["t12", "Paneling", ["paneling"], ["paneling", "stain the paneling", "corner trim", "stain the corner trim"], "chair rail and its stain, outlets"],
  ["t13", "Wallpaper wall", ["wallpaper"], ["remove the wallpaper", "new wallpaper", "crown off and on", "stain or paint the crown"], "wall prep, one wall or the whole room"],
  ["t14", "Hardwood patch", ["patch in new hardwood"], ["new boards tied into the old floor"], "species, underlayment, size of the hole. The refinish follows it"],
  ["t15", "Tile floor, whole room", ["retile the floor"], ["tile tear-out", "leveling", "floor tile", "grout sealer"], "cement board or bare concrete, cement bed, tile base, strips at doorways, tub edge"],
  ["t16", "Carpet room", ["new carpet"], ["carpet", "carpet pad", "tack strip"], "tear-out, closets, stairs, matching the rest"],
  ["t17", "Sheet vinyl room", ["sheet vinyl"], ["remove the old vinyl", "new sheet vinyl"], "asbestos test, floor prep, baseboard, contents"],
  ["t18", "New baseboard, casing or shoe", ["new baseboard", "new casing"], ["the trim", "paint or stain it"], "which rooms, windows too, stain-matching hours"],
  ["t19", "New prehung door", ["new door unit"], ["door unit", "knob off and on", "paint or stain both sides", "casing", "paint or stain the casing"], "number of doors, bifold sets, color match"],
  ["t20", "New base cabinets", ["build new lowers"], ["base cabinets", "paint or stain them"], "shop bid, toe kick, hardware, delivery, color-matching hours"],
  ["t21", "Base cabinets, reset", ["reset the cabinets"], ["base cabinets off and on", "stain or paint the faces", "new toe kick", "stain or paint the toe kick"], "corner layout, damaged boxes"],
  ["t22", "Countertop off and on", ["reset the countertop"], ["countertop", "sink", "faucet", "disposal", "P-trap and supply lines"], "countertop bid, sink cutout, storage, backsplash"],
  ["t23", "Backsplash repair", ["backsplash tile"], ["replace the tile", "small backsplash work", "regrout"], "can it be matched, supplement note"],
  ["t24", "Vanity and toilet", ["vanity and toilet"], ["vanity", "vanity top", "sink", "faucet", "P-trap", "toilet", "mirror", "bath accessories"], "new or reset for each one, top with a built-in sink, plumber hours, who installs"],
  ["t25", "Tub and shower retile", ["retile the shower"], ["shower tile", "curb", "shower pan", "shower door", "tub off and on", "faucets off and on", "silicone caulk"], "shower size, plumbing bid, niche, shelves, header tile, sealer, inspection"],
].map(([id, name, cues, covers, qc]) => ({ id, name, cues, covers, qc, sure: S }));
// Asked after the story, and only when the story leaves it open.
export const QUESTIONS = [
  ["Any ceiling is mentioned", "Which rooms get ceiling work, and is each one a patch, a full replacement, or a patch with the whole ceiling blended?"],
  ["Water came through a ceiling or wall", "Did water reach any wiring, outlets or lights?"],
  ["Floors or walls got wet", "Which doors, jambs and casing are damaged, and which only come off?"],
  ["Any wood floor", "Is each wood floor replaced, refinished, or buffed and coated? How many coats, stained or natural?"],
  ["Mitigation was there first", "Which rooms get wall paint, and how many patches, corners or drying holes are there?"],
  ["More than one level", "On each lower floor, what happens to the baseboard, floor, handrail and contents?"],
  ["Ceiling or wall work", "Is there chair rail, crown or other trim in the way?"],
  ["The owner wants a change", "What gets framed, and what small items are new?"],
  ["Bathroom or kitchen", "Is each fixture reset, replaced, or covered in place?"],
  ["Tub, range or cabinets come out", "Where does anything heavy go, and who carries it?"],
  ["Any trade is mentioned", "Do you have a bid for the floors? The cabinets? The countertop? The plumbing? What does each one include?"],
  ["Any flooring comes out", "Does the damaged floor run into a closet or another room?"],
  ["Part of a room's carpet is out", "Can the carpet be matched? If not, write the whole room now."],
  ["Stained wood is mentioned", "Is the finish stained, and does the color need matching?"],
  ["Sizes for the base, floor and counter disagree", "Do these measurements fit each other? A corner layout can explain odd ones."],
  ["Any ceiling work", "Is any ceiling vaulted or over eight feet?"],
  ["Cabinets, vanities or fixtures", "Is anyone else supplying or installing part of this?"],
  ["Mitigation was there first", "What's already out, and what still has to come off?"],
  ["Tile over cement comes out", "What will the floor look like once the old layers are out?"],
  ["Tile, cement or cabinets come out", "How does the debris leave: pickup, trailer or dumpster?"],
].map(([when, ask], i) => ({ id: `q${i + 1}`, sure: S, when, ask }));

// Extra checks for qcFor(), in the same shape as CHECKS in qc.mjs. They only come up when this job has a reason for them.
const is = (yes, no) => (t) => yes.test(t) && !(no && no.test(t)), DRY = /flood ?cut|drywall|sheetrock/, WOOD = /hardwood|wood floor|\bsand\b.*(?:finish|floor)|refinish/, STAIN = /\bstain/;
export const CHECKS = [
  { id: "tapejoint", sure: S, w: 87, room: 1, name: "Tape joint, new drywall to old", why: "Every seam between new and old drywall gets taped and finished, in every room that has one.", when: is(DRY), have: is(/tape joint|\btape\b|\bseam/), add: ["Labor", "Tape joint, new drywall to old", "LF"] },
  { id: "vapor", sure: S, w: 87, room: 1, name: "Vapor barrier", why: "Insulation came out of that wall. The barrier goes back in with it.", when: is(/insulat|furring/, /ceiling|between (?:the )?(?:floors|joists)/), have: is(/vapou?r|visqueen|poly/), add: ["Install", "Vapor barrier", "SF"] },
  { id: "stainblock", sure: C, w: 88, room: 1, name: "Stain-blocking primer", why: "Water came through that ceiling. The stain bleeds through regular primer.", when: is(/ceiling|popcorn/, /protect|clean/), said: /water|leak|discolor|stain/, have: is(/stain.?block|seal(?:er|ing)? .*stain/), add: ["Seal", "Stain-blocking primer on the ceiling", "SF"] },
  { id: "finishcoats", sure: S, w: 75, room: 1, name: "Extra coats of floor finish", why: "Sand and finish doesn't bring every coat with it.", when: is(WOOD, /protect|cover|patch/), have: is(/(?:extra|additional|third|more) coats?/), add: ["Install", "Extra coats of floor finish", "SF"], watch: "Read the sand and finish item first. Count the coats already in it." },
  { id: "dustless", sure: C, w: 86, room: 1, name: "Dustless sanding", why: "That's how you pay for dust control on a wood floor.", when: is(WOOD, /protect|cover|patch/), have: is(/dustless/), add: ["Labor", "Dustless sanding", "SF"] },
  { id: "stainmatch", sure: S, w: 72, name: "Painter hours to match the stain", why: "New stained wood sits next to old, and somebody has to mix the color.", when: is(STAIN, /stain.?block/), have: is(/match/), add: ["Labor", "Painter, matching the stain", "HR"] },
  { id: "closet", sure: S, w: 70, look: 1, name: "The closet", why: "Does the damaged floor run into a closet? Its floor, base and doors are their own lines.", when: is(/carpet|hardwood|vinyl/, /protect|cover|closet/), have: is(/closet/) },
  { id: "pod", sure: C, w: 85, name: "Storage pod", why: "There was a lot to move. Where does it all go while you work?", when: is(/contents|furniture|belongings/), said: /contents (?:were |was )?(?:everywhere|plentiful)|lots? of (?:contents|stuff|furniture)|\bpod\b|pack(?:ed)? out/, have: is(/\bpod\b|storage|container/), add: ["Move and store", "Storage pod, delivered and picked up", "EA"] },
  { id: "highceiling", sure: C, w: 84, name: "High ceiling work", why: "That ceiling is over eight feet. Measure it at its real height and pay for the reach.", when: is(/ceiling|popcorn/, /protect|clean/), said: /vault|cathedral|tall ceiling|(?:nine|ten|twelve|9|10|12).?(?:foot|ft) ceiling/, have: is(/scaffold|high (?:ceiling|work)|height/), add: ["Labor", "High ceiling work", "SF"] },
  { id: "carrydown", sure: C, w: 83, name: "Labor to carry it down", why: "Something heavy comes out upstairs, and somebody walks it down.", when: is(/(?:take out|tear|remove|demo|replace).*(?:tile|cement|tub|plaster)/), said: /upstairs|second floor|top floor/, have: is(/\bcarry|haul .*down/), add: ["Labor", "Carry the debris down", "HR"] },
  { id: "level", sure: S, w: 80, room: 1, name: "Floor leveling under the tile", why: "The old bed comes out and leaves an uneven floor.", when: is(/\btile/, /wall|backsplash|shower|surround|base|protect|ceiling/), have: is(/level/), add: ["Install", "Floor leveling", "SF"] },
  { id: "silicone", sure: S, w: 63, room: 1, name: "Silicone caulk", why: "New tile, counters and toilets get sealed where they meet.", when: is(/\btile|vanity/, /ceiling|backsplash/), have: is(/silicone|caulk/), add: ["Install", "Silicone caulk", "LF"] },
  { id: "cornertrim", sure: S, w: 74, room: 1, name: "Corner trim and its finish", why: "Paneling has to end somewhere, and that edge gets trim.", when: is(/panel(?:l?ing)\b/), have: is(/corner trim|corner mold/), add: ["Install", "Corner trim, finished to match", "LF"] },
  { id: "anchors", sure: S, w: 74, room: 1, name: "Anchors into the block", why: "Furring doesn't hold itself to block.", when: is(/furring/), have: is(/anchor/), add: ["Install", "Anchors into the block", "EA"] },
  { id: "disposal", sure: C, w: 86, room: 1, name: "Disposal hooked back up", why: "The countertop came off, so the sink, faucet and disposal all get reconnected.", when: is(/counter ?top|granite|quartz/), only: /kitchen/i, have: is(/disposal/), add: ["Detach and reset", "Disposal", "EA"] },
  { id: "registers", sure: S, w: 69, room: 1, look: 1, name: "Floor and wall registers", why: "Are there vents in the floor you're sanding or the wall you're cutting?", when: is(new RegExp(`${DRY.source}|${WOOD.source}`), /ceiling|protect/), have: is(/register|\bvents?\b/) },
];

// ---------- what the AI reads when the draft is on ----------
const list = (rows) => rows.map((r) => `- ${r}`).join("\n"), by = (s) => RULES.filter((r) => r.sure === s).map((r) => r.text);
export const TRAINING = `<estimator_training>
How the EDIFY estimator who trained you writes these jobs.
Rules the estimator confirmed. When the walkthrough has the situation, write the work in lines:
${list(by(C))}

Patterns seen on their estimates, not confirmed yet. Write the work in lines when this walkthrough clearly has the situation. When you aren't sure it does, put it in missing or ask about it:
${list(by(S))}

Groups of work that go together. When the job calls for one, write every item it loads as its own line in every room it applies to. "check" is what changes from job to job: write it when the walkthrough settles it, and ask when it doesn't:
${list(MACROS.map((m) => `${m.name} loads: ${m.covers.join("; ")}. check: ${m.qc}`))}
</estimator_training>`;
export const SCOPE_MORE = `The training decides how far to take each repair. It never adds a room, a material or a repair this walkthrough doesn't have, and how_this_estimator_works wins where they disagree. An item the job doesn't need counts against you as much as one you missed.
- One line for each thing that is priced on its own, in each room. Don't fold primer into paint, casing into a door, a stain into its trim or a pad into its carpet. If several rooms get the same repair, each room gets the same lines.
- A line that comes from the training still carries the quote for the repair that calls for it.
- "Every room", "the whole floor" and "all of it" mean each room by name, closets and halls included. Write the lines out for each one.
- A bid someone else is giving is one line and covers its own work, so don't write that work beside it. If they said to write the items instead, write the items.
- What was said counts even when it's small: a light, a register, a shelf, protection, storage. Write it, or don't, but never let it go quietly.
Also give asks: what to ask the estimator before this scope is final, most expensive first, never more than 6. Start from these, use only the ones this walkthrough leaves open, fit the words to this house, and ask about bids one trade at a time:
${list(QUESTIONS.map((q) => `${q.when}: ${q.ask}`))}
Never ask what estimator_notes already answers. If two things they said disagree (reset in one place, new in another), ask about it first. question is one plain sentence. why is what it would change. quote is what was said that opens it.`;
// Asked before anything is written, so the answers land in the scope instead of beside it.
export const FIRST = `The estimator just told you this job. Before you write any scope, get what you need from them. They're on a phone, so every question has to earn its place.
- rooms: every room, hall, closet, pantry, landing and staircase they named or plainly described, in the order they came up, each with the quote that puts it on the job. Name them the way they did. They'll be asked what's missing, so never guess at one.
- asks: what to ask before writing, the answer that would add or change the most work first, never more than 10. Look room by room: ceiling, walls, floor, trim, doors, fixtures, contents. Then the whole job: bids, storage, protection, haul off. Start from the list below, use only what this story leaves open, and fit the words to this house. Name the rooms you mean. One question can cover several rooms when the answer is likely the same, but never join two different things. question is one plain sentence they can answer in a few words. why is what it would change. quote is what they said that opens it.
Never ask for sizes, never ask what they already said, and never ask whether insurance covers something. If two things they said disagree, ask about that first. A short list is a good answer.
${list(QUESTIONS.map((q) => `${q.when}: ${q.ask}`))}`;
export const READBACK = `You wrote scope_so_far from this walkthrough. Read the story back against it, one sentence at a time, the way a careful estimator does before sending. Then walk the job once more, one room at a time.
- rooms: every room, hall, closet, pantry, landing and staircase on this job, each with the quote that puts it there. Start from rooms_on_this_job when it's given. groups is the names of the groups of work from the training this room calls for, or empty when nothing happens there. Do this before the rest: for each room, hold its groups against its lines, and put what's missing in add.
- add: work that was said or that a rule in the training calls for, and that no line has. One entry per item, per room, worded like the other lines. from is "said" when they said it and "rule" when the training calls for it. quote is what was said, or what was said that calls for the rule. Check hardest where things get described and never written: lights, protection, containment, storage, registers, shelving, the second room with the same repair, the finish on new trim, the tape joint, the contents, the closet or hall the repair runs into. An item the training only suggests goes in when the walkthrough clearly has the situation, and in asks when it might.
- drop: lines to take out, by id, with why. Only the same work written twice, something they said stayed in place or isn't needed, or work a rule says not to write.
- asks: anything the story still leaves open that would change a line, at most 4. Never repeat one from already_asked.
Don't reword lines that are right. Empty lists are good answers. A bid someone else is giving covers its own work, so never write that work beside it.`;

// Turns the draft on for one call. Nothing in the product calls this yet.
const low = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const train = (shop = {}) => ({ ...shop, training: true });
// What they answered, the way every later step reads it. A blank says so, so nobody guesses at it.
export const answered = (asks, answers) => asks.map((q, i) => `Question: ${q.question}\nAnswer: ${String(answers[i] || "").trim() || "They haven't answered this yet."}`).join("\n\n");
// Puts a read-back into its scope. What comes out is set aside with its reason, never lost.
export function settle(scope, back, order = (x) => x) {
  const out = new Map(back.drop.map((d) => [d.id, d.why])), n = scope.lines.length;
  const added = back.add.map((l, i) => ({ size: "", unusual: false, note: "", sizeUnsure: false, checks: [], ...l, id: `s${n + i + 1}` }));
  // A room somebody named that still has no line, and nothing said to happen there, gets asked about. It never goes quietly.
  const same = (a, b) => { const x = low(a), y = low(b); return x && y && (x.includes(y) || y.includes(x)); }, all = [...scope.lines, ...added];
  const bare = (back.rooms || []).filter((r) => !all.some((l) => same(l.room, r.room))).slice(0, 4).map((r) => ({ question: `What happens in the ${r.room}? It has no work written yet.`, why: "It came up in the story and nothing is written for it.", quote: r.quote }));
  return { ...scope, rooms: (back.rooms || []).map((r) => r.room), lines: order([...scope.lines.filter((l) => !out.has(l.id)), ...added]), dropped: scope.lines.filter((l) => out.has(l.id)).map((l) => ({ ...l, why: out.get(l.id) })), asks: [...(scope.asks || []), ...back.asks, ...bare] };
}
