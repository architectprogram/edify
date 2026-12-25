// The demo's stand-in for the server: the real service over a Map, with a made-up company, homeowners and prices.
import { makeOpen } from "./service.js";
export async function demoApi() {
  const m = new Map(), day = 864e5; let at = null, n = 0;
  const store = { get: async (k) => structuredClone(m.get(k) ?? null), setJSON: async (k, v) => void m.set(k, structuredClone(v)), delete: async (k) => void m.delete(k), list: async ({ prefix }) => ({ blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) };
  const rand = (len) => (`${(++n).toString(36)}`.padStart(4, "0") + "demo".repeat(8)).slice(0, len), open = makeOpen({ store, now: () => at ?? Date.now(), rand });
  await store.setJSON("clients/demo", { company: "Lakeside Restoration" }); await open.prices("demo", { prices: [] });
  const past = [["Joe", "basement", ["wall", "plumbing"], ["again"], 1], ["Priya", "kitchen", ["cabinets", "wall"], ["storage", "light"], 3], ["Walt", "bath", ["tile"], [], 0], ["Denise", "bedroom", ["wall", "ceiling"], ["quiet"], 0], ["Marcus", "laundry", ["plumbing", "wall"], [], 0]];
  for (const [i, [first, type, opened, wishes, take]] of past.entries()) {
    at = Date.now() - (30 - i * 5) * day; const j = await open.create("demo", { first, from: "Sam", rooms: [{ type, opened }], wishes, approved: true });
    await open.save("demo", { id: j.id, lines: j.lines.map((l) => ({ ...l, cleared: true })) }); await open.send("demo", { id: j.id });
    const v = await open.choose(j.tok, take ? { picks: j.lines.slice(0, take).map((l) => l.id) } : { none: true });
    if (take) { const amount = v.lines.filter((l) => v.choice.picks.includes(l.id)).reduce((s, l) => s + Math.round(l.price * l.qty), 0); await open.signed("demo", { id: j.id, amount }); await open.collected("demo", { id: j.id, amount }); }
  }
  at = null; const subs = new Set();
  const api = async (path, body) => { const [a, tok] = path.split("/");
    const r = a === "me" ? await open.me("demo") : a === "menu" ? (body ? await open.choose(tok, body) : await open.menu(tok)) : await open[a]("demo", body);
    if (body) queueMicrotask(() => subs.forEach((f) => f(a, r))); return structuredClone(r); };
  return { api, onChange: (f) => subs.add(f), seed: async () => { const d = new Date(Date.now() + 12 * day);
    const j = await open.create("demo", { first: "Maria", label: "hall bath", from: "Sam", approved: true, note: "You mentioned your mom is moving in this spring, so I put those first.", wishes: ["safe", "again"], closes: d.toISOString().slice(0, 10), rooms: [{ type: "bath", opened: ["wall", "tile", "plumbing", "floor"] }] }); await open.send("demo", { id: j.id }); return j; } };
}
