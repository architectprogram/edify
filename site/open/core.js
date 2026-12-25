// EDIFY Open Wall: the rules. Pure functions, shared by the server, the live pages and the demo.
// A rebuild opens walls, floors and ceilings the insurer pays to close. Some work is far cheaper while they're open.
// This picks that work, room by room, for the homeowner to buy with their own money, apart from the claim.

export const FEE_PCT = 10;       // EDIFY's share of upgrade money the contractor has actually collected
export const MENU_MAX = 6;       // more choices than this is a catalog, not a menu
export const CANCEL_DAYS = 3;    // business days a homeowner can change their mind after signing
export const SHARE_MIN = { companies: 3, shown: 30 }; // before members see how often homeowners pick an item

export const ROOMS = { kitchen: "Kitchen", bath: "Bathroom", basement: "Basement", bedroom: "Bedroom", living: "Living area", laundry: "Laundry" };
export const OPENED = { wall: "Walls", ceiling: "Ceiling", floor: "Floor", cabinets: "Cabinets out", tile: "Tile or tub", plumbing: "Plumbing", visit: "Just a visit" };
export const WISHES = { storage: "More storage", light: "Better light", quiet: "Less noise", warm: "Warmer", easy: "Easier to clean", safe: "Safer to get around", again: "Never again", looks: "A nicer look" };

// price = what the homeowner pays, cost = what it costs the contractor. Both are placeholders until the shop sets its own.
// swap: the claim already pays for the standard version, so the homeowner pays only the difference.
// claim: building code or the damage itself could make this the insurer's bill. It has to be ruled out before it can be sold.
const I = (id, name, why, opened, part, unit, price, cost, wishes, o = {}) => ({ id, name, why, opened, part, unit, price, cost, wishes, ...o });
export const CATALOG = [
  I("shutoff", "Automatic water shutoff", "It senses a leak and closes the main by itself.", ["plumbing", "wall", "cabinets"], "plumbing", "each", 1450, 820, ["again"], { once: true }),
  I("leak-alarms", "Leak alarms", "Small sensors under the sink and behind the toilet that text your phone.", ["plumbing", "cabinets", "visit"], "plumbing", "each", 260, 130, ["again"], { once: true }),
  I("under-cabinet", "Lights under the cabinets", "The wire goes in the open wall now. Later it means cutting new drywall.", ["wall", "cabinets"], "electric", "room", 980, 540, ["light", "looks"], { rooms: ["kitchen", "laundry"] }),
  I("recessed", "Recessed ceiling lights", "The ceiling is open, so there's no patching and repainting to do twice.", ["ceiling"], "ceiling", "each", 245, 135, ["light", "looks"], { qty: 4 }),
  I("outlets", "Extra outlets", "Pick the spots while the studs are showing.", ["wall"], "electric", "each", 210, 115, ["storage", "looks"], { qty: 2, claim: true }),
  I("quiet-wall", "Sound insulation", "It has to go in before the drywall goes up.", ["wall", "ceiling"], "wall", "room", 620, 330, ["quiet"], { rooms: ["bedroom", "bath", "basement", "living", "laundry"] }),
  I("warm-wall", "Better wall insulation", "More than was there before, on the outside walls.", ["wall"], "wall", "room", 780, 420, ["warm"], { claim: true }),
  I("grab-blocking", "Blocking for grab bars", "Solid wood inside the wall, so a bar can go up any time and hold.", ["wall", "tile"], "wall", "room", 290, 140, ["safe"], { rooms: ["bath"] }),
  I("curbless", "Walk-in shower, no curb", "The floor is already open, and that's the hard part.", ["tile", "floor"], "floor", "each", 3900, 2350, ["safe", "looks", "easy"], { rooms: ["bath"], swap: true }),
  I("shower-valve", "Better shower valve and head", "The valve lives in the wall. This is the time to change it.", ["tile", "plumbing"], "plumbing", "each", 690, 390, ["looks"], { rooms: ["bath"], swap: true }),
  I("niche", "Built-in shower shelf", "Framed between the studs before the tile goes on.", ["tile"], "wall", "each", 480, 260, ["storage", "looks"], { rooms: ["bath"] }),
  I("warm-floor", "Heated floor", "A thin mat under the new tile. It can't be added later without pulling the tile.", ["floor", "tile"], "floor", "room", 1650, 960, ["warm"], { rooms: ["bath", "kitchen", "laundry", "basement"] }),
  I("floor-up", "Step up the flooring", "Your claim pays for flooring like you had. You pay the difference.", ["floor"], "floor", "sq ft", 6, 3.6, ["looks", "easy"], { qty: 200, swap: true }),
  I("floor-through", "Carry the floor into the next room", "Same crew, same day, and no seam at the doorway.", ["floor"], "floor", "sq ft", 13, 7.8, ["looks"], { qty: 150 }),
  I("counter-up", "Step up the countertop", "Your claim pays for a top like you had. You pay the difference.", ["cabinets"], "cabinets", "sq ft", 48, 30, ["looks", "easy"], { rooms: ["kitchen", "bath"], qty: 40, swap: true }),
  I("drawers", "Pull-out shelves and deep drawers", "Ordered with the new cabinets instead of added on.", ["cabinets"], "cabinets", "each", 320, 185, ["storage"], { rooms: ["kitchen", "laundry", "bath"], qty: 3 }),
  I("taller", "Cabinets to the ceiling", "No dusty gap, and another shelf all the way around.", ["cabinets"], "cabinets", "room", 2400, 1450, ["storage", "looks"], { rooms: ["kitchen"], swap: true }),
  I("sump-backup", "Battery backup for the sump pump", "Pumps quit when the power does.", ["plumbing", "floor", "wall"], "plumbing", "each", 1150, 660, ["again"], { rooms: ["basement"], once: true }),
  I("paint-next", "Paint the next room too", "The painters are already here and set up.", ["wall", "ceiling"], "wall", "room", 850, 480, ["looks"]),
  I("honey-do", "Two hours on your fix-it list", "Doors that stick, a loose rail, that one shelf.", ["visit", "wall", "floor"], "visit", "visit", 290, 150, ["easy", "safe"], { once: true }),
  I("grab-bars", "Grab bars", "Fastened into framing, not just drywall.", ["visit", "tile"], "wall", "each", 185, 85, ["safe"], { rooms: ["bath"], qty: 2 }),
  I("faucet", "New faucet", "A half-hour job while the tools are out.", ["visit", "cabinets"], "plumbing", "each", 340, 190, ["looks"], { rooms: ["kitchen", "bath", "laundry"], swap: true }),
];
export const ITEM = Object.fromEntries(CATALOG.map((i) => [i.id, i]));

