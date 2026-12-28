// Supabase backend for the portal store (same get/set/setJSON/delete/list shape as Netlify Blobs).
//   JSON records (clients/, emails/, jobs/, uploads/) -> table public.edify_portal_records
//   Binary upload chunks (files/...)                  -> private Storage bucket "edify-portal-files"
// Server-side only: uses the EDIFY project's secret key (sb_secret_..., or the legacy service_role JWT), never sent to the browser.
// New sb_secret_ keys go in the apikey header only; legacy JWT keys also go in Authorization.
// Schema: supabase/migrations/20261215000000_edify_portal.sql
const TABLE = "edify_portal_records";
const BUCKET = "edify-portal-files";
const isFile = (key) => key.startsWith("files/");

function cfg() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  return { url, key };
}

async function call(path, { method = "GET", headers = {}, body, ok404 = false } = {}) {
  const { url, key } = cfg();
  const res = await fetch(url + path, { method, body, headers: { apikey: key, ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}), ...headers } });
  if (ok404 && (res.status === 404 || res.status === 400)) {
    // Storage answers 400 {"statusCode":"404"} for a missing object on some versions.
    const t = await res.text();
    if (res.status === 404 || /not.?found|404/i.test(t)) return null;
    throw new Error(`Supabase ${method} ${path.split("?")[0]} failed: ${res.status} ${t.slice(0, 200)}`);
  }
  if (!res.ok) throw new Error(`Supabase ${method} ${path.split("?")[0]} failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res;
}

const enc = encodeURIComponent;
const objPath = (key) => key.split("/").map(enc).join("/");
// clients/<id>, jobs/<clientId>/<id>, uploads/<clientId>/<id>, emails/<email>
function meta(key) {
  const [kind, a] = key.split("/");
  return { kind, client_id: kind === "clients" ? a : ["jobs", "uploads", "desk", "deskruns", "deskrhythm", "deskhere"].includes(kind) ? a : null };
}

// Everything under a prefix, a thousand at a time. LIKE treats _ as a wildcard, so callers get the key back to check.
async function page(prefix, select) {
  const pat = prefix.replace(/[%*\\]/g, "") + "*", all = [];
  for (let from = 0; ; from += 1000) {
    const got = await (await call(`/rest/v1/${TABLE}?key=like.${enc(pat)}&select=key,${select}&order=key.asc`, { headers: { range: `${from}-${from + 999}` } })).json();
    all.push(...got); if (got.length < 1000) return all.filter((r) => r.key.startsWith(prefix));
  }
}

export function supabaseStore() {
  return {
    rows: async (prefix) => (await page(prefix, "data")).map((r) => r.data),
    stamps: async (prefix) => (await page(prefix, "rev:data->>rev")).map((r) => `${r.key}:${r.rev || 0}`).join(),
    // Saves only if the record is still the one that was read. The database checks and writes in one step, so two people can't both win.
    async cas(key, obj, old) {
      const row = JSON.stringify(old ? { data: obj } : { key, ...meta(key), data: obj }), headers = { "content-type": "application/json", prefer: `return=representation${old ? "" : ",resolution=ignore-duplicates"}` };
      const res = await call(old ? `/rest/v1/${TABLE}?key=eq.${enc(key)}&data->>rev=${old.rev === undefined ? "is.null" : `eq.${old.rev}`}&select=key` : `/rest/v1/${TABLE}?on_conflict=key&select=key`, { method: old ? "PATCH" : "POST", headers, body: row });
      return (await res.json()).length === 1;
    },
    async get(key, opts = {}) {
      if (isFile(key)) {
        const res = await call(`/storage/v1/object/${BUCKET}/${objPath(key)}`, { ok404: true });
        if (!res) return null;
        if (opts.type === "arrayBuffer") return res.arrayBuffer();
        if (opts.type === "json") return res.json();
        return res.text();
      }
      const res = await call(`/rest/v1/${TABLE}?key=eq.${enc(key)}&select=data`);
      const rows = await res.json();
      if (!rows.length) return null;
      const d = rows[0].data;
      if (opts.type === "json") return d;
      if (opts.type === "arrayBuffer") return new TextEncoder().encode(JSON.stringify(d)).buffer;
      return JSON.stringify(d);
    },
    async set(key, data) {
      if (isFile(key)) {
        await call(`/storage/v1/object/${BUCKET}/${objPath(key)}`, {
          method: "POST", body: data, headers: { "content-type": "application/octet-stream", "x-upsert": "true" },
        });
        return;
      }
      return this.setJSON(key, typeof data === "string" ? JSON.parse(data) : data);
    },
    async setJSON(key, obj) {
      if (isFile(key)) return this.set(key, JSON.stringify(obj));
      await call(`/rest/v1/${TABLE}?on_conflict=key`, {
        method: "POST",
        headers: { "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ key, ...meta(key), data: obj }),
      });
    },
    async delete(key) {
      if (isFile(key)) { await call(`/storage/v1/object/${BUCKET}/${objPath(key)}`, { method: "DELETE", ok404: true }); return; }
      await call(`/rest/v1/${TABLE}?key=eq.${enc(key)}`, { method: "DELETE", headers: { prefer: "return=minimal" } });
    },
    async list({ prefix = "" } = {}) {
      if (isFile(prefix)) {
        const dir = prefix.replace(/\/+$/, "");
        const keys = [];
        for (let offset = 0; ; offset += 1000) {
          const res = await call(`/storage/v1/object/list/${BUCKET}`, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ prefix: dir, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
          });
          const items = await res.json();
          for (const it of items) if (it.id) keys.push(`${dir}/${it.name}`); // id null = sub-folder
          if (items.length < 1000) break;
        }
        return { blobs: keys.filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })) };
      }
      // LIKE treats _ as a wildcard, so re-check the prefix in JS.
      const pat = prefix.replace(/[%*\\]/g, "") + "*";
      const keys = [];
      for (let from = 0; ; from += 1000) {
        const res = await call(`/rest/v1/${TABLE}?key=like.${enc(pat)}&select=key&order=key.asc`, { headers: { range: `${from}-${from + 999}` } });
        const rows = await res.json();
        keys.push(...rows.map((r) => r.key));
        if (rows.length < 1000) break;
      }
      return { blobs: keys.filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
    },
  };
}
