// Second Chair: reads a final scope PDF, the kind that comes out of an estimating program. Runs on the person's own computer, with plain rules.
// Nothing in this file calls the AI, and brief() in memory.mjs never carries what it finds. Every total it can check, it checks against the PDF's own.
import { KEEP } from "./logic.js";

const NUM = /^\(?-?\$?[\d,]*\.\d{2}\)?-?$/, numOf = (s) => { const n = +String(s).replace(/[^\d.]/g, ""); return /^\(|-/.test(s) || /-$/.test(s) ? -n : n; };
const UNIT = "EA|SF|LF|SY|CY|CF|SQ|HR|DA|WK|MO|GL|RM|BX|RL|LB|BF|MI|MBF|CT|PR|KW|TN|ST", QTY = new RegExp(`^(-?[\\d,]+\\.\\d{2})\\s*(${UNIT})\\b`);
const cents = (n) => Math.round(n * 100) / 100, near = (a, b, by = 0.05) => Math.abs(a - b) <= by;

// The words on each page, put back into the rows a person sees. cells: { s, x, r (right edge) }.
export function rowsIn(items) {
  const rows = []; for (const i of [...items].filter((x) => x.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) { const last = rows.at(-1); if (last && last.y - i.y < 2.5) last.cells.push(i); else rows.push({ y: i.y, cells: [i] }); }
  for (const r of rows) r.cells = r.cells.map((c) => ({ s: c.s.replace(/\s+/g, " ").trim(), x: c.x, r: c.x + c.w })).sort((a, b) => a.x - b.x); return rows;
}
const colOf = (cols, c) => cols.reduce((a, b) => (Math.abs(b.r - c.r) < Math.abs(a.r - c.r) ? b : a));

// pages: one list of { s, x, y, w } for each page. Gives back { type: "scope" }, { type: "parts" } (labor and material behind each line), or null.
export function readScope(pages) {
  const all = pages.map(rowsIn), text = (r) => r.cells.map((c) => c.s).join(" ");
  if (all.some((p) => p.some((r) => /\bLBR\. RATE\b/.test(text(r))))) return readParts(all, text);
  const lines = [], checks = []; let open = [], sums = {}, line = null, said = null, name = "";
  for (const rows of all) {
    let cols = null, y = 0, last = "";
    for (const r of rows) {
      const t = text(r), up = r.cells.map((c) => c.s.toUpperCase());
      if (up[0] === "DESCRIPTION" && up.some((c) => /^(QTY|QUANTITY)$/.test(c)) && up.some((c) => /^(TOTAL|RCV)$/.test(c))) { cols = r.cells.map((c) => ({ k: c.s.toUpperCase(), x: c.x, r: c.r })); y = r.y; last = ""; continue; }
      const tot = t.match(/^(Line Item )?Totals?:\s*(.*)$/i);
      if (tot) {
        const nums = r.cells.filter((c) => NUM.test(c.s)), label = r.cells[0].s.replace(/^(Line Item )?Totals?:\s*/i, "").replace(/^Labor Minimums Applied$/i, "Labor minimums") || r.cells.find((c, i) => i && !NUM.test(c.s))?.s || "", where = cols && nums.length ? nums.find((c) => /^(TOTAL|RCV)$/.test(colOf(cols, c).k)) : null, n = where || nums.at(-1);
        if (!n) continue; const v = numOf(n.s);
        if (tot[1]) { said = v; name = label; continue; }
        if (open.length) { for (const l of open) l.room = label; checks.push({ room: label, said: v, got: cents(open.reduce((a, l) => a + l.total, 0)) }); open = []; }
        else for (const l of lines) l.level ||= label;
        cols = null; line = null; continue;
      }
      if (!cols) { const n = r.cells.at(-1), k = [[/^Replacement Cost Value/i, "rcv"], [/^Overhead\b/i, "overhead"], [/^Profit\b/i, "profit"], [/^Less Deductible/i, "deductible"], [/^Less (Recoverable )?Depreciation/i, "held"]].find(([re]) => re.test(t)); if (k && r.cells.length > 1 && NUM.test(n.s)) sums[k[1]] = cents((sums[k[1]] || 0) + Math.abs(numOf(n.s))); continue; }
      if (/\bPage:\s*\d+$/.test(t)) continue;
      const left = r.cells.filter((c) => c.x < cols[1].x - 60 || (c === r.cells[0] && !QTY.test(c.s))), start = left[0]?.s.match(/^(\d{1,4})[a-z]?\.\s+(.*)$/i), q = r.cells.find((c) => QTY.test(c.s)), step = y - r.y; y = r.y;
      if (start && q) {
        const at = {}; for (const c of r.cells) if (c !== q && NUM.test(c.s)) at[colOf(cols.slice(1), c).k] = numOf(c.s); const m = q.s.match(QTY), total = at.RCV ?? at.TOTAL; if (total === undefined) continue;
        line = { n: +start[1], room: "", what: start[2], qty: numOf(m[1]), unit: m[2], total, tax: at.TAX || 0, op: at["O&P"] || 0, note: "" }; line.base = cents(total - line.tax - line.op); lines.push(line); open.push(line); last = "what"; continue;
      }
      if (!line || !left.length || r.cells.some((c) => NUM.test(c.s))) continue;
      if (last && step < 12.5 && !/^\*\*/.test(t)) line[last] += " " + t; else if (/[a-z]/.test(t)) { line.note = [line.note, t].filter(Boolean).join(" "); last = "note"; } else last = "";
    }
  }
  if (!lines.length) return null;
  const twin = new Set(lines.map((l) => l.room).filter((x, i, a) => lines.some((l, k) => l.room === x && l.level !== lines[i].level)));
  // The file is often named for the homeowner, so it never becomes a room.
  for (const l of lines) { if (!l.room || l.room === name) l.room = "Whole job"; else if (twin.has(l.room) && l.level && l.level !== l.room && l.level !== name) l.room = `${l.room}, ${l.level.toLowerCase()}`; delete l.level; l.note = l.note.replace(/\*\*\s*/g, " ").replace(/\s+/g, " ").trim(); l.trade = tradeFor(l.what, l.note); }
  const got = cents(lines.reduce((a, l) => a + l.total, 0)), tax = cents(lines.reduce((a, l) => a + l.tax, 0)), plus = lines.filter((l) => l.base > 0), op = plus.reduce((a, l) => a + l.op, 0), under = plus.reduce((a, l) => a + l.base, 0), later = !op && sums.overhead ? sums.overhead + (sums.profit || 0) : 0, want = said ?? (sums.rcv ? cents(sums.rcv - later) : null);
  return { type: "scope", lines, got, said: want, ok: want !== null && near(got, want, 0.05) && checks.every((c) => near(c.said, c.got)), off: checks.filter((c) => !near(c.said, c.got)), rate: under ? ((op || later) / under) * 100 : 0, tax, price: cents(sums.rcv || got + later), deductible: sums.deductible || 0, held: sums.held || 0 };
}
// A line that takes out and puts back shows up in two parts, 51a and 51b, so they get added up.
// The report with the labor and material behind each line. It fills in the split the final scope doesn't show.
function readParts(all, text) {
  const parts = {}; let cur = 0, cols = null;
  for (const rows of all) for (const r of rows) {
    const t = text(r), s = r.cells[0].s.match(/^(\d{1,4})[a-z]?\.\s+\S/i); if (/^LABOR$/.test(r.cells[0].s)) { cols = r.cells.map((c) => ({ k: c.s, r: c.r })); continue; } if (/^(Line Item )?Totals?:/i.test(t)) { cur = 0; continue; }
    if (s) { cur = +s[1]; continue; } if (!cur || !cols || r.cells.some((c) => QTY.test(c.s)) || !r.cells.every((c) => NUM.test(c.s))) continue;
    const at = {}; for (const c of r.cells) at[colOf(cols, c).k] = numOf(c.s); const p = (parts[cur] ||= { material: 0, hard: 0 }); p.material = cents(p.material + (at.MATERIAL || 0) + (at.EQUIPMENT || 0)); p.hard = cents(p.hard + (at["TOT. HARD"] || 0));
  }
  return Object.keys(parts).length ? { type: "parts", parts } : null;
}

// ---------- which trade a line belongs to ----------
// First match wins, so the order matters: what's being done beats what it's done to.
const RULES = [
  ["Cleaning", /\bclean(ing|ed)?\b(?! ?-? ?up of)|\bdeodor|\bodor|\bhepa\b|\bsoot/], ["General", /\bdumpster|\bhaul|\bdebris\b|\bpermit|\btaxes, insurance|\btest fee|\bdelivery|\bcontainer|\bcontents?\b|\bprotect|\bfloor protection|\bdust control|\btemporary|\bscaffold|\bsupervis|\bproject manag|\bextract|\bdehumid|\bair mover|\bair fan|\bappliance(?! water)|\brefrigerator|\brange\b|\bdishwasher|\bmicrowave|\bwasher|\bdryer\b/],
  ["Insulation", /\binsulat|\bbatt\b|\bvapor barrier/], ["Drywall", /\bdrywall.*(patch|hung|tape)|\bhung, taped/], ["Paint", /\bpaint|\bprime|\bseal the|\bseal\/|\bstain (?:&|and) finish (?!wood floor|.*floor)|\bcaulk|\bwallpaper|\bmask\b|\bmasking/],
  ["Tile", /\btile\b(?!.*vinyl)|\bgrout|\bmortar bed|\bcement board|\bbacker ?board|\bceramic|\bporcelain/], ["Countertops", /\bcounter ?top|\bquartz|\bgranite|\bback ?splash/], ["Cabinets", /\bcabinet|\bvanity\b(?!.*(top|light))|\bmedicine/],
  ["Plumbing", /\bplumb|\bwater line|\btoilet|\bsink\b|\bfaucet|\btub\b|\bbathtub|\bshower|\bwater heater|\bsupply line|\bp-trap|\bdrain\b|\bpipe|\bgarbage disposal|\bangle stop/], ["HVAC", /\bhvac|\bheat, vent|\bduct|\bregister\b|\bfurnace|\bair condition|\bbath(room)? (vent|fan|ventilation)|\bventilation fan|\bexhaust fan|\bventing|\brange hood|\bradiator|\bbaseboard heat|\bthermostat/],
  ["Electrical", /\belectric|\boutlet|\bswitch|\blight|\bwir(e|ing)\b|\brewire|\bceiling fan|\bfixture|\bsmoke detector|\bcircuit|\bbreaker/], ["Trim & carpentry", /\bbaseboard|\bbase shoe|\bcasing|\btrim\b|\bcrown|\bdoor|\bwindow|\bmo(u)?lding|\bshelv|\bcloset rod|\bstair|\bhandrail|\bbaluster|\bfram(e|ing)|\bstud\b|\bjoist|\bfurring|\bsheathing(?!.*floor)|\bcarpent|\bmantel|\bpaneling|\btowel bar|\bmirror|\bbath accessor|\bchair rail|\blumber|\bglass\b|\breglaze/],
  ["Flooring", /\bfloor|\bcarpet|\bvinyl|\blaminate|\bhardwood|\bunderlay|\bsubfloor|\bsand, stain|\bsanding/], ["Drywall", /\bdrywall|\bfill holes|\bsheetrock|\bgypsum|\bplaster|\btexture|\bcorner bead|\bacoustic|\bblueboard|\blath\b/],
];
export function tradeFor(what, note = "") {
  const t = String(what).toLowerCase().replace(/\bready for (?:paint|texture)\b/, ""), hit = (s) => RULES.find(([, re]) => re.test(s))?.[0], bid = /\bbid item\b|\blabor min/.test(t), own = hit(t.replace(/\(bid item\)/, ""));
  return own && Object.hasOwn(KEEP, own) ? own : (bid && hit(String(note).toLowerCase())) || "General";
}

// ---------- which lines are the change order ----------
// "167 on", "167-203, 210" or a plain list of line numbers.
export function picks(v, lines) {
  const out = new Set(), t = String(v || "").toLowerCase().trim(); if (!t) return out;
  for (const p of t.split(/\s*(?:,|;|\band\b(?! up))\s*/).filter(Boolean)) { const m = p.match(/^#?(\d{1,4})\s*(?:(-|to|through|thru)\s*#?(\d{1,4})|(on|\+|and up|and on|up|and after|onward))?$/); if (!m) return null; const a = +m[1], b = m[3] ? +m[3] : m[4] ? 1e4 : a; for (const l of lines) if (l.n >= a && l.n <= b) out.add(l.n); }
  return out;
}
export const pickText = (lines) => { const own = lines.filter((l) => l.own).map((l) => l.n).sort((a, b) => a - b), all = lines.map((l) => l.n).sort((a, b) => a - b); if (!own.length) return ""; const out = []; let from = own[0], prev = own[0]; const put = () => out.push(from === prev ? `${from}` : prev === all.at(-1) ? `${from} on` : `${from}-${prev}`); for (const n of own.slice(1)) { if (all.indexOf(n) === all.indexOf(prev) + 1) prev = n; else { put(); from = prev = n; } } put(); return out.join(", "); };

// ---------- from the approved scope to a budget ----------
// Each trade's line totals, without tax or overhead and profit. split(trade) is how they've divided labor and material before, for lines with nothing better to go by.
export function budgetFrom(final, split = () => null) {
  const rows = {}, was = new Set(), at = (t) => (rows[t] ||= { labor: 0, material: 0, home: { labor: 0, material: 0, credit: 0 } });
  for (const l of final.lines) {
    if (!l.base) continue; const r = at(l.trade), to = l.own ? r.home : r; if (l.own && l.base < 0) { to.credit -= l.base + l.op; continue; }
    const known = l.material !== undefined, m = known ? Math.min(Math.max(0, l.base), l.material) : l.base * (1 - (split(l.trade) ?? 0.5)); if (!known) was.add(l.trade); to.labor += l.base - m; to.material += m;
  }
  for (const [t, r] of Object.entries(rows)) { for (const o of [r, r.home]) for (const k of ["labor", "material", "credit"]) if (k in o) o[k] = Math.max(0, Math.round(o[k])); if (!r.home.labor && !r.home.material && !r.home.credit) r.home = null; if (!r.labor && !r.material && !r.home) delete rows[t]; }
  return { rows, guessed: [...was] };
}
export const withParts = (final, parts) => { let n = 0; const lines = final.lines.map((l) => { const p = parts[l.n]; if (!p || !(p.hard > 0) || Math.abs(p.hard - l.base) > Math.max(1, Math.abs(l.base) * 0.02)) return l; n++; return { ...l, material: Math.min(p.material, l.base) }; }); return { lines, n }; };
