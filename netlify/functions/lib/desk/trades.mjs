// What goes with what, in plain building language. Written from general construction knowledge, not from any estimating software.
// The AI uses it to understand a scope the way a builder does: what a repair brings with it, and what has to move first.
export const TRADES = `What a repair usually brings with it. Use this to notice what is missing. Suggest an item only when something said about this house points to it.
- Ceiling: contents and floor covered first; fixtures, fans, vents and smoke detectors taken down and put back; wet insulation above; hang, tape, texture to match, seal stains, paint the whole ceiling to a break. Acoustic ("popcorn") texture or an older house: have it tested before it is disturbed.
- Walls: outlets and switch plates off and on; insulation if it is an outside wall; hang, tape, texture to match, prime new drywall, paint to a corner; wallpaper, paneling, tile or wainscot on the same wall; corner bead at openings; anything mounted on it.
- Flooring in general: furniture and appliances moved and put back; toilets, vanities and door bottoms where the floor passes them; old floor taken out, subfloor checked and prepped; baseboard or shoe off and on; transitions at each doorway; stairs and closets on the same run.
- Wood floor: is it one floor with the next room; new wood sits in the house before it goes in; site finished means sand, stain match, coats, dust control and nobody walking on it for days.
- Carpet: pad, tack strip, seams, and the whole room rather than a piece.
- Tile: backer or underlayment, waterproofing where it gets wet, setting bed, grout, sealer, edge trim, caulk at the changes of plane, extra labor for patterns, small pieces or niches.
- Millwork and trim: profile and height matched, caulk and nail holes, paint or stain; casing when a door or wall changes; doors rehung with hardware moved over.
- Cabinets: counter, sink, faucet, disposal, dishwasher and backsplash come off before a base cabinet can; toe kick, fillers, end panels, hardware; finish matched to what stays.
- Countertops: can it be lifted without breaking; template, cutouts, seams, splash; plumbing off and back on; days without a sink.
- Plumbing: shut off, disconnect, cap, reconnect, test; new supply lines and wax ring when a fixture is reset; the thing that failed in the first place.
- Electrical: safe off, devices off and on, wet or burned devices replaced, wiring checked after a fire, under-cabinet lights.
- HVAC: vents and thermostat off and on; vents sealed during dusty work; ducts looked at after smoke or sanding.
- Whole job: contents moved and stored, protection for floors that stay, dust walls, how debris leaves, delivery and carry distance (stairs, elevators), permits, temporary kitchen or bath, final clean, and where people live meanwhile.
- After a fire: soot cleaning and odor sealing before new finishes, in rooms that only got smoke too. After mold: clearance before anything is closed up. After a roof leak: the roof itself is fixed first.
How a builder reads sizes: 14 by 12 is a floor of 168 square feet with 52 feet of wall around it. "Two feet up" is a height. "Half the room" is not a size.`;


// ---------- what estimators forget, and where adding it back charges twice ----------
// From EDIFY's guide to missed items (public trade articles and trainers, mixed quality). Plain building words only: no codes,
// no prices, nothing copied from estimating software. Only the rows that fit a job are sent with it, so the questions stay few.
const FORGOTTEN = [
  [/./, "Any job: protecting what stays (floor covering, dust walls), moving contents out and back, detach and reset, hauling debris, permits, a final clean, someone to run the job when several trades overlap."],
  [/drywall|sheetrock|wall|ceiling|texture|plaster/, "Walls and ceilings: texture as its own work, corner bead, paper torn where baseboard came off, ladders or scaffold for high work, insulation behind an outside wall or ceiling that got wet."],
  [/drywall|sheetrock|paint|wall|ceiling/, "Paint: sealing new drywall, masking when there is a lot to protect, washing walls first, a third coat over a strong color. Blinds, shelves, towel bars, smoke alarms, thermostat and light fixtures off and back on."],
  [/floor|carpet|\blvp\b|vinyl|laminate|hardwood|\boak\b|subfloor/, "Floors: transitions and thresholds, leveling, moisture barrier, door bottoms cut to clear, waste on patterns, dust-controlled sanding, floor that runs under cabinets or an island."],
  [/door|trim|baseboard|casing|window/, "Doors and trim: knobs, locks and hinges, base shoe, trim inside the window opening, every piece of a multi-piece base."],
  [/cabinet|vanity|counter|quartz|granite|island/, "Cabinets and tops: knobs and pulls, bracing a stone top while the bases come out, the sink cutout and mounting, tear-out and disposal of the old top, plumbing off and on."],
  [/bath|toilet|sink|tub|shower|faucet|vanity|dishwasher|plumb/, "Plumbing: toilet seat, faucet, showerhead, disposal, supply lines, a separate hookup for each fixture."],
  [/outlet|switch|electric|wiring|panel|light|\bfire\b|smoke|range|dryer/, "Electrical: smoke alarms, doorbell and cable reset, breakers with a new panel, the large outlets for a range or dryer."],
  [/tile|shower|backsplash|grout/, "Tile: backer board and waterproofing where it gets wet, a flood test on a new shower pan, towel bars and soap dishes, grout and sealer."],
  [/dry.?out|air mover|dehumidifier|extract|mitigation|sewage|wet carpet/, "Drying, only if this company did it: setup, daily checks and pickup, each layer of floor removed, cleaning the framing after tear-out, rooms above and below the source."],
  [/mold|mildew/, "Mold: framing for the barrier, a clean-off chamber, sealed vents, filter changes, double bagging and carrying bags out, clearance testing, protective gear for each person each day."],
  [/\bfire\b|smoke|soot|burn/, "Fire and smoke: attic, wall cavities, crawlspace and ducts that look fine, cleaning before anything is sealed, repeat odor treatment, filters, protective gear for each person each day."],
  [/roof|shingle|\bhail\b/, "Roof: starter, drip edge, ridge cap, ice and water shield, pipe boots, flashing, extra labor for steep or high."],
];
export const forgotten = (text) => { const t = String(text || "").toLowerCase(); return FORGOTTEN.filter(([when]) => when.test(t)).map(([, what]) => "- " + what).join("\n"); };

