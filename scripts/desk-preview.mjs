// Builds the "try it" page into dist/desk-preview from the same files the portal uses.   node scripts/desk-preview.mjs
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
const out = "dist/desk-preview", F = {
  "index.html": "preview/desk/index.html", "preview.js": "preview/desk/preview.js", "company.js": "preview/desk/company.js",
  "desk.js": "site/portal/desk/desk.js", "desk.css": "site/portal/desk/desk.css", "logic.js": "site/portal/desk/logic.js",
  "brain.js": "netlify/functions/lib/desk/brain.mjs", "patch.js": "netlify/functions/lib/desk/patch.mjs",
  "example.js": "test/fixtures/desk-example.mjs", "cases.js": "test/fixtures/desk-hard-cases.mjs",
};
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
for (const [to, from] of Object.entries(F)) await writeFile(`${out}/${to}`, (await readFile(from, "utf8")).replaceAll("./brain.mjs", "./brain.js").replaceAll("./desk-example.mjs", "./example.js"));
console.log("Built", out);
