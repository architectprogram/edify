// Storage for the client portal (one key/value interface, keys by prefix).
// Backend: Supabase (EDIFY's own project) when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set,
// otherwise Netlify Blobs. See lib/supabase-store.mjs and supabase/README.md.
//   clients/<id>                 client record (JSON)
//   emails/<email>               { id } index for sign-in
//   jobs/<clientId>/<jobId>      one metric-log entry (JSON)
//   files/<clientId>/<fileId>/<n> one upload chunk (binary)
//   clock/, clocktok/, clockset/, clockslug/, clocknet/   EDIFY Clock (see site/clock/service.js)
//   open/, opentok/, openset/, opennet/   EDIFY Open Wall (see site/open/service.js)
// PORTAL_LOCAL_STORE=1 swaps in an in-memory store for local runs and tests.
import { getStore, connectLambda } from "@netlify/blobs";
import { supabaseStore } from "./supabase-store.mjs";

const STORE = "edify-portal";
let mem = null;
let sb = null;
export const backend = () =>
  process.env.PORTAL_LOCAL_STORE === "1" ? "memory"
  : process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? "supabase" : "blobs";

function memoryStore() {
  const m = new Map();
  return {
    async get(key, opts = {}) {
      if (!m.has(key)) return null;
      const v = m.get(key);
      if (opts.type === "json") return JSON.parse(v);
      if (opts.type === "arrayBuffer") return v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : new TextEncoder().encode(v).buffer;
      return v;
    },
    async set(key, data) { m.set(key, data instanceof ArrayBuffer ? new Uint8Array(data.slice(0)) : data instanceof Uint8Array ? new Uint8Array(data) : String(data)); },
    async setJSON(key, obj) { m.set(key, JSON.stringify(obj)); },
    async delete(key) { m.delete(key); },
    async list({ prefix = "" } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })) }; },
  };
}

export function store() {
  const b = backend();
  if (b === "memory") return (mem ||= memoryStore());
  if (b === "supabase") return (sb ||= supabaseStore());
  return getStore({ name: STORE, consistency: "strong" });
}

export async function listKeys(prefix) {
  const { blobs } = await store().list({ prefix });
  return blobs.map((b) => b.key);
}

// Classic (event, context) handlers must call this once before using the store.
export function connect(event) {
  if (backend() !== "blobs") return;
  try { connectLambda(event); } catch (e) { console.error("Blobs connect failed", e.message); }
}