// Checked by code on every suggestion, so a double charge is raised even when the AI doesn't notice it.
// [the suggestion is about this, what else has to be on the job ("" = nothing), what to check]
const PRIME = /\bprim(?:e|er|ing)\b|seal\w*\b.*\bdrywall/, HAUL = /\bhaul|\bdebris\b|dumpster|dump fee|\bcart away/, OFF = /detach|disconnect|reconnect|reset|\bpull\b/;
const TWICE = [
  [PRIME, "", "Priming may already be in the drywall or paint item. Charge it once."],
  [/\bmask|paint prep|prep\w*\b.*\bpaint|(?:switch|outlet|cover) ?plates?|outlet covers?/, "", "Paint usually includes light prep. Add this only if it's heavier than normal, and say why."],
  [HAUL, "", "Some take-out items already include hauling. Charge it one way, not both."],
  [/\bgrout/, /tile/, "Read the tile item first. Grout may already be in it."],
  [/casing|\bjambs?\b|door trim/, /door/, "Read the door item first. The jamb and casing may already be in it."],
  [/corner bead|texture/, /drywall/, "Read the drywall item first. Finishing, bead or texture may already be in it."],
  [/floor\w*\b.*\bunder\b.*\b(?:cabinet|island)|under the (?:cabinets?|island)\b.*\bfloor/, "", "Only if the old floor runs under them. Take a photo of the edge at the toe kick."],
  [/\bpaint\b.*\b(?:popcorn|acoustic|blown)|\b(?:popcorn|acoustic|blown)\b.*\bpaint\b/, "", "New blown texture often needs no paint."],
  [/\bpermit/, "", "Call the city for the fee and note who told you. A guess gets struck."],
  [/\bminimum\b/, "", "One minimum per trade for related work."],
];
const CONTENTS = /contents|furniture|belongings|\bpack\b|hutch|instruments/, FIXTURES = ["sink", "toilet", "faucet", "dishwasher", "disposal", "vanity", "thermostat", "smoke alarm"];
const say = (l) => String(l.work || "").toLowerCase();
// others: everything else on the job, the scope and the suggestions asked before this one.
export function twice(l, others) {
  const w = say(l), all = others.map(say).join("\n"), out = TWICE.filter(([is, near]) => is.test(w) && (!near || near.test(all))).map(([, , why]) => why);
  const same = OFF.test(w) && FIXTURES.find((f) => w.includes(f) && others.some((o) => OFF.test(say(o)) && say(o).includes(f) && (o.room || "") === (l.room || "")));
  if (same) out.push(`The ${same} is also in "${others.find((o) => OFF.test(say(o)) && say(o).includes(same) && (o.room || "") === (l.room || "")).work}". Charge it once.`);
  if (CONTENTS.test(w) && others.some((o) => CONTENTS.test(say(o)) && (o.room || "") === (l.room || ""))) out.push("Contents are already on the list for this room. Charge them once per real room, never per closet.");
  return out.slice(0, 2).join(" ");
}
