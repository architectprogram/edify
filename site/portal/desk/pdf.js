// The handoff, the scope and the budget as a PDF, in the contractor's name and color. Written by hand so there is no library to load.
// Helvetica is built into every PDF reader. These are its letter widths, so lines wrap the same everywhere.
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const WB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const MAP = { "\u2018": 0x91, "\u2019": 0x92, "\u201c": 0x93, "\u201d": 0x94, "\u2022": 0x95, "\u2013": 0x96, "\u2014": 0x97, "\u2026": 0x85, "\u00d7": 0xd7 };
const bytes = (s) => [...String(s ?? "").normalize("NFC")].map((c) => { const n = MAP[c] ?? c.codePointAt(0); return String.fromCharCode(n < 256 && (n > 31 || n === 10) ? n : 63); }).join("");
export const width = (s, size, bold) => [...bytes(s)].reduce((a, c) => a + ((bold ? WB : W)[c.charCodeAt(0) - 32] ?? 556), 0) * size / 1000;
export function wrap(s, size, bold, max) {
  const out = []; let line = "";
  for (let w of String(s).split(/\s+/).filter(Boolean)) {
    while (width(w, size, bold) > max) { let n = w.length - 1; while (n > 1 && width(w.slice(0, n), size, bold) > max) n--; if (line) { out.push(line); line = ""; } out.push(w.slice(0, n)); w = w.slice(n); }
    const next = line ? line + " " + w : w; if (width(next, size, bold) > max) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line); return out;
}
const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");

// d: { company, contact, color, ink, title, meta, blocks: [[heading, ...rows]], budget: { head, rows, total } | null, sign: [who signs] | null, logo: { data (JPEG bytes as a binary string), w, h } | null }
export function handoffPdf(d) {
  const L = 48, R = 564, IN = 178, BOTTOM = 56, pages = []; let c = "", y = 0;
  const DARK = "#10161B", GRAY = "#56646E", LINE = "#CBD3D8";
  const text = (s, x, at, size, { bold = false, color = DARK, right = false } = {}) => { c += `BT /F${bold ? 2 : 1} ${size} Tf ${rgb(color)} rg ${(right ? x - width(s, size, bold) : x).toFixed(2)} ${at.toFixed(2)} Td (${bytes(s).replace(/[\\()]/g, "\\$&")}) Tj ET\n`; };
  const rule = (at, color = LINE, w = 0.6, x = L) => { c += `${rgb(color)} RG ${w} w ${x} ${at.toFixed(2)} m ${R} ${at.toFixed(2)} l S\n`; };
  const page = (first) => { if (c) pages.push(c); c = `${rgb(d.color)} rg 0 780 612 12 re f\n`; y = first ? 744 : 748; if (!first) { text(`${d.title}, continued`, L, y, 10, { bold: true }); y -= 24; } };
  const room = (h) => { if (y - h < BOTTOM) page(false); };
  page(true);
  if (d.logo) { const k = Math.min(200 / d.logo.w, 46 / d.logo.h), w = d.logo.w * k, h = d.logo.h * k; c += `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${L} ${(764 - h).toFixed(2)} cm /Im1 Do Q\n`; y = 764 - h - 6; }
  else { const [name] = wrap(d.company || d.kind || "PM handoff", 17, true, 300); text(name, L, y - 4, 17, { bold: true, color: d.ink }); y -= 14; }
  const side = [...(d.logo && d.company ? [d.company] : []), ...d.contact].filter(Boolean).slice(0, 3); side.forEach((s, i) => text(wrap(s, 9.5, false, 220)[0], R, 752 - i * 13, 9.5, { color: GRAY, right: true }));
  y = Math.min(y, 752 - side.length * 13) - 34;
  if (d.company) { text(d.kind || "PM handoff", L, y + 26, 10, { color: GRAY }); }
  for (const l of wrap(d.title, 24, true, R - L)) { text(l, L, y, 24, { bold: true }); y -= 28; }
  if (d.meta) { text(d.meta, L, y + 6, 10.5, { color: GRAY }); y -= 14; }
  for (const [head, ...rows] of d.blocks) {
    const hs = wrap(head, 11, true, IN - L - 16), num = /^order of work/i.test(head), all = rows.map((r) => wrap(r, 10.5, false, R - IN - 16));
    room(Math.max(hs.length * 14, (all[0]?.length || 1) * 14 + 6) + 22);
    rule(y); y -= 18; hs.forEach((h, i) => text(h, L, y - i * 14, 11, { bold: true, color: d.ink }));
    const top = y, on = pages.length;
    all.forEach((ls, i) => { room(ls.length * 14); if (num) text(String(i + 1), IN, y, 10.5, { bold: true, color: d.ink }); else c += `${rgb(d.ink)} rg ${IN} ${(y + 2.2).toFixed(2)} 3 3 re f\n`; for (const l of ls) { text(l, IN + 16, y, 10.5); y -= 14; } y -= 3; });
    if (on === pages.length) y = Math.min(y, top - hs.length * 14); y -= 5;
  }
  if (d.budget) {
    const X = [L, 330, 447, R], b = d.budget; room(66 + Math.min(b.rows.length, 4) * 19); rule(y); y -= 18; text("What each trade can cost", L, y, 11, { bold: true, color: d.ink }); y -= 22;
    const row = (r, o) => r.forEach((s, i) => s && text(s, X[i], y, o?.size || 10.5, { right: i > 0, ...o }));
    row(b.head, { color: GRAY, size: 9.5 }); y -= 7;
    for (const r of b.rows) { room(22); rule(y); y -= 14; row(r); y -= 6; }
    room(24); rule(y, DARK, 1); y -= 15; row(b.total, { bold: true });
  }
  // Lines to sign on, kept together on one page.
  if (d.sign) { room(40 + d.sign.length * 58); y -= 14; for (const who of d.sign) { y -= 34; rule(y, DARK, 0.8); c += `1 1 1 RG 3 w 400 ${y.toFixed(2)} m 424 ${y.toFixed(2)} l S\n`; y -= 14; text(who, L, y, 9.5, { color: GRAY }); text("Date", 424, y, 9.5, { color: GRAY }); y -= 10; } }
  pages.push(c);
  const objs = [], add = (s) => objs.push(s), n = pages.length, base = 5 + (d.logo ? 1 : 0);
  add("<< /Type /Catalog /Pages 2 0 R >>"); add(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${base + i * 2} 0 R`).join(" ")}] >>`);
  for (const f of ["Helvetica", "Helvetica-Bold"]) add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`);
  if (d.logo) add(`<< /Type /XObject /Subtype /Image /Width ${d.logo.w} /Height ${d.logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${d.logo.data.length} >>\nstream\n${d.logo.data}\nendstream`);
  pages.forEach((p, i) => {
    c = p; text([d.company, d.title].filter(Boolean).join(", ").slice(0, 90), L, 32, 8.5, { color: GRAY }); text(`${i + 1} of ${n}`, R, 32, 8.5, { color: GRAY, right: true });
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${d.logo ? " /XObject << /Im1 5 0 R >>" : ""} >> /Contents ${base + i * 2 + 1} 0 R >>`); add(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
  });
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Uint8Array.from(out, (ch) => ch.charCodeAt(0));
}
