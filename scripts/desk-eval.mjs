// Runs the hard walkthroughs against the real AI and prints what passed. Costs a few cents per run.
//   ANTHROPIC_API_KEY=... node scripts/desk-eval.mjs [case id]
import { run, MODEL } from "../netlify/functions/lib/desk/ai.mjs";
import { CASES, grade } from "../test/fixtures/desk-hard-cases.mjs";
if (!process.env.ANTHROPIC_API_KEY) { console.error("Set ANTHROPIC_API_KEY first."); process.exit(2); }
let bad = 0, tin = 0, tout = 0;
console.log("Model:", MODEL());
for (const c of CASES.filter((x) => !process.argv[2] || x.id === process.argv[2])) {
  const t = Date.now();
  try {
    const { result, usage } = await run(c.step, c.job, c.shop || { asked: [], lastFocus: "" }); tin += usage.in; tout += usage.out;
    const g = grade(c, result); if (!g.ok) bad++;
    console.log(`${g.ok ? "PASS" : "FAIL"}  ${c.title} (${((Date.now() - t) / 1000).toFixed(0)}s)`); for (const k of g.checks) if (!k.ok) console.log("      missed:", k.what);
    if (!g.ok) console.log(JSON.stringify(result, null, 1).slice(0, 3000));
  } catch (e) { bad++; console.log(`FAIL  ${c.title}: ${e.message}`); }
}
console.log(`\n${tin} tokens in, ${tout} out`); process.exit(bad ? 1 : 0);
