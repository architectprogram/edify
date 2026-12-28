// Storage for the client portal (one key/value interface, keys by prefix).
// Backend: Supabase (EDIFY's own project) when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set,
// otherwise Netlify Blobs. See lib/supabase-store.mjs and supabase/README.md.
//   clients/<id>                 client record (JSON)
//   emails/<email>               { id } index for sign-in
//   jobs/<clientId>/<jobId>      one metric-log entry (JSON)
//   files/<clientId>/<fileId>/<n> one upload chunk (binary)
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
    async cas(key, obj, old) { const now = m.has(key) ? JSON.parse(m.get(key)) : null; if (!now !== !old || (now && now.rev !== old.rev)) return false; m.set(key, JSON.stringify(obj)); return true; },
  };
}

export function store() {
  const b = backend();
  if (b === "memory") return (mem ||= memoryStore());
  if (b === "supabase") return (sb ||= supabaseStore());
  return getStore({ name: STORE, consistency: "strong" });
}

// Changes one record without losing anyone else's change. fn gets the record as it is right now (or null) and returns what it should be,
// or a falsy value to leave it alone. If somebody else saved in between, it looks again and runs fn on theirs.
export async function edit(key, fn) {
  for (let i = 0; i < 12; i++) {
    let old = null, etag;
    if (backend() === "blobs") { const r = await store().getWithMetadata(key, { type: "json" }); if (r) { old = r.data; etag = r.etag; } } else old = await store().get(key, { type: "json" });
    const next = await fn(old ? structuredClone(old) : null); if (!next) return next === undefined || next === null ? null : old;
    next.rev = (old?.rev || 0) + 1;
    if (backend() === "blobs") { const r = await store().setJSON(key, next, old ? { onlyIfMatch: etag } : { onlyIfNew: true }); if (r.modified) return next; }
    else if (await store().cas(key, next, old)) return next;
    await new Promise((ok) => setTimeout(ok, 15 + Math.random() * 60 * (i + 1)));
  }
  throw new Error("busy: too many people saved that at once");
}
// Every record under a prefix, in one request where the storage can do it.
export async function rows(prefix) {
  if (store().rows) return store().rows(prefix);
  return (await Promise.all((await listKeys(prefix)).map((k) => store().get(k, { type: "json" })))).filter(Boolean);
}
// Just which records are there and how many times each has changed. Cheap enough to ask every few seconds.
export async function stamps(prefix) {
  if (store().stamps) return store().stamps(prefix);
  if (backend() === "blobs") return (await store().list({ prefix })).blobs.map((b) => `${b.key}:${b.etag}`).join();
  return (await Promise.all((await listKeys(prefix)).map(async (k) => `${k}:${(await store().get(k, { type: "json" }))?.rev || 0}`))).join();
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
