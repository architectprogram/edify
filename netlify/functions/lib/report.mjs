// Builds the EDIFY Estimating Health Report PDF. Mirrors /mnt/project-files/score-report/make_report.py.
import { PDFDocument, rgb, PDFName, PDFString } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// esbuild bundles to CommonJS on Netlify, where import.meta.url is undefined.
let HERE = null;
try { if (import.meta && import.meta.url) HERE = path.dirname(fileURLToPath(import.meta.url)); } catch {}
const FONT_DIRS = [
  HERE && path.join(HERE, "..", "fonts"),
  HERE && path.join(HERE, "fonts"),
  path.join(process.cwd(), "netlify", "functions", "fonts"),
  "/var/task/netlify/functions/fonts",
].filter(Boolean);

const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const RED = hex("#E3262F"), GR = hex("#1E2024"), LT = hex("#F4F5F7"), MU = hex("#5D6169"), LN = hex("#DFE1E5"),
  WH = rgb(1, 1, 1), SOFT = hex("#E6E8EB"), DIM = hex("#C9CCD2"), RING = hex("#33363C"), GREY = hex("#A3A8B0");
const W = 612, H = 792, M = 48;

// ---- scoring: must match the calculator ----
export const sTime = (h) => (h <= 2 ? 100 : Math.max(0, 100 * (1 - Math.log(h / 2) / Math.log(84))));
export const sClose = (c) => Math.max(0, Math.min(100, (c / 95) * 100));
export const sMargin = (m) => Math.max(0, Math.min(100, ((m - 15) / 28) * 100));
export const grade = (s) => (s >= 90 ? "A" : s >= 72 ? "B" : s >= 45 ? "C" : s >= 30 ? "D" : "F");
export function score({ hours, close, margin }) {
  const t = sTime(hours), cl = sClose(close), mg = sMargin(margin), s = (t + cl + mg) / 3;
  return { t, cl, mg, s, g: grade(s) };
}

const MEAN = {
  A: "Elite. You are running close to the EDIFY standard. Very few shops get here.",
  B: "Strong. Your process works, and one metric is holding the rest back.",
  C: "Average. This is where most restoration shops land: jobs get done, but time and margin leak on every estimate.",
  D: "At risk. Slow estimates and thin margins are costing you jobs every month.",
  F: "Broken. Estimating is the bottleneck for the whole company.",
};
const LEVER = {
  Time: "Your biggest lever is time. Every hour between the site visit and the submitted estimate is an hour a competitor can get in front of your homeowner.",
  "Close rate": "Your biggest lever is close rate. You are already doing the work of inspecting and writing; too much of it never turns into a signed job.",
  Margin: "Your biggest lever is margin. The jobs are coming in, but money is being left out of the estimate before production ever starts.",
};

const METRICS = [
  ["Time", "2 hours", "from walking onto the site to submitting the estimate",
    "Every day an estimate sits, the homeowner keeps talking to other contractors, the adjuster moves on to other files, and the details from your walk-through fade. A job written five days later means re-reading notes, re-checking photos and guessing at what you missed. Slow estimates also cap how many inspections your estimator can take each week.",
    "Most of the estimate is written on site, at 5 to 10 minutes per room. It is then quality-checked, edited and sent within 1 hour of leaving the site. The adjuster is told before the inspection to expect it the same day.",
    [["The 2-hour turnaround system", "A step-by-step routine for scoping on site, room by room, so the writing is done before you leave the driveway."],
     ["A FREE Bluetooth laser measuring tool (Leica DISTO D2G)", "Every measurement goes straight from the laser into your sketch on your phone or tablet. No notepad, no re-typing numbers back at the office, and no transposed digits."],
     ["Speed is trained last, on purpose", "The 3-day bootcamp builds quality and profit first, then speed on top of them, so faster never means sloppier."]]],
  ["Close rate", "95%", "of estimates you send turn into signed jobs",
    "Every estimate you write and don't sign is unpaid work: the inspection, the drive, the writing hours. In insurance work, the contractor who shows up prepared and delivers first sets the expectations every other bid gets measured against.",
    "Every estimate you send is a job you've already earned: the right scope, sent fast, and walked through with the homeowner before you leave the site.",
    [["Same-day delivery", "The estimate arrives while you are still the contractor the homeowner remembers."],
     ["The QC scorecard", "A precise, quick check during hour 2 that verifies your line items don't clash with each other and don't leave money on the table. Clean estimates get accepted by the homeowner or adjuster more often, and the first time."],
     ["The one-page Project Manager handoff", "The homeowner's requests, quirks and priorities are written down at the first visit, so they feel heard from day one."]]],
  ["Margin", "43%", "gross margin on $5K to $100K jobs",
    "Most of a job's margin is won or lost in the estimate: missed line items, short quantities and overhead that never made it onto the page. Money left out up front is slow and costly to recover through supplements, and every supplement costs your team more time.",
    "43% gross margin on mid-size jobs, with complete, documented scope the first time.",
    [["Up to 25 custom macros", "Built from your own last 25 jobs, so every common job type starts complete instead of from a blank page."],
     ["The same QC scorecard", "Beyond catching clashing line items, it checks each estimate for missing items and short quantities, so the money you earned stays in the job."],
     ["The same Project Manager handoff", "Because production knows what matters most to the homeowner, fewer surprises, change orders and return trips eat into the margin you estimated."]]],
];

