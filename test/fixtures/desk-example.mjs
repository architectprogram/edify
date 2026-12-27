// A made-up company with made-up jobs. Used by the tests and by the preview page, where it is labelled as an example.
// The answers were written by hand and pass through the same finish() checks as real ones, so every quote below is really in the walkthrough.
export const COMPANY = "Example Restoration Co.";

export const WALK = `Ben: Hi, Maria? I'm Ben with Example Restoration. Want me to kick my shoes off?
Maria: Oh, thank you, yes please. Sorry, it's a disaster in here.
Ben: It's all right, that's why I'm here. Is it okay if I run a note taker while we talk, so I don't miss anything?
Maria: Yes, that's fine.
Ben: Before I measure anything, tell me what happened.
Maria: So the supply line under the sink let go Tuesday night. We were at my daughter's recital, and we came home to water running out under the front door. The kitchen, the dining room, all of it. The dry-out company was here three days.
Ben: I'm sorry. How are you holding up?
Maria: Honestly, my mom comes to live with us on February third. She uses a walker. I just need the floor to be flat and safe before she gets here.
Ben: February third. Okay, that's the date we're working backward from. I'm going to walk each room and talk out loud, so ignore me.
Ben: Kitchen. Ceiling is dry, no work. Walls, they cut the drywall two feet up on the sink wall and the wall to the left, that's twenty two feet of wall. So hang, tape and texture the bottom two feet, then paint the walls corner to corner. Texture is a hand trowel, not a spray, so that's going to take a drywall guy who can match it.
Ben: Floor is three quarter inch solid oak, site finished. It's cupped all the way through the kitchen and into the dining room, no break at the doorway. Kitchen is fourteen by twelve. Dining room is thirteen by eleven.
Maria: Can you just replace the kitchen part?
Ben: It's one continuous floor, so if we stop at the doorway you'll see the line forever. We'd take it all out, put new oak in, and sand and finish it as one floor.
Ben: Baseboard is five and a quarter, two piece, painted. It's swollen along the sink wall. Toe kick is gone. The sink base cabinet is delaminated on the bottom and both sides. The uppers are fine. Countertop is quartz, one piece with the sink cut in it.
Maria: Will the counter survive if you move it?
Ben: I can't promise that one yet. I'll have my countertop guy look at it before I send anything.
Ben: Dining room. Ceiling and walls are fine. That's a big hutch.
Maria: It was my grandmother's. It's full of her china. Please be careful with it.
Ben: We will. Nobody touches it until we've talked about how.
Ben: I'll have the estimate to you and your insurance company tonight. If you sign this week, we can start the week of January eleventh.
Maria: That would be amazing. Will they cover the whole floor?
Ben: That's one for your insurance company. What I can do is explain exactly why the floor has to be one piece, so they have it in writing.
Maria: Okay. Thank you for listening.
Ben: I'll text you when it goes out.`;

export const PEOPLE = {
  homeowner: "Maria", address: "", lossType: "Water",
  story: "The supply line under the kitchen sink failed Tuesday night while the family was at her daughter's recital. They came home to water running out the front door. The kitchen and dining room were soaked, and the dry-out took three days.",
  cares: [
    { what: "Her mom moves in on February 3 and uses a walker, so the floor has to be flat and safe by then", quote: "I just need the floor to be flat and safe before she gets here" },
    { what: "Her grandmother's hutch and the china inside it", quote: "It was my grandmother's. It's full of her china" },
  ],
  promises: [
    { what: "Send the estimate to Maria and her insurance company", due: "tonight", quote: "I'll have the estimate to you and your insurance company tonight" },
    { what: "Have the countertop trade look at the quartz", due: "before sending", quote: "I'll have my countertop guy look at it before I send anything" },
    { what: "Agree how the hutch gets moved before anyone touches it", due: "", quote: "Nobody touches it until we've talked about how" },
    { what: "Text Maria when the estimate goes out", due: "tonight", quote: "I'll text you when it goes out" },
  ],
  habits: [
    { id: "story", did: true, quote: "Before I measure anything, tell me what happened" },
    { id: "permission", did: true, quote: "Is it okay if I run a note taker while we talk" },
    { id: "narrate", did: true, quote: "I'm going to walk each room and talk out loud" },
    { id: "timeline", did: true, quote: "If you sign this week, we can start the week of January eleventh" },
    { id: "scope", did: false, quote: "" },
    { id: "next", did: true, quote: "I'll text you when it goes out" },
  ],
  lastFocus: { applies: true, did: true, quote: "If you sign this week, we can start the week of January eleventh" },
  best: { what: "You asked for the story before you touched the tape measure, and that's how you found out about February 3.", quote: "Before I measure anything, tell me what happened" },
  focus: { id: "scope", moment: "Maria never heard what isn't in the estimate: the uppers, the ceilings, and what happens if the quartz cracks.", why: "A surprise after signing costs more trust than a hard sentence today.", say: "Let me tell you what's not in here, so nothing surprises you later. The uppers and the ceilings stay. The countertop is the one I'm not sure about, and I'll call you once my guy has looked." },
};