const clean = (n, d) => (Number.isFinite(+n) && +n >= 0 && n !== "" && n !== null ? +n : d);
export const priceOf = (id, prices = {}) => ({ price: clean(prices[id]?.price, ITEM[id].price), cost: clean(prices[id]?.cost, ITEM[id].cost), on: prices[id]?.on !== false, own: prices[id]?.price !== undefined });

// The best few for this job: what the homeowner said they wanted first, then what other homeowners picked, then how much opening it avoids.
// An item nobody has answered on yet counts as 20%, so new ideas still get shown.
export function suggest({ rooms = [], wishes = [] }, prices = {}, rates = {}) {
  const out = [];
  for (const r of rooms) for (const i of CATALOG) {
    const hit = i.opened.filter((o) => (r.opened || []).includes(o)).length;
    if (!hit || (i.rooms && !i.rooms.includes(r.type)) || !priceOf(i.id, prices).on) continue;
    if (i.once && out.some((x) => x.item === i.id)) continue;
    const wish = i.wishes.filter((w) => wishes.includes(w)).length;
    out.push({ item: i.id, room: r.id, qty: i.qty || 1, ...pick(priceOf(i.id, prices)), wish: wish > 0, score: wish * 10 + (rates[`${i.id}.${r.type}`]?.pct ?? rates[i.id]?.pct ?? 20) / 10 + hit + (i.opened.includes("visit") && !r.opened.includes("visit") ? -2 : 0) });
  }
  // One line per item first, so six choices aren't the same thing in six rooms.
  out.sort((a, b) => b.score - a.score);
  const first = out.filter((x, n) => out.findIndex((y) => y.item === x.item) === n), rest = out.filter((x) => !first.includes(x));
  return [...first, ...rest].slice(0, MENU_MAX).map(({ score, ...x }, n) => ({ id: `l${n + 1}`, ...x, cleared: !ITEM[x.item].claim }));
}
const pick = ({ price, cost }) => ({ price, cost });

