// Builds the client's page into dist/desk-preview from the same files the portal uses.   node scripts/desk-preview.mjs
import { cp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
const out = "dist/desk-preview", F = {
  "index.html": "preview/desk/index.html", "preview.js": "preview/desk/preview.js", 
  "desk.js": "site/portal/desk/desk.js", "desk.css": "site/portal/desk/desk.css", "street.js": "site/portal/desk/street.js", "city.js": "site/portal/desk/city.js", "moneyview.js": "site/portal/desk/moneyview.js", "costview.js": "site/portal/desk/costview.js", "quick.js": "site/portal/desk/quick.js", "jobcost.js": "site/portal/desk/jobcost.js", "money.js": "site/portal/desk/money.js", "locate.js": "site/portal/desk/locate.js", "three.min.js": "site/portal/desk/three.min.js", "pdf.js": "site/portal/desk/pdf.js", "scopepdf.js": "site/portal/desk/scopepdf.js", "pdfjs.min.js": "site/portal/desk/pdfjs.min.js", "pdfjs.worker.min.js": "site/portal/desk/pdfjs.worker.min.js", "rhythm.js": "netlify/functions/lib/desk/rhythm.mjs", "starter.js": "netlify/functions/lib/desk/starter.mjs", "qc.js": "netlify/functions/lib/desk/qc.mjs", "trades.js": "netlify/functions/lib/desk/trades.mjs", "logic.js": "site/portal/desk/logic.js",
  "memory.js": "netlify/functions/lib/desk/memory.mjs", "brain.js": "netlify/functions/lib/desk/brain.mjs", "training.js": "netlify/functions/lib/desk/training.mjs", "patch.js": "netlify/functions/lib/desk/patch.mjs",
};
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
for (const [to, from] of Object.entries(F)) await writeFile(`${out}/${to}`, (await readFile(from, "utf8")).replaceAll("./brain.mjs", "./brain.js").replaceAll("../../../../site/portal/desk/logic.js", "./logic.js").replaceAll("./trades.mjs", "./trades.js").replaceAll("./training.mjs", "./training.js").replaceAll("./starter.mjs", "./starter.js"));
await cp("site/portal/desk/map", `${out}/map`, { recursive: true });
console.log("Built", out);
