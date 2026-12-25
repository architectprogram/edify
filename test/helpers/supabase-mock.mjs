// Minimal stand-in for Supabase PostgREST + Storage, enough for lib/supabase-store.mjs.
import http from "node:http";

export const mockSupabase = () => { const rows = new Map(), objs = new Map(); return http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"); const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks);
  if (req.headers.apikey !== "svc") { res.writeHead(401); return res.end("no"); }
  const send = (s, j) => { res.writeHead(s, { "content-type": "application/json" }); res.end(j === undefined ? "" : JSON.stringify(j)); };
  if (u.pathname === "/rest/v1/edify_portal_records") {
    const eq = u.searchParams.get("key")?.match(/^eq\.(.*)$/)?.[1]; const like = u.searchParams.get("key")?.match(/^like\.(.*)\*$/)?.[1];
    if (req.method === "GET" && eq != null) return send(200, rows.has(eq) ? [{ data: rows.get(eq).data }] : []);
    if (req.method === "GET" && like != null) { const [a, b] = (req.headers.range || "0-999").split("-").map(Number); return send(200, [...rows.keys()].filter(k => k.startsWith(like)).sort().slice(a, b + 1).map(key => ({ key, ...(u.searchParams.get("select").includes("data") ? { data: rows.get(key).data } : {}) }))); }
    if (req.method === "POST") { const r = JSON.parse(body); if (!r.kind || !("client_id" in r)) return send(400, { m: "bad" }); rows.set(r.key, r); return send(201); }
    if (req.method === "DELETE") { rows.delete(eq); return send(204); }
  }
  let m;
  if ((m = u.pathname.match(/^\/storage\/v1\/object\/list\/edify-portal-files$/))) { const { prefix } = JSON.parse(body); return send(200, [...objs.keys()].filter(k => k.startsWith(prefix + "/") && !k.slice(prefix.length + 1).includes("/")).map(k => ({ name: k.slice(prefix.length + 1), id: "1" }))); }
  if ((m = u.pathname.match(/^\/storage\/v1\/object\/edify-portal-files\/(.*)$/))) {
    const k = decodeURIComponent(m[1]);
    if (req.method === "POST") { objs.set(k, body); return send(200, { Key: k }); }
    if (req.method === "GET") { if (!objs.has(k)) return send(400, { statusCode: "404", error: "not_found" }); res.writeHead(200); return res.end(objs.get(k)); }
    if (req.method === "DELETE") { if (!objs.has(k)) return send(400, { statusCode: "404", error: "not_found" }); objs.delete(k); return send(200, []); }
  }
  send(404, { path: u.pathname });
}); };