export const lineTotal = (l) => Math.round(l.price * l.qty);
export const total = (lines) => lines.reduce((s, l) => s + lineTotal(l), 0);
export const costOf = (lines) => lines.reduce((s, l) => s + Math.round(l.cost * l.qty), 0);
export const feeOn = (dollars) => Math.round(dollars * FEE_PCT) / 100;

// What must be true before a menu can go to a homeowner. Order matters: the claim always comes first.
export function blocks(job) {
  const b = [];
  if (!job.approved) b.push("Wait until the claim is approved and the job is signed");
  if (!job.lines?.length) b.push("Put at least one choice on the menu");
  const open = (job.lines || []).filter((l) => !l.cleared);
  if (open.length) b.push(`Rule out the claim for ${open.map((l) => ITEM[l.item].name.toLowerCase()).join(" and ")}`);
  return b;
}
export const stateOf = (j) => (j.cancelledAt ? "cancelled" : j.collected ? "collected" : j.signedAt ? "signed" : j.choice?.none ? "passed" : j.choice ? "picked" : j.sentAt ? "sent" : "draft");

const month = (iso) => iso.slice(0, 7);
// What one company's menus have done. Only money recorded as collected counts, less anything given back.
export function results(jobs, now) {
  const sent = jobs.filter((j) => j.sentAt), answered = sent.filter((j) => j.choice), bought = jobs.filter((j) => j.signedAt && !j.cancelledAt);
  const collected = jobs.reduce((s, j) => s + (j.collected || 0), 0), cost = bought.filter((j) => j.collected).reduce((s, j) => s + (j.costSigned || 0) * Math.min(1, j.collected / (j.signed || j.collected)), 0);
  // Fees follow the money: each month counts what came in during it, less what was given back.
  const thisMonth = jobs.reduce((s, j) => s + (j.log || []).reduce((m, x, n) => m + (month(x.at) === month(new Date(now).toISOString()) ? x.amount - (j.log[n - 1]?.amount || 0) : 0), 0), 0);
  return { sent: sent.length, answered: answered.length, bought: bought.length, buyPct: sent.length ? Math.round((bought.length / sent.length) * 100) : null, signed: bought.reduce((s, j) => s + (j.signed || 0), 0), average: bought.length ? Math.round(bought.reduce((s, j) => s + j.signed, 0) / bought.length) : null,
    collected, fee: feeOn(collected), kept: Math.round(collected - cost - feeOn(collected)), thisMonth, feeThisMonth: feeOn(thisMonth) };
}
// EDIFY's memory: how often homeowners pick each item, overall and in each kind of room ("niche", "niche.bath").
// It decides what goes on the next menu, so every answered menu makes the next one better. Counts only, never prices.
export function pickRates(all) {
  const t = {};
  for (const [c, jobs] of all) for (const j of jobs) if (j.choice) for (const l of j.lines) for (const key of [l.item, `${l.item}.${j.rooms.find((r) => r.id === l.room)?.type}`]) { const x = (t[key] ||= { shown: 0, picked: 0, who: new Set() }); x.shown++; x.who.add(c); if (j.choice.picks.includes(l.id)) x.picked++; }
  return Object.fromEntries(Object.entries(t).map(([id, x]) => [id, { shown: x.shown, picked: x.picked, companies: x.who.size, pct: Math.round((x.picked / x.shown) * 100), enough: x.who.size >= SHARE_MIN.companies && x.shown >= SHARE_MIN.shown }]));
}
// The owner's own numbers in, a year of upgrades out.
export function shopMath({ jobs, buyPct, average, marginPct }) {
  const sold = (jobs * 12 * buyPct) / 100, sales = sold * average, gross = (sales * marginPct) / 100, fee = (sales * FEE_PCT) / 100;
  return { sold: Math.round(sold), sales: Math.round(sales), gross: Math.round(gross), fee: Math.round(fee), kept: Math.round(gross - fee), feeMonth: Math.round(fee / 12) };
}
export const usd = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: Number.isInteger(n) ? 0 : 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
