// Moves approved rules from a training company into what every client starts with (netlify/functions/lib/desk/starter.mjs).
//   node scripts/desk-starter.mjs rhythm.json [jobs.json] [--names "Acme Restoration,Smith"] [--add r1,r2]
// Without --add it only lists them. Nothing that fails shipCheck() can be added; reword it first.
import { readFile, writeFile } from "node:fs/promises";
import { shape, BASE } from "../netlify/functions/lib/desk/rhythm.mjs";
import { STARTER, shipCheck } from "../netlify/functions/lib/desk/starter.mjs";
const FILE = new URL("../netlify/functions/lib/desk/starter.mjs", import.meta.url), args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i < 0 ? [] : args.splice(i, 2)[1].split(",").map((x) => x.trim()).filter(Boolean); };
const add = opt("--add"), names = opt("--names"), [rhythm, jobs] = args;
if (!rhythm) { console.error("Give it the rhythm record: node scripts/desk-starter.mjs rhythm.json [jobs.json]"); process.exit(2); }
const read = async (f) => JSON.parse(await readFile(f, "utf8")), plain = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
for (const { owner: o = {} } of jobs ? await read(jobs) : []) names.push(...[o.first, o.last].flatMap((x) => String(x || "").split(/\s*(?:&|,|\/|\band\b)\s*/i)), String(o.address || "").split(",")[0]);
const rows = shape(await read(rhythm)).rules.filter((x) => x.from !== "You answered").map((x) => ({ ...x, why: [...shipCheck(x.text, names), ...(BASE.some((b) => plain(b.text) === plain(x.text)) ? ["Every client already has it."] : [])] }));
for (const x of rows) console.log(`${x.why.length ? "HELD " : "READY"}  ${x.id}  [${x.kind}] ${x.text}${x.why.map((w) => `\n         ${w}`).join("")}`);
console.log(`\n${rows.filter((x) => !x.why.length).length} ready, ${rows.filter((x) => x.why.length).length} held back`);
if (add.length) {
  const bad = add.filter((id) => !rows.some((x) => x.id === id && !x.why.length)); if (bad.length) { console.error("Not added, these aren't ready: " + bad.join(", ")); process.exit(1); }
  let n = Math.max(0, ...STARTER.map((x) => +x.id.slice(1)));
  const all = [...STARTER, ...rows.filter((x) => add.includes(x.id)).map(({ kind, text }) => ({ id: "s" + ++n, kind, text }))];
  const src = await readFile(FILE, "utf8"), next = src.replace(/export const STARTER = \[[\s\S]*?\];\n/, () => `export const STARTER = [\n${all.map((x) => `  ${JSON.stringify(x)},`).join("\n")}\n];\n`);
  await writeFile(FILE, next); console.log(`Added ${add.length}. Every client now starts with ${all.length}. Run the tests before it ships.`);
}
