// Online signing of the Client Services Agreement (replaces DocuSign).
// The signer's details are stamped onto the real agreement PDF on the lines marked by its invisible
// anchors (positions in docs/agreement-fields.mjs, made by scripts/agreement_fields.py),
// and a signature record page is added at the end. Nothing is stored but the record: the signed PDF is
// rebuilt from it on demand onto the same agreement PDF (the SHA-256 on the record proves which one was signed).
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fields from "../docs/agreement-fields.mjs";
import fieldsFounding from "../docs/agreement-fields-founding.mjs";
import fieldsV12 from "../docs/agreement-fields-v1.2.mjs";

// Every version anyone could have signed, so an older signature is rebuilt on the PDF it was made on.
const VERSIONS = { [fieldsV12.version]: fieldsV12, [fields.version]: fields, [fieldsFounding.version]: fieldsFounding };

const meta = (f) => ({ version: f.version, file: f.file, sha256: f.sha256, pages: f.pages });
export const AGREEMENT = meta(fields);
// Pay-after-results version for the first three clients (scripts/founding_agreement.py).
export const FOUNDING_AGREEMENT = meta(fieldsFounding);
export const unsignedPdf = (agreement) => readFile(find("docs", agreement.file));
export const EDIFY_SIGNER = () => ({ name: process.env.EDIFY_SIGNER_NAME || "Cole Gorham", title: process.env.EDIFY_SIGNER_TITLE || "President" });
export const TZ = () => process.env.EDIFY_TZ || "America/Chicago";

export const consentText = (company, version = AGREEMENT.version) =>
  `I have read the EDIFY Client Services Agreement (version ${version}). I am authorized to sign it for ${company || "the Client"}, ` +
  `and I agree to it, including the 30-Day Payback Guarantee and its conditions in Section 6. ` +
  `I agree to sign electronically, and the name I typed is my signature.`;

export const initialsOf = (name) => String(name || "").trim().split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).slice(0, 3).join("");
// Typed signature must be the signer's name (case, spaces and punctuation ignored).
export const sameName = (a, b) => { const n = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); return !!n(a) && n(a) === n(b); };

