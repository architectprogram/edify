// Second Chair: less typing. One line somebody would say out loud, turned into a cost, a size or a budget.
// Plain word matching that runs on their own screen. Nothing in this file is ever sent to the AI, and every guess is shown so it can be fixed.
import { KEEP, called, tradeOf } from "./logic.js";
import { payKey } from "./jobcost.js";

const TRADES = [["Drywall", "drywall|sheetrock|hang(?:ing)? and tap(?:e|ing)|mud(?:ding)?|taping|texture"], ["Paint", "paint(?:ing|er|ers)?|primer"], ["Trim & carpentry", "trim|carpentry|baseboards?|casing|framing|doors?"], ["Flooring", "floor(?:s|ing)?|carpet|hardwood|lvp|vinyl plank|laminate"], ["Tile", "tile|tiling|grout"], ["Cabinets", "cabinets?|cabinetry|vanity"], ["Countertops", "counter ?tops?|counters|quartz|granite"], ["Plumbing", "plumb(?:ing|er)?"], ["Electrical", "electric(?:al|ian)?"], ["HVAC", "hvac|furnace|duct(?:s|work)?"], ["Insulation", "insulation|insulating"], ["Cleaning", "clean(?:ing|ers|up)?"], ["General", "general|dumpster|demo|demolition|permits?"]].map(([t, w]) => [t, new RegExp(`\\b(?:${w})\\b`, "i")]);
const STORES = [[/sherwin|benjamin moore|dunn.?edwards|\bppg\b/i, "Paint", "material"], [/floor ?(&|and) ?decor|lumber liquidators|ll flooring/i, "Flooring", "material"], [/ferguson/i, "Plumbing", "material"], [/tile shop|daltile|\bmsi\b/i, "Tile", "material"], [/dumpster|waste management|republic services|sunbelt|united rentals|herc rentals|\brentals?\b|permit/i, "General", "other"], [/home depot|lowe'?s|menards|84 lumber|ace hardware|\blumber\b|\bsupply\b/i, "", "material"]];
const NOTJOB = /\b(shell|exxon|mobil|chevron|bp|speedway|holiday station|kwik trip|circle k|7-?eleven|marathon petro|conoco|valero|sunoco|arco|gas|fuel|mcdonald'?s|starbucks|subway|chipotle|chick-?fil-?a|dunkin|jimmy john'?s|taco|pizza|restaurant|cafe|coffee|grill|netflix|spotify|verizon|t-?mobile|at&t|comcast|xfinity|google|microsoft|adobe|intuit|quickbooks|insurance|geico|progressive|state farm|office depot|staples|usps|fedex|ups store)\b/i;
export const guessStore = (who) => { const s = STORES.find(([re]) => re.test(who || "")); return s ? { trade: s[1], kind: s[2] } : {}; };
export const notJob = (who) => NOTJOB.test(who || "") && !STORES.some(([re]) => re.test(who));
export const tradeIn = (t) => TRADES.find(([, re]) => re.test(t || ""))?.[0] || "";
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase(), safe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "Lowe's 412 drywall". "52 hours drywall, Mike and Luis". "Ortega Tile 1,850 not paid". "Drywall's done".
// jobs: the ones it could be about. here: the job on the screen, if there is one. mine: the trades on that job.
export function tell(said, { jobs = [], here = null, stores = {}, today = new Date() } = {}) {
  let t = ` ${String(said || "").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim()} `; if (!t.trim()) return null;
  let job = here, many = [];
  if (!here) { for (const j of jobs) { const keys = [j.owner?.last || String(j.name || "").split(",")[0], j.owner?.address].filter((k) => k && k.length > 1); if (keys.some((k) => new RegExp(`\\b${safe(k)}(?:'s)?\\b`, "i").test(t))) many.push(j); } job = many.length === 1 ? many[0] : !many.length && jobs.length === 1 ? jobs[0] : null; if (job) t = t.replace(new RegExp(`\\b(?:for |on |at )?(?:the )?${safe(job.owner?.last || String(job.name || "").split(",")[0] || "\u0000")}(?:'s)?(?: job)?\\b`, "i"), " "); }
  const maybe = many.length > 1 ? many : jobs, back = /\b(return(?:ed)?|refund(?:ed)?|credit)\b/i.test(t), open = /\b(not paid(?: yet)?|unpaid|haven'?t paid(?: (?:it|them))?(?: yet)?|still owe(?: (?:it|them))?|i owe(?: them)?)\b/i.test(t);
  let at = new Date(today); const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], on = t.match(new RegExp(`\\b(?:(?:on|last) )?(yesterday|today|${days.join("|")})\\b`, "i"));
  if (on) { const d = on[1].toLowerCase(); if (d === "yesterday") at.setDate(at.getDate() - 1); else if (d !== "today") at.setDate(at.getDate() - ((at.getDay() - days.indexOf(d) + 7) % 7)); t = t.replace(on[0], " "); }
  t = t.replace(/\b(return(?:ed)?|refund(?:ed)?|credit|not paid(?: yet)?|unpaid|haven'?t paid(?: (?:it|them))?(?: yet)?|still owe(?: (?:it|them))?|i owe(?: them)?)\b/gi, " ");
  // How many hours, or how much money. A plain number counts as money unless it's part of a name or a board size.
  const crew = t.match(/\b(\d+) (?:guys|men|people|crew)\b[ ,x]*(?:for |at )?(\d+(?:\.\d+)?) ?(?:hours?|hrs?|h)\b(?: each)?/i), hrs = crew || t.match(/\b(\d+(?:\.\d+)?) ?(?:man ?)?(?:hours?|hrs?|h)\b/i); let hours = "", amount = "", cut = null;
  if (hrs) { hours = crew ? crew[1] * crew[2] : +hrs[1]; cut = hrs; }
  else { const all = [...t.matchAll(/(\$ ?)?(-?\d[\d,]*(?:\.\d{1,2})?)(k\b)?( ?(?:dollars|bucks)\b)?/gi)].filter((m) => !/[\dx#]$/i.test(t.slice(0, m.index).replace(/ $/, " ")) && !/^(?:x\d|["']|[a-wyz])/i.test(t.slice(m.index + m[0].length))), best = all.find((m) => m[1] || m[4]) || all.at(-1); if (best) { const n = parseFloat(best[2].replace(/,/g, "")) * (best[3] ? 1000 : 1); if (Math.abs(n) > 0 && Math.abs(n) < 1e7) { amount = Math.round(n * 100) / 100; cut = best; } } }
  const over = t.match(/\b(all done|finished|complete|done|wrapped up)\b/i), part = /\b(three quarters|75(?=%)|almost)/i.test(t) ? 75 : /\b(half(?:way)?\b|50(?=%))/i.test(t) ? 50 : /\b(quarter|25(?=%)|just started)/i.test(t) ? 25 : over ? 100 : 0;
  if (!cut || (part && !hours && /%/.test(t) && !/\$/.test(t))) { const trade = tradeIn(t); return part ? { type: trade ? "along" : part === 100 ? "finished" : "", trade, pct: part, job, maybe } : { type: "", job, maybe }; }
  const [pre, post] = [t.slice(0, cut.index), t.slice(cut.index + cut[0].length)], dust = (s) => s.replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, "").replace(/^(?:(?:i|we) )?(?:spent|paid|bought|at|from|to|with|by|the|was|of|and|in|on|for|a|put)\b ?/i, "").trim(), clean = (s) => { let was; do { was = s; s = dust(s); } while (s !== was); return s.replace(/ (?:at|from|to|for|on|of|was|is|spent|paid|the|by)$/i, "").trim(); };
  // The trade is what's left on its own, or after "for" or "on". "Ortega Tile" stays a name.
  let trade = "", names = []; for (const bit of [pre, post]) for (const piece of bit.split(/\b(?:for|on)\b|,/i)) { let s = clean(piece); if (!s) continue; const k = tradeIn(s), hit = k && TRADES.find(([x]) => x === k)[1].exec(s)[0]; if (k && !trade && same(s, hit)) { trade = k; continue; } if (k && !trade && bit === post && s.toLowerCase().startsWith(hit.toLowerCase() + " ") && hours) { trade = k; s = clean(s.slice(hit.length)); } else if (k && !trade && names.length === 0 && bit === post && clean(pre) && s.toLowerCase().endsWith(hit.toLowerCase())) { trade = k; s = ""; } if (s) names.push(s); }
  const who = (names.sort((a, b) => 0)[0] || "").slice(0, 60), mem = stores[payKey(who)] || {}, known = guessStore(who), named = tradeIn(who);
  const kind = hours ? "labor" : mem.kind || known.kind || (/\b(subs?|subcontractor)\b/i.test(t) || named || /\b(llc|inc|contracting|services?|brothers|bros|sons)\b/i.test(who) ? "sub" : /\bpermit|dumpster|rental\b/i.test(t) ? "other" : "material");
  return { type: "cost", job, maybe, cost: { kind, who: who.replace(/^\w/, (c) => c.toUpperCase()), trade: trade || mem.trade || known.trade || named || "", hours, amount: back && amount ? -Math.abs(amount) : amount, open, at: `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}` } };
}

// ---------- one room's size fills in every item it can ----------
export function room(v) { const n = (String(v ?? "").toLowerCase().replace(/(\d+)\s*(?:'|feet|foot|ft)\s*(\d+)\s*(?:"|(?:inches|inch|in)\b)/g, (_, f, i) => String(Math.round((+f + i / 12) * 100) / 100)).match(/\d+(?:\.\d+)?/g) || []).map(Number); if (n.length < 2 || n.length > 3 || n[0] > 200 || n[1] > 200 || (n[2] && (n[2] < 6 || n[2] > 30))) return null; return { l: n[0], w: n[1], h: n[2] || 8 }; }
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
// Only what a whole room's size can answer. Anything that covers part of a room is left for them.
export function sizeFrom(x, d) {
  const t = String(x.item || "").toLowerCase(), all = `${t} ${String(x.quote || "").toLowerCase()}`, r1 = (n) => Math.round(n * 10) / 10, around = r1(2 * (d.l + d.w));
  if (x.qty !== "" || /\b(one|north|south|east|west|sink|back|exterior|outside|single|end) wall\b|\bpatch|\brepair|\bhalf the\b|\bpart of\b|\bcabinet|\bcounter|\bbacksplash|\btoe ?kick|\bdoor|\bwindow|\bcloset|\btub|\bshower|\bstair|\boutlet|\bwall cavit|\binsulat|\bbehind\b/.test(all)) return null;
  const put = (qty, how, unit) => (!x.unit || x.unit === unit ? { qty: r1(qty), how, unit } : null);
  if (/\bbaseboard|\bbase shoe|\bshoe mold|\bquarter round|\bcrown\b/.test(t)) return put(around, `2 x ${r1(d.l + d.w)}`, "LF");
  if (/\bceiling/.test(t) && !/\bwalls?\b/.test(t)) return put(d.l * d.w, `${d.l} x ${d.w}`, "SF");
  if (/\bfloor|\bhardwood|\boak\b|\bcarpet|\bvinyl plank|\blaminate|\bunderlay|\bsubfloor/.test(t) && !/\bwalls?\b/.test(t)) return put(d.l * d.w, `${d.l} x ${d.w}`, "SF");
  const low = t.match(/\b(?:bottom|lower|up)\s+(\d+(?:\.\d+)?|one|two|three|four|five|six)\s*(?:feet|foot|ft|')/); if (low && /drywall|sheetrock|wall/.test(t)) { const n = WORDS[low[1]] || +low[1]; return n < d.h ? put(around * n, `${around} x ${n}`, "SF") : null; }
  if (/\bwalls\b/.test(t) && !/texture/.test(t)) return put(around * d.h, `${around} x ${d.h}`, "SF");
  return null;
}
export const fillRoom = (items, d) => Object.fromEntries(items.map((x) => [x.id, sizeFrom(x, d)]).filter(([, v]) => v));

// ---------- the budget, off a list of totals they paste ----------
// It keeps one labor and one material number for each trade. The words they pasted aren't kept anywhere.
const RECAP = [["Insulation", /insulat/i], ["Drywall", /drywall|sheetrock|acoustical/i], ["Paint", /paint/i], ["Tile", /\btile/i], ["Flooring", /floor|carpet|vinyl/i], ["Cabinets", /cabinet/i], ["Countertops", /counter ?top|marble|quartz|granite/i], ["Plumbing", /plumb/i], ["Electrical", /electric|light fixture/i], ["HVAC", /hvac|heat|vent|air cond/i], ["Trim & carpentry", /trim|finish carp|framing|rough carp|\bdoors?\b|window|carpentry|mill ?work/i], ["Cleaning", /clean/i], ["General", /general|demo|content|haul|debris|permit|fees|protect|equipment|labor only|temporary|misc/i]];
// Two payers in one paste: a line that says "Change order" starts the homeowner's part, and "Insurance" goes back. A credit is a line that says so, or a minus inside the change order.
export function recap(text, share = () => 0.5, mine = false) {
  const rows = {}, home = {}, lost = [], halved = new Set(); let head = null, own = mine, saw = mine;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue; const back = line.match(/(?:^|\s)(?:-\$?|\$-|\(\$?)(\d[\d,]*(?:\.\d+)?)\)?(?=\s|$)/), nums = back ? [+back[1].replace(/,/g, "")] : [...line.replace(/\d+(?:\.\d+)?\s*%/g, " ").matchAll(/(?:^|[\s$])(\d[\d,]*(?:\.\d+)?)(?=\s|$)/g)].map((m) => +m[1].replace(/,/g, "")), name = line.replace(/[\d$,.%]+/g, " ").replace(/\s+/g, " ").trim();
    const t = RECAP.find(([, re]) => re.test(name))?.[0], tot = /\b(sub)?total\b/i.test(name), who = tot || t ? "" : /change ?order|home ?owner|out of pocket|upgrade/i.test(name) ? "own" : /insurance|carrier/i.test(name) ? "ins" : "";
    if (who) { own = who === "own"; saw ||= own; head = null; continue; }
    if (!nums.length) { if (/labor/i.test(line) && /material/i.test(line)) head = line.toLowerCase().indexOf("labor") < line.toLowerCase().indexOf("material") ? 0 : 1; continue; }
    if (!name || /\b(sub)?total\b|overhead|\bprofit|o ?& ?p\b|\btax\b|deductible|depreciation|\bnet\b|\bacv\b|\brcv\b|grand/i.test(name)) continue;
    if (!t) { lost.push(name.toLowerCase()); continue; }
    const two = nums.length === 2 || (nums.length === 3 && Math.abs(nums[0] + nums[1] - nums[2]) < 1.5), credit = /\bcredit/i.test(name) || (back && own);
    if (back && !credit) { lost.push(name.toLowerCase()); continue; }
    if (credit) { saw = true; (home[t] ||= { labor: 0, material: 0, credit: 0 }).credit += two ? nums[0] + nums[1] : nums.at(-1); continue; }
    const r = own ? (home[t] ||= { labor: 0, material: 0, credit: 0 }) : (rows[t] ||= { labor: 0, material: 0 });
    if (two) { r.labor += nums[head === 1 ? 1 : 0]; r.material += nums[head === 1 ? 0 : 1]; } else { const s = share(t), n = nums.at(-1); r.labor += n * (s ?? 0.5); r.material += n * (1 - (s ?? 0.5)); halved.add(t); }
  }
  for (const r of [...Object.values(rows), ...Object.values(home)]) for (const k of Object.keys(r)) r[k] = Math.round(r[k]);
  return { rows, home: saw ? home : null, lost: [...new Set(lost)], split: [...halved] };
}
// How they've split a trade before, off their own budgets. Null until there's one to go by.
export function splitOf(jobs) { const at = {}; for (const j of jobs) for (const [t, r] of Object.entries(j.budget?.rows || {})) { const l = +r.labor || 0, m = +r.material || 0; if (!r.sub && l + m > 0) { (at[t] ||= [0, 0])[0] += l; at[t][1] += l + m; } } return (t) => (at[t] ? at[t][0] / at[t][1] : null); }

// ---------- who and where, off one line ----------
export function whoFrom(v) {
  const t = String(v || "").replace(/\s+/g, " ").trim(), i = t.search(/(?:^|[\s,])\d+[\w-]*\s+\S/), name = (i < 0 ? t : t.slice(0, i)).replace(/[\s,]+$/, ""), address = i < 0 ? "" : t.slice(i).replace(/^[\s,]+/, "");
  if (name.includes(",")) { const [last, ...rest] = name.split(","); return { last: last.trim(), first: rest.join(",").trim(), address }; }
  const w = name.split(" ").filter(Boolean); if (w.length < 2) return { last: w[0] || "", first: "", address };
  let k = w.length - 1; while (k > 1 && /^(van|von|der|den|de|la|del|di|da|st\.?|le)$/i.test(w[k - 1])) k--; return { last: w.slice(k).join(" "), first: w.slice(0, k).join(" "), address };
}
export const whoLine = (o) => [called(o), o?.address].filter(Boolean).join(", ");

// ---------- things already said on the walk ----------
// The recorder's last time stamp is how long they were there.
export function walkMinutes(text) { const s = [...String(text || "").matchAll(/(?:^|[[(\s])(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)(?=[\])\s,.-]|$)/gm)].map((m) => (+m[1] || 0) * 60 + +m[2] + m[3] / 60); if (s.length < 5) return ""; const top = Math.round(s.at(-1)); return top >= 5 && top <= 300 && s.at(-1) >= Math.max(...s) - 0.1 ? top : ""; }
export function saidDeductible(text) { const t = String(text || ""), m = t.match(/deductible(?:'s| is| was| of|,)?(?: (?:only|about|like|a|just))* \$?(\d[\d,]*)(k| thousand| hundred)?\b/i) || t.match(/\$?(\d[\d,]*)(k| thousand| hundred)?(?: dollars?)? deductible/i); if (!m) return ""; const n = +m[1].replace(/,/g, "") * (/k|thousand/i.test(m[2] || "") ? 1000 : m[2] ? 100 : 1); return n >= 100 && n <= 100000 ? n : ""; }
export const guessTrade = (what) => tradeIn(what) || (/\boutlet|\bswitch|\blight/i.test(what) ? "Electrical" : /\bfaucet|\bsink|\btoilet|\bpipe/i.test(what) ? "Plumbing" : /\bceiling|\bwall/i.test(what) ? "Drywall" : "");

// A charge on the card that somebody already logged by hand. Same store, same money, within five days, and each cost answers for one charge.
export function logged(rows, jobs) {
  const first = (w) => payKey(w).split(" ")[0], open = jobs.flatMap((j) => (j.costs || []).filter((c) => !c.src && c.kind !== "labor" && c.who).map((c) => ({ ...c })));
  return rows.filter((x) => { const i = open.findIndex((c) => Math.abs(c.amount - x.amount) < 0.005 && first(c.who) === first(x.who) && Math.abs(Date.parse(c.at) - Date.parse(x.at)) <= 5 * 864e5); if (i < 0) return false; open.splice(i, 1); return true; }).map((x) => x.id);
}

// "Range is a downdraft, 850 supplement" or "credit the tub 1,338". Something to bill later, off one line. A credit goes in as money back.
export function laterFrom(v, from = "homeowner") {
  const t = String(v || "").replace(/\s+/g, " ").trim(), all = [...t.matchAll(/(?:^|\s)(-?)\$?(\d[\d,]*(?:\.\d{1,2})?)(k)?(?=[\s,.;]|$)(?!\s*(?:sf|lf|sq|ft|feet|foot|inch|in|x|hours?|hrs?|days?|ea|doors?|windows?|outlets?|rooms?)\b)/gi)]; if (!all.length) return null;
  const m = all.find((x) => /\$/.test(x[0])) || all.at(-1), n = +m[2].replace(/,/g, "") * (m[3] ? 1000 : 1); if (!(n > 0)) return null;
  const who = /\bsupplement|\binsurance|\badjuster|\bcarrier/i.test(t) ? "insurance" : /\bhome ?owner|\bchange order|\bowner pays/i.test(t) ? "homeowner" : from, less = m[1] || /\bcredit/i.test(t) ? -1 : 1;
  const what = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).replace(/\b(?:as an? |for an? |on the |on an? |in an? )?(?:supplement|change order)\b/gi, " ").replace(/[\s,]+(?:(?:to|for|from) )?(?:the )?(?:home ?owner|insurance)$/i, "").replace(/[\s,]+(?:(?:to|for|from) )?(?:the )?(?:home ?owner|insurance)(?=[\s.,;]*$)/i, "").replace(/\s+([,.;])/g, "$1").replace(/\s+/g, " ").replace(/^[\s,.;-]+|[\s,;-]+$/g, "").replace(/\b(?:for|at|about)$/i, "").trim();
  return what ? { what: what[0].toUpperCase() + what.slice(1), price: n * less, from: who } : null;
}