export const SCOPE = {
  lines: [
    { id: "s1", room: "Kitchen", section: "Walls", work: "Hang, tape and texture the bottom two feet of drywall", size: "22 ft of wall", unusual: false, note: "", quote: "hang, tape and texture the bottom two feet" },
    { id: "s2", room: "Kitchen", section: "Walls", work: "Match the hand trowel texture", size: "", unusual: true, note: "The existing texture is a hand trowel finish, not a spray. It has to be matched by hand where the new drywall meets the old.", quote: "Texture is a hand trowel, not a spray" },
    { id: "s3", room: "Kitchen", section: "Walls", work: "Paint the walls corner to corner", size: "", unusual: false, note: "", quote: "paint the walls corner to corner" },
    { id: "s4", room: "Kitchen", section: "Floor", work: "Take out and replace the 3/4 inch solid oak floor", size: "14 x 12", unusual: false, note: "", quote: "Floor is three quarter inch solid oak, site finished" },
    { id: "s5", room: "Kitchen", section: "Millwork & trim", work: "Replace the two piece painted baseboard", size: "5 1/4 inch", unusual: false, note: "", quote: "Baseboard is five and a quarter, two piece, painted" },
    { id: "s6", room: "Kitchen", section: "Cabinetry & countertops", work: "Replace the sink base cabinet and toe kick", size: "", unusual: false, note: "", quote: "The sink base cabinet is delaminated on the bottom and both sides" },
    { id: "s7", room: "Dining room", section: "Floor", work: "Take out and replace the oak, then sand and finish both rooms as one floor", size: "13 x 11", unusual: true, note: "The oak runs from the kitchen into the dining room with no break at the doorway, and it is cupped in both rooms. It is one floor, so it is replaced and finished as one floor.", quote: "It's cupped all the way through the kitchen and into the dining room, no break at the doorway" },
  ],
  missing: [
    { id: "m1", room: "Dining room", section: "Whole job", work: "Pack, move and store the hutch and china", why: "That floor's coming out, and nobody said who moves the hutch or where it goes.", quote: "It's full of her china", note: "There's a big hutch full of china sitting on the dining room floor. That floor's coming out, so we pack it, move it, store it and set it back.", photo: "The hutch, full, standing on the oak" },
    { id: "m2", room: "Kitchen", section: "Cabinetry & countertops", work: "Detach and reset the quartz top and sink", why: "You can't swap the sink base with a one-piece top sitting on it.", quote: "Countertop is quartz, one piece with the sink cut in it", note: "The quartz is one piece with the sink cut in it, and it sits on the ruined sink base. So the top comes off first, then goes back on the new base.", photo: "The quartz sitting on the damaged sink base" },
    { id: "m3", room: "Kitchen", section: "Plumbing", work: "Disconnect and reconnect the sink, faucet and dishwasher", why: "They come loose before the cabinet and floor can come out.", quote: "The sink base cabinet is delaminated", note: "The sink base came apart on the bottom and both sides. We unhook the plumbing to get it out, then hook it all back up.", photo: "Under the sink, showing the pipes and the cabinet bottom" },
    { id: "m4", room: "Kitchen", section: "Whole job", work: "Move out and reset the fridge and range", why: "They're standing on the floor you're tearing out.", quote: "We'd take it all out, put new oak in", note: "The fridge and range are standing on the floor we're tearing out. We'll move them to [where they'll sit] and bring them back once the floor's done.", photo: "The fridge and range on the cupped oak" },
    { id: "m5", room: "Whole home", section: "Whole job", work: "Dust walls and protection while the floor is sanded", why: "Sand oak in an open house and there's dust in every room. They're living there.", quote: "sand and finish it as one floor", note: "We're sanding the oak right there in the house. Dust walls go up at [how many openings] so it stays out of the other rooms.", photo: "The openings from the kitchen to the rest of the house" },
  ],
  unknown: [
    { what: "Will the quartz top survive being moved?", how: "Your countertop trade looks at it today, before this goes out." },
    { what: "How many feet of baseboard are swollen", how: "Ask Maria to text a photo of the sink wall with a tape on it." },
    { what: "Moisture readings from the dry-out company", how: "Ask them for the last day's log and attach it." },
  ],
};