export function fmtDate(iso, withTime = false) {
  const d = new Date(iso);
  const o = { timeZone: TZ(), year: "numeric", month: "long", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" } : {}) };
  return new Intl.DateTimeFormat("en-US", o).format(d);
}

// esbuild bundles to CommonJS on Netlify, where import.meta.url is undefined.
let HERE = null;
try { if (import.meta && import.meta.url) HERE = path.dirname(fileURLToPath(import.meta.url)); } catch {}
const ROOTS = [HERE && path.join(HERE, ".."), HERE, path.join(process.cwd(), "netlify", "functions"), "/var/task/netlify/functions"].filter(Boolean);
function find(sub, name) {
  for (const r of ROOTS) { const p = path.join(r, sub, name); if (existsSync(p)) return p; }
  throw new Error(`Missing ${sub}/${name}`);
}

const GR = rgb(0x1e / 255, 0x20 / 255, 0x24 / 255), MU = rgb(0x5d / 255, 0x61 / 255, 0x69 / 255), INK = rgb(0.07, 0.15, 0.45),
  RED = rgb(0xe3 / 255, 0x26 / 255, 0x2f / 255), LN = rgb(0xdf / 255, 0xe1 / 255, 0xe5 / 255), LT = rgb(0xf4 / 255, 0xf5 / 255, 0xf7 / 255);
const FIELD_W = 236; // usable width of a field line in the PDF

function fit(font, text, size, max) {
  let s = size; const t = String(text || "");
  while (s > 6 && font.widthOfTextAtSize(t, s) > max) s -= 0.25;
  return s;
}

// Rebuild the signed PDF from a signature record.
export async function signedPdf(sig) {
  const signed = VERSIONS[sig.version];
  if (!signed) throw new Error(`No PDF for agreement version ${sig.version}`);
  const src = await readFile(find("docs", signed.file));
  const doc = await PDFDocument.load(src);
  doc.registerFontkit(fontkit);
  // Allura is embedded whole: pdf-lib's subsetting drops some of its glyphs.
  const [reg, semi, script] = await Promise.all([["Inter-Regular.ttf", true], ["Inter-SemiBold.ttf", true], ["Allura-Regular.ttf", false]].map(async ([f, subset]) => doc.embedFont(await readFile(find("fonts", f)), { subset })));
  const pages = doc.getPages();
  const edify = sig.edify || EDIFY_SIGNER();
  const values = {
    company: sig.company, address: sig.address, name: sig.name, title: sig.title, email: sig.email, phone: sig.phone,
    initials: sig.initials || initialsOf(sig.name), date: fmtDate(sig.signedAt), signature: sig.name,
    edifyName: `${edify.name}, ${edify.title}`, edifySignature: edify.name, edifyDate: fmtDate(edify.at || sig.signedAt),
  };
  for (const f of signed.fields) {
    const v = values[f.field]; if (!v) continue;
    const p = pages[f.page];
    if (f.field === "signature" || f.field === "edifySignature") {
      const s = fit(script, v, 24, FIELD_W);
      p.drawText(v, { x: f.x + 2, y: f.y + 4, size: s, font: script, color: INK });
    } else if (f.field === "initials") {
      p.drawText(v, { x: f.x + 2, y: f.y + 0.5, size: 8.5, font: semi, color: INK });
    } else {
      const s = fit(reg, v, 9.5, FIELD_W);
      p.drawText(v, { x: f.x, y: f.y + 1, size: s, font: reg, color: GR });
    }
  }

  // Signature record page
  const [W, H] = [612, 792], M = 54;
  const pg = doc.addPage([W, H]);
  pg.drawRectangle({ x: 0, y: H - 70, width: W, height: 70, color: GR });
  pg.drawText("Electronic signature record", { x: M, y: H - 44, size: 18, font: semi, color: rgb(1, 1, 1) });
  pg.drawText(`EDIFY Client Services Agreement v${sig.version}`, { x: M, y: H - 61, size: 9, font: reg, color: rgb(0.85, 0.86, 0.88) });
  let y = H - 104;
  const wrap = (text, font, size, max) => {
    const out = []; let line = "";
    for (const w of String(text).split(/\s+/)) { const t = line ? `${line} ${w}` : w; if (font.widthOfTextAtSize(t, size) > max && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line); return out;
  };
  const para = (text, size = 9.5, font = reg, color = GR) => { for (const l of wrap(text, font, size, W - 2 * M)) { pg.drawText(l, { x: M, y, size, font, color }); y -= size + 4.5; } y -= 4; };
  const head = (t) => { y -= 6; pg.drawText(t.toUpperCase(), { x: M, y, size: 8, font: semi, color: RED }); y -= 14; };
  const row = (k, v, size = 9.5) => {
    const lines = wrap(v || "-", reg, size, W - 2 * M - 150);
    pg.drawText(k, { x: M, y, size: 8.5, font: semi, color: MU });
    lines.forEach((l, i) => pg.drawText(l, { x: M + 150, y: y - i * 13, size, font: reg, color: GR }));
    y -= 13 * lines.length + 3;
    pg.drawLine({ start: { x: M, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 0.5, color: LN });
    y -= 4;
  };
  para("This page records how and when this Agreement was signed electronically on edifyconstructionservices.com. It is part of the signed Agreement.", 9.5, reg, MU);
  head("Client");
  row("Company", sig.company); row("Business address", sig.address); row("Signed by", `${sig.name}, ${sig.title}`);
  row("Email", sig.email); row("Phone", sig.phone); row("Typed signature", sig.signature || sig.name); row("Initials", values.initials);
  row("Signed at", `${fmtDate(sig.signedAt, true)} (${sig.signedAt.replace(/\.\d+Z$/, "Z")})`);
  row("IP address", sig.ip); row("Browser", sig.userAgent);
  head("What the signer agreed to");
  pg.drawRectangle({ x: M - 8, y: y - 40, width: W - 2 * M + 16, height: 52, color: LT });
  para(`[x] ${sig.consent}`, 9.5);
  y -= 8;
  head("EDIFY");
  row("Signed for EDIFY by", `${edify.name}, ${edify.title}, Edify Construction Services`);
  row("Signed at", `${fmtDate(edify.at || sig.signedAt, true)}`);
  head("Document");
  row("Agreement", `${signed.file} (${signed.pages} pages before signing)`);
  row("SHA-256 of unsigned PDF", sig.sha256, 7.8);
  row("Signature ID", sig.id);
  if (sig.payment?.session) row("Deposit", `Paid at Stripe checkout ${sig.payment.at ? fmtDate(sig.payment.at, true) : ""} (session ${sig.payment.session})`);
  pg.drawLine({ start: { x: M, y: 44 }, end: { x: W - M, y: 44 }, thickness: 0.6, color: LN });
  pg.drawText("Edify Construction Services  ·  edifyconstructionservices@gmail.com", { x: M, y: 30, size: 7.8, font: reg, color: MU });
  pg.drawText(`Page ${pages.length + 1}`, { x: W - M - reg.widthOfTextAtSize(`Page ${pages.length + 1}`, 7.8), y: 30, size: 7.8, font: reg, color: MU });

  doc.setTitle(`EDIFY Client Services Agreement v${sig.version}, signed by ${sig.company || sig.name}`);
  doc.setAuthor("Edify Construction Services");
  doc.setSubject(`Signature ${sig.id}`);
  // Dates on the file = signing time, however often it is rebuilt.
  doc.setCreationDate(new Date(sig.signedAt)); doc.setModificationDate(new Date(sig.signedAt));
  return doc.save();
}

export const pdfName = (sig) => `EDIFY_Client_Agreement_v${sig.version}_${String(sig.company || sig.name || "signed").replace(/[^\w.-]+/g, "_").slice(0, 60)}.pdf`;