const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
const num = (n) => String(Math.round(n * 100) / 100);

async function loadFont(name) {
  for (const d of FONT_DIRS) { try { return await readFile(path.join(d, name)); } catch {} }
  throw new Error("font not found: " + name);
}

export async function buildReport(a) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle("EDIFY Estimating Health Report"); doc.setAuthor("Edify Construction Services");
  const R = await doc.embedFont(await loadFont("Inter-Regular.ttf"), { subset: true });
  const S = await doc.embedFont(await loadFont("Inter-SemiBold.ttf"), { subset: true });
  const B = await doc.embedFont(await loadFont("InterDisplay-Bold.ttf"), { subset: true });
  const bookUrl = a.bookUrl || "https://calendly.com/edifyconstructionservices/30min";

  // y is measured from the TOP in this helper set, then flipped
  let pg;
  const Y = (y) => H - y;
  const text = (t, x, y, f, size, color = GR, align = "l") => {
    const w = f.widthOfTextAtSize(t, size);
    const xx = align === "r" ? x - w : align === "c" ? x - w / 2 : x;
    pg.drawText(t, { x: xx, y: Y(y), size, font: f, color });
  };
  const lines = (t, f, size, width) => {
    const out = []; let cur = "";
    for (const w of t.split(/\s+/)) {
      const nx = cur ? cur + " " + w : w;
      if (f.widthOfTextAtSize(nx, size) > width && cur) { out.push(cur); cur = w; } else cur = nx;
    }
    if (cur) out.push(cur); return out;
  };
  const para = (t, x, y, width, size = 10.5, f = R, color = GR, lead = 1.45) => {
    const ls = lines(t, f, size, width);
    ls.forEach((l, i) => text(l, x, y + size + i * size * lead, f, size, color));
    return y + ls.length * size * lead;
  };
  const box = (x, y, w, h, color, r = 8) => {
    // rounded rect via SVG path (top-left origin)
    const p = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
    pg.drawSvgPath(p, { x, y: Y(y), color, borderWidth: 0 });
  };
  const dot = (x, y, r, color) => pg.drawCircle({ x, y: Y(y), size: r, color });
  const header = (title, sub) => {
    pg.drawRectangle({ x: 0, y: H - 92, width: W, height: 92, color: GR });
    pg.drawRectangle({ x: 0, y: H - 95, width: W, height: 3, color: RED });
    dot(M + 4, 38, 4, RED);
    text("EDIFY  ·  Estimating Health Report", M + 14, 41.5, S, 10, WH);
    text(title, M, 70, B, 22, WH);
    text(sub, W - M, 41.5, R, 10, DIM, "r");
  };
  const footer = (n) => {
    text("Edify Construction Services  ·  edifyconstructionservices.com", M, H - 28, R, 8.5, MU);
    text(`Page ${n} of 3`, W - M, H - 28, R, 8.5, MU, "r");
  };
  const link = (x, y, w, h, url) => {
    const annot = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x, Y(y + h), x + w, Y(y)], Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) } });
    const ref = doc.context.register(annot);
    const annots = pg.node.lookup(PDFName.of("Annots"));
    if (annots) annots.push(ref); else pg.node.set(PDFName.of("Annots"), doc.context.obj([ref]));
  };

  // ---------- page 1 ----------
  const sc = score(a);
  pg = doc.addPage([W, H]);
  const who = [a.name, a.company].filter(Boolean).join(", ");
  const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  header(who ? `Prepared for ${who}` : "Your estimating grade", today);

  let top = 120; const ph = 200;
  box(M, top, W - 2 * M, ph, GR, 12);
  const cx = M + 110, cy = top + ph / 2, r = 64;
  pg.drawCircle({ x: cx, y: Y(cy), size: r, borderColor: RING, borderWidth: 10 });
  if (sc.s > 0.5) {
    const ang = (sc.s / 100) * 2 * Math.PI, steps = Math.max(2, Math.ceil(sc.s));
    let d = "";
    for (let i = 0; i <= steps; i++) {
      const t = (ang * i) / steps, px = r * Math.sin(t), py = -r * Math.cos(t);
      d += (i ? " L " : "M ") + px.toFixed(2) + " " + py.toFixed(2);
    }
    pg.drawSvgPath(d, { x: cx, y: Y(cy), borderColor: RED, borderWidth: 10, borderLineCap: 1 });
  }
  text(sc.g, cx, cy + 22, B, 64, WH, "c");
  text(`${Math.round(sc.s)} / 100`, cx, cy + 40, R, 9.5, GREY, "c");
  const x = M + 210, w = W - M - x - 24;
  text(`Your grade: ${sc.g}`, x, top + 44, B, 20, WH);
  let yy = para(MEAN[sc.g], x, top + 56, w, 11, R, SOFT);
  const low = [["Time", sc.t], ["Close rate", sc.cl], ["Margin", sc.mg]].sort((p, q) => p[1] - q[1])[0][0];
  para(LEVER[low], x, yy + 10, w, 10.5, R, DIM);

  let y = top + ph + 30;
  text("Your numbers against the EDIFY standard", M, y, B, 15);
  y += 16;
  const rows = [["Time", `${num(a.hours)} hrs`, sc.t, Math.min(1, a.hours / 168), 2 / 168],
    ["Close rate", `${num(a.close)}%`, sc.cl, a.close / 100, 0.95],
    ["Margin", `${num(a.margin)}%`, sc.mg, Math.min(1, Math.max(0, a.margin) / 60), 43 / 60]];
  const bw = W - 2 * M - 230;
  for (const [n, you, s, yf, ef] of rows) {
    box(M, y + 6, W - 2 * M, 56, LT);
    text(n, M + 14, y + 24, S, 11.5);
    text(you, M + 14, y + 48, B, 20, s < 70 ? RED : GR);
    const bx = M + 120;
    for (const [lab, f, col, by] of [["You", yf, RED, y + 24], ["EDIFY", ef, GR, y + 44]]) {
      text(lab, bx, by + 3, R, 8.5, MU);
      box(bx + 38, by - 1, bw, 5, LN, 2.5);
      box(bx + 38, by - 1, Math.max(4, bw * f), 5, col, 2.5);
    }
    text(String(Math.round(s)), W - M - 14, y + 34, B, 22, GR, "r");
    text("score of 100", W - M - 14, y + 48, R, 8.5, MU, "r");
    y += 66;
  }
  const gap = a.revenue > 0 && a.margin < 43 ? (a.revenue * (43 - a.margin)) / 100 : 0;
  const lost = a.volume > 0 ? Math.round((a.volume * 12 * (100 - a.close)) / 100) : 0;
  if (gap) {
    y += 6; const bh = 96;
    box(M, y, W - 2 * M, bh, RED, 10);
    text(`${money(gap)}+`, M + 18, y + 46, B, 34, WH);
    text("You're leaving money", W - M - 18, y + 30, B, 15, WH, "r");
    text("on the table.", W - M - 18, y + 48, B, 15, WH, "r");
    text(`${money(a.revenue)} a year in $5K-$100K jobs x (43% EDIFY margin - your ${num(a.margin)}%) = ${money(gap)} a year in gross profit.`, M + 18, y + 68, R, 9.5, WH);
    text("This is an estimate from your own answers: the extra gross profit on the same revenue at a 43% margin.", M + 18, y + 82, R, 9.5, WH);
    y += bh + 12;
  }
  if (lost) {
    text(`${lost} estimates a year never become signed jobs (${num(a.volume)} a month x ${num(100 - a.close)}% that don't close x 12 months).`, M, y + 4, S, 10.5);
    y += 22;
  }
  para("Grades: A is 90 and up, B is 72 to 89, C is 45 to 71, D is 30 to 44, F is below 30. Your overall score is the average of the three metric scores. The next two pages explain why each metric matters and how EDIFY moves it.", M, y, W - 2 * M, 8.5, R, MU);
  footer(1);

  // ---------- pages 2-3 ----------
  const block = (y, m) => {
    const [name, std, desc, why, look, how] = m;
    text(name, M, y, B, 18); text(std, W - M, y, B, 18, RED, "r"); text(desc, W - M, y + 14, R, 9.5, MU, "r");
    y += 26; pg.drawLine({ start: { x: M, y: Y(y) }, end: { x: W - M, y: Y(y) }, thickness: 1, color: LN }); y += 12;
    const cw = (W - 2 * M - 20) / 2;
    text("Why it matters", M, y, S, 10.5); text("What the EDIFY standard looks like", M + cw + 20, y, S, 10.5);
    const yl = para(why, M, y + 6, cw, 9.5), yr = para(look, M + cw + 20, y + 6, cw, 9.5);
    y = Math.max(yl, yr) + 12;
    const iw = W - 2 * M - 44;
    const items = how.map(([h, d]) => ({ h: lines(h + ".", S, 9.5, iw), d: lines(d, R, 9.5, iw) }));
    const boxh = 34 + items.reduce((s, it) => s + (it.h.length + it.d.length) * 9.5 * 1.45 + 8, 0);
    box(M, y, W - 2 * M, boxh, LT);
    text("How EDIFY gets you there", M + 14, y + 16, S, 10.5);
    let iy = y + 24;
    for (const it of items) {
      dot(M + 18, iy + 7, 3, RED);
      it.h.forEach((l) => { text(l, M + 28, iy + 9.5, S, 9.5); iy += 9.5 * 1.45; });
      it.d.forEach((l) => { text(l, M + 28, iy + 9.5, R, 9.5); iy += 9.5 * 1.45; });
      iy += 8;
    }
    return y + boxh + 26;
  };
  pg = doc.addPage([W, H]);
  header("Why each metric matters, and how to raise it", "The EDIFY standard");
  y = block(130, METRICS[0]); block(y, METRICS[1]); footer(2);

  pg = doc.addPage([W, H]);
  header("Margin, and your next step", "The EDIFY standard");
  y = block(130, METRICS[2]);
  box(M, y, W - 2 * M, 210, GR, 12);
  text("Your next step: a 30-minute call", M + 22, y + 40, B, 20, WH);
  let ny = para("We'll walk through your grade together, show you which of the three metrics to fix first, and tell you honestly whether the EDIFY 3-Part Estimator System fits your shop.", M + 22, y + 52, W - 2 * M - 44, 10.5, R, SOFT) + 10;
  for (const it of ["Pre-30-Day Audit of your Time, Quality and Profit", "Up to 25 custom macros built from your last 25 jobs",
    "3-day live virtual bootcamp, 1 hour a day: Quality, then Profit, then Speed", "27 days of rebuild with end-of-week video check-ins, plus a free Leica DISTO D2G laser"]) {
    dot(M + 26, ny + 6, 3, RED); text(it, M + 36, ny + 9.5, R, 10, WH); ny += 17;
  }
  box(M + 22, y + 162, 210, 34, RED, 8);
  text("Book your 30-minute call", M + 127, y + 183, S, 11, WH, "c");
  link(M + 22, y + 162, 210, 34, bookUrl);
  text(bookUrl.replace(/^https?:\/\//, ""), M + 246, y + 183, R, 9, DIM);
  footer(3);

  return Buffer.from(await doc.save());
}