const it = (line, action, item, measure = "unknown", a = "", b = "", h = "", get = "") => ({ line, action, item, measure, a, b, h, get });
export const ITEMS = { items: [
  it("s1", "Replace", "Drywall, hung and taped, bottom two feet", "wall", "22", "", "2"), it("s2", "Replace", "Hand trowel wall texture, matched to the old", "wall", "22", "", "2"),
  it("s3", "Paint", "Kitchen walls, corner to corner", "unknown", "", "", "", "Measure the ceiling height. Nobody said it."),
  it("s4", "Take out", "3/4 inch solid oak flooring", "floor", "14", "12"), it("s4", "Install", "3/4 inch solid oak flooring, unfinished", "floor", "14", "12"),
  it("s5", "Take out and replace", "5 1/4 inch two piece baseboard, painted", "unknown", "", "", "", "Ask Maria for a photo of the sink wall with a tape on it."),
  it("s6", "Take out and replace", "Sink base cabinet", "count", "1"), it("s6", "Replace", "Toe kick at the sink base", "unknown", "", "", "", "Measure the cabinet run."),
  it("s7", "Take out", "3/4 inch solid oak flooring", "floor", "13", "11"), it("s7", "Install", "3/4 inch solid oak flooring, unfinished", "floor", "13", "11"), it("s7", "Labor", "Sand, stain and finish the oak, dining room", "floor", "13", "11"), it("s7", "Labor", "Sand, stain and finish the oak, kitchen", "floor", "14", "12"),
  it("m1", "Move and store", "Hutch and china, packed", "count", "1"), it("m2", "Detach and reset", "One-piece quartz countertop with sink", "count", "1"),
  it("m3", "Detach and reset", "Sink, faucet and dishwasher connections", "count", "1"), it("m4", "Detach and reset", "Refrigerator and range", "count", "1"), it("m5", "Protect", "Dust walls and floor protection while sanding", "unknown", "", "", "", "Count the openings between the kitchen and the rest of the house."),
] };
export const HANDOFF = {
  job: "The supply line let go under Maria's kitchen sink while the family was out, and it soaked the kitchen and dining room.",
  matters: ["Her mom moves in February 3 and uses a walker, so the floor has to be flat and safe by then.", "That hutch was her grandmother's and it's full of china. Talk with her before you touch it."],
  order: ["Agree with Maria how the hutch moves, then pack and store it.", "Disconnect the sink, then lift the quartz top off.", "Take out the sink base, toe kick, baseboard and all the oak.", "Hang and tape the drywall, then match the hand trowel texture.", "Set the new sink base, then the top and sink.", "Lay the oak through both rooms with no break at the doorway.", "Sand and finish both rooms as one floor.", "Baseboard, then paint the walls corner to corner."],
  watch: ["The quartz is one piece with the sink cut in it. It could crack when you lift it.", "The texture's a hand trowel, not a spray. Send the drywall guy who can match it.", "Don't stop the oak at the doorway. You'll see that line forever."],
  confirm: ["Will the quartz survive being moved? The countertop trade is looking at it.", "How many feet of baseboard are swollen.", "Stain and sheen for the oak."],
};

export const READ = {
  summary: "Hold it for one thing: get the countertop answer first, because the whole kitchen order depends on it.",
  questions: [
    { id: "q1", who: "adjuster", topic: "method", about: "Oak floor in the dining room", question: "The leak was in the kitchen. Why is the dining room floor being replaced?", risk: "high", fix: "Put this note under the dining room floor and attach a photo of the doorway.", note: "The oak runs from the kitchen into the dining room with no break at the doorway, and it is cupped in both rooms. Stopping at the doorway would leave a permanent line, so both rooms are replaced and finished as one floor.", quote: "It's one continuous floor, so if we stop at the doorway you'll see the line forever" },
    { id: "q2", who: "adjuster", topic: "photo", about: "Sink base cabinet", question: "What shows the cabinet can't be dried and kept?", risk: "high", fix: "Attach a close photo of the bottom and both side panels.", note: "The sink base has come apart at the bottom and on both sides. The upper cabinets are not damaged and are not included.", quote: "The sink base cabinet is delaminated on the bottom and both sides" },
    { id: "q3", who: "adjuster", topic: "contingency", about: "Hutch and china", question: "Why is there a pack and store item in a flooring job?", risk: "medium", fix: "Add the note and one photo of the hutch, full.", note: "A large hutch full of china stands on the dining room floor that is being replaced. It has to be packed, moved and stored before the floor comes out, then set back.", quote: "That's a big hutch" },
    { id: "q4", who: "homeowner", topic: "schedule", about: "Start date", question: "Will it be done before my mom gets here on February 3?", risk: "medium", fix: "Work out how long the floor needs before anyone can walk on it, and tell her the date.", note: "", quote: "my mom comes to live with us on February third" },
    { id: "q5", who: "crew", topic: "selection", about: "Oak floor", question: "What stain and sheen are we matching?", risk: "low", fix: "Ask Maria for her pick now, not on finish day.", note: "", quote: "Floor is three quarter inch solid oak, site finished" },
  ],
};

