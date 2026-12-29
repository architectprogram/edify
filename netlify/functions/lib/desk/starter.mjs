// EDIFY Second Chair: what every company starts with, on top of the EDIFY method (BASE in rhythm.mjs).
// These are rules an EDIFY estimator approved while training it on real jobs. scripts/desk-starter.mjs picks them out and
// shipCheck() keeps anything private or licensed from going along. A client can teach over any of them.
// Ids are for good: a company that switched one off stays switched off, so never reuse or renumber one.
import { strip, BOUNDS } from "./brain.mjs";

// { id: "s1", kind: "walk" | "scope" | "note" | "send", text }
export const STARTER = [];

const ADDRESS = /\b\d{2,6}\s+(?:[nsew]\.?\s+)?(?:[A-Z][\w']+\s+){1,3}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|circle|cir|boulevard|blvd|place|pl|way|terrace|trail|parkway|highway)\b/i;
// Reasons a rule can't go to every client as it is written. Empty means it can. names: homeowners, employers and carriers from the training jobs.
export function shipCheck(text, names = []) {
  const t = String(text || ""), out = [];
  if (!t.trim()) out.push("It's empty.");
  if (strip(t).removed || /\b(?:xactimate|xactware|ESX)\b/i.test(t) || /\b[A-Z]{3}\s+[A-Z0-9]*(?:[A-Z][0-9]|[0-9][A-Z]|[<>+\-/&])[A-Z0-9<>+\-/&]*/.test(t)) out.push("It looks like it came out of Xactimate.");
  if (/\$\s*\d|\b\d[\d,.]*\s*(?:dollars|bucks)\b/i.test(t)) out.push("It has a price in it.");
  if (/[\w.+-]+@[\w-]+\.\w+|(?<!\d)\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}(?!\d)|\b(?:claim|policy)\s*(?:number|no\.?|#)/i.test(t)) out.push("It has contact or claim details in it.");
  if (ADDRESS.test(t)) out.push("It has an address in it.");
  if (BOUNDS.some((b) => b.test(t))) out.push("It talks about coverage or claim value.");
  for (const n of names) if (String(n).trim().length > 1 && new RegExp(`(?<!\\w)${String(n).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, "i").test(t)) out.push(`It names ${n}.`);
  return out;
}
