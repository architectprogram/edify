// Smoke test against the real EDIFY Supabase project. Leaves nothing behind.
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/supabase-check.mjs
import { supabaseStore } from "../netlify/functions/lib/supabase-store.mjs";
const s = supabaseStore();
const id = "check" + Date.now();
const rec = `jobs/${id}/one`, file = `files/${id}/f1/0`;
await s.setJSON(rec, { hello: "edify" });
console.log("record read back:", JSON.stringify(await s.get(rec, { type: "json" })));
console.log("record list:", (await s.list({ prefix: `jobs/${id}/` })).blobs.map((b) => b.key));
await s.set(file, new TextEncoder().encode("chunk").buffer);
console.log("file read back:", new TextDecoder().decode(await s.get(file, { type: "arrayBuffer" })));
console.log("file list:", (await s.list({ prefix: `files/${id}/f1/` })).blobs.map((b) => b.key));
await s.delete(rec); await s.delete(file);
console.log("after delete:", await s.get(rec), await s.get(file));
console.log("OK: Supabase store works");
