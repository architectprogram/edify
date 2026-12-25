// The demo's stand-in for the server: the real service over a Map, with made-up jobs and a clock you can push forward.
// Carriers and companies here are invented on purpose. Never put a real carrier's name on made-up numbers.
import { makeClock } from "./service.js";
import { promptsFor } from "./core.js";
const CARRIERS = ["Sample Mutual", "Example Casualty", "Placeholder Insurance"];
export async function demoApi() {
  const m = new Map(); let base = null, ahead = 0, n = 0;
  const store = { get: async (k) => structuredClone(m.get(k) ?? null), setJSON: async (k, v) => void m.set(k, structuredClone(v)), delete: async (k) => void m.delete(k), list: async ({ prefix }) => ({ blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) };
  const real = () => (base ?? Date.now()) + ahead, rand = (len) => (`${(++n).toString(36)}`.padStart(4, "0") + "demo".repeat(8)).slice(0, len);
  const clock = makeClock({ store, now: real, rand, carriers: CARRIERS });
  await store.setJSON("clients/demo", { company: "Lakeside Restoration" });
  for (const [i, c] of ["other1", "other2", "other3"].entries()) await store.setJSON(`clients/${c}`, { company: `Sample company ${i + 1}` });
  const names = ["Ana", "Joe", "Priya", "Walt", "Denise", "Marcus", "Beth", "Tom", "Lucia", "Hank", "Carol", "Dev", "Nina", "Paul", "Rosa", "Gary"], what = ["kitchen", "hall bath", "basement", "bedroom", "laundry room"];
  const today = Date.now(), day = 864e5, askFor = [["photos"], ["why"], ["photos", "moisture"], ["quantity"]];
  const run = async (c, i, minutes, daysAgo, o = {}) => {
    const t0 = today - daysAgo * day; base = t0;
    const j = await clock.start(c, "demo", { first: names[i % 16], estimator: "Sam", label: what[i % 5], loss: ["Water", "Water", "Fire", "Mold"][i % 4], payer: "insurance", carrier: CARRIERS[i % 3] });
    base = t0 + minutes * 60000; await clock.sent(c, { id: j.id, to: "adjuster" }, "x");
    if (o.home !== false) { await clock.homeConfirm(j.homeTok, { timesRight: true }, "y"); await clock.homeConfirm(j.homeTok, { heard: i % 11 !== 7 }, "y"); }
    base += (0.6 + (i % 3) * 2.1 + (i % 4) * 0.4) * day;
    if (base < today) { if (i % 3 === 0) await clock.adjAct(j.adjTok, { type: "approved" }, "z"); else await clock.answer(c, { id: j.id, type: "changes", asks: askFor[i % 4] }); await clock.outcome(c, { id: j.id, outcome: i % 7 === 5 ? "lost" : "signed" }); }
  };
  for (let i = 0; i < 16; i++) await run("demo", i, [74, 96, 101, 88, 112, 67, 93, 118, 82, 131, 79, 105, 90, 99, 71, 108][i], 64 - i * 4 + 0.5, { home: i % 4 !== 2 });
  for (const [k, c] of ["other1", "other2", "other3"].entries()) for (let i = 0; i < 12; i++) await run(c, i + k, 80 + i * 5, 70 - i * 5);
  base = today; await clock.publish("demo", { name: "Lakeside Restoration", slug: "lakeside-restoration", published: true }); await clock.admin(); base = null;
  const subs = new Set();
  const api = async (path, body) => {
    const [a, b] = path.split("/"); let r;
    if (a === "me") r = await clock.home("demo");
    else if (a === "home") r = body ? await clock.homeConfirm(b, body, "homeowner") : await clock.homeView(b);
    else if (a === "adjuster") r = body ? await clock.adjAct(b, body, "adjuster") : await clock.adjView(b);
    else if (a === "record") r = await clock.publicRecord(b);
    else r = a === "start" ? await clock.start("demo", "demo", body) : a === "sent" ? await clock.sent("demo", body, "estimator") : await clock[a]("demo", body);
    if (body) queueMicrotask(() => subs.forEach((f) => f(a, r)));
    return structuredClone(r);
  };
  return { api, onChange: (f) => subs.add(f), skip: (min) => { ahead += min * 60000; subs.forEach((f) => f("time")); }, promptsFor,
    seedLive: async () => { ahead -= 34 * 60000; const j = await clock.start("demo", "demo", { first: "Maria", estimator: "Sam", label: "kitchen and hall bath", loss: "Water", payer: "insurance", carrier: "Sample Mutual" }); ahead += 34 * 60000;
      await clock.save("demo", { id: j.id, rooms: [{ id: "k1", name: "Kitchen", surfaces: ["walls", "floor", "cabinets"], checks: { "walls.insulation-in-the-cavity": "in", "walls.primer-on-new-drywall": "in", "walls.outlet-covers-off-and-on": "in", "floor.transitions-at-doorways": "in", "floor.appliances-or-toilet-out-and-back": "in" } }, { id: "b1", name: "Hall bath", surfaces: ["tile", "plumbing"], checks: { "tile.grout": "in" } }], checks: {} }); return j; } };
}
