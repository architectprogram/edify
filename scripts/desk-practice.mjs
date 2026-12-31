// Builds the practice test page into dist/desk-practice. The job stories and the estimates on record never go in this repo:
//   node scripts/desk-practice.mjs /path/to/cases.json     then create it as a PRIVATE artifact with the sample and db capabilities.
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
const cases = process.argv[2], out = "dist/desk-practice"; if (!cases) { console.error("Give it the cases file."); process.exit(2); }
const D = "netlify/functions/lib/desk/", F = { "index.html": "preview/practice/index.html", ...Object.fromEntries(["ai", "newjob", "practice", "score"].map((n) => [`${n}.js`, `preview/practice/${n}.js`])), "logic.js": "site/portal/desk/logic.js", ...Object.fromEntries(["brain", "training", "trades", "qc"].map((n) => [`${n}.js`, `${D}${n}.mjs`])) };
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
for (const [to, from] of Object.entries(F)) await writeFile(`${out}/${to}`, (await readFile(from, "utf8")).replaceAll("../../../../site/portal/desk/logic.js", "./logic.js").replace(/(from "\.\/\w+)\.mjs"/g, '$1.js"'));
await writeFile(`${out}/cases.json`, JSON.stringify(JSON.parse(await readFile(cases, "utf8")))); console.log("Built", out);