export const SEND = {
  adjuster: { subject: "Estimate for Maria's kitchen and dining room", body: "Hi,\n\nThe estimate for Maria's water loss is attached as a PDF and an ESX.\n\nThree items may look unusual, so here is the reason for each:\n\nDining room floor: the oak runs from the kitchen into the dining room with no break at the doorway, and it is cupped in both rooms. It is replaced and finished as one floor.\n\nTexture: the walls are a hand trowel finish, so the new drywall is matched by hand.\n\nHutch: it is full of china and stands on the floor being replaced, so it is packed, moved and stored first.\n\nCould you reply to confirm this arrived, and send me any questions?\n\nBen\nExample Restoration Co." },
  homeowner: { subject: "Your estimate just went out", body: "Hi Maria,\n\nYour estimate went to the adjuster tonight, like I said it would. A copy is attached, and I'll be the squeaky wheel so nobody forgets about you.\n\nI explained in writing why the oak has to be done as one floor. My countertop guy is looking at the quartz, and I'll call you once I know if it can be moved.\n\nIf you sign this week, we can start the week of January 11. I have February 3 written at the top of this job.\n\nBefore anyone touches your grandmother's hutch, you and I will talk through how it gets moved.\n\nBen\nExample Restoration Co." },
  handoff: { body: "Job: Maria, kitchen and dining room, water from the sink supply line\nWhat matters to them: her mom moves in February 3 and uses a walker. The floor has to be flat and safe by then.\nPromises made: talk with Maria before moving the hutch. Call her about the quartz.\nOrder of work: pack and move the hutch, detach the top and sink, replace the sink base, drywall and texture, oak in both rooms, sand and finish, baseboard, paint.\nWatch out for: hand trowel texture. One-piece quartz with the sink cut in it.\nStill to confirm: will the quartz survive being moved, feet of baseboard, stain and sheen." },
};

export const ADJUSTER_REPLY = "Hi Ben, got it, thanks. Two things before I can move this along. Why is the dining room floor in here when the leak was in the kitchen? And do you have the moisture logs from the dry-out? Also the insured is asking me if everything is covered, can you let her know we are still reviewing? Thanks, Pat";
export const REPLY = {
  from: "adjuster", status: "question", summary: "Pat has the estimate and needs two things: why the dining room floor is included, and the moisture logs.",
  asks: [
    { ask: "Why is the dining room floor in here when the leak was in the kitchen?", topic: "method", predictedId: "q1", answer: "It's one oak floor with no break at the doorway, and it's cupped in both rooms.", quote: "It's cupped all the way through the kitchen and into the dining room, no break at the doorway", needsYou: "" },
    { ask: "Moisture logs from the dry-out", topic: "photo", predictedId: "", answer: "", quote: "", needsYou: "Get the last day's log from the dry-out company and attach it." },
  ],
  outOfBounds: "Pat asked you to speak to coverage. Leave that to the insurance company. You can tell Maria the review is still open.",
  draft: { subject: "Re: Estimate for Maria's kitchen and dining room", body: "Hi Pat,\n\nThanks for the quick look.\n\nDining room floor: it's one oak floor. It runs from the kitchen into the dining room with no break at the doorway, and it's cupped in both rooms. Stopping at the doorway would leave a line you'd see forever.\n\nMoisture logs: I'm asking the dry-out company for them and will send them over as soon as I have them.\n\nI'll let Maria know you're still reviewing. Is there anything else you need from me to move this along?\n\nBen\nExample Restoration Co." },
};
export const NUDGE = {
  adjuster: { subject: "Maria's estimate: anything you need?", body: "Hi,\n\nI sent the estimate for Maria's kitchen and dining room. Did it reach you?\n\nThe item people ask about most is the dining room floor. The oak runs through from the kitchen with no break at the doorway, so it's one floor. I'm happy to send the doorway photo on its own if that helps.\n\nBen\nExample Restoration Co.", reason: "It confirms the estimate landed and answers the likeliest question before it's asked." },
  homeowner: { subject: "Where things stand", body: "Hi Maria,\n\nA quick update. Your estimate is with your insurance company and I'm following up with them.\n\nI still have February 3 at the top of this job. Is there a good time this week to talk through moving your grandmother's hutch?\n\nBen\nExample Restoration Co.", reason: "You promised to talk about the hutch before anyone touches it, and she's watching February 3." },
};
