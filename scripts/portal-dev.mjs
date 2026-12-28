// Local preview of the site + client portal with an in-memory store.
//   node scripts/portal-dev.mjs   then open http://localhost:8888/portal/
// Sign in without email: http://localhost:8888/__dev/login?email=you@x.com&role=admin|client
// Data is lost when the server stops.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const PORT = Number(process.env.PORT || 8888);
Object.assign(process.env, {
  PORTAL_LOCAL_STORE: "1", PORTAL_DEV_LINKS: "1", PORTAL_URL: `http://localhost:${PORT}`,
  PORTAL_SECRET: process.env.PORTAL_SECRET || "dev-secret-dev-secret-dev-secret",
  ADMIN_EMAILS: process.env.ADMIN_EMAILS || "admin@edify.test",
});
const { default: portal, loginLink } = await import("../netlify/functions/portal-api.mjs");
const { createClient, saveClient } = await import("../netlify/functions/lib/clients.mjs");
const { default: sign } = await import("../netlify/functions/sign-agreement.mjs");
process.env.DESK_INLINE = "1";
const { default: desk } = await import("../netlify/functions/desk-api.mjs"); // AI steps need ANTHROPIC_API_KEY
const { default: chair } = await import("../netlify/functions/chair-api.mjs"); // sign-up stays closed here
const { default: gate } = await import("../netlify/edge-functions/desk-gate.js"); // the same door the live site has
const { default: spots } = await import("../netlify/functions/spots.mjs");
const root = path.resolve("site");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".csv": "text/csv", ".svg": "image/svg+xml", ".png": "image/png", ".pdf": "application/pdf" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname === "/__dev/login") {
      const email = url.searchParams.get("email") || "client@edify.test";
      const role = url.searchParams.get("role") === "admin" ? "admin" : "client";
      if (role === "client") { const { client } = await createClient({ email, name: url.searchParams.get("name") || "Test Owner", company: url.searchParams.get("company") || "Test Restoration" }); client.deposit.paid = true; await saveClient(client); }
      res.writeHead(302, { location: loginLink(email, role) }); return res.end();
    }
    if (url.pathname.startsWith("/api/portal/") || url.pathname.startsWith("/api/desk/") || url.pathname.startsWith("/api/chair/") || url.pathname === "/api/sign" || url.pathname === "/api/spots") {
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const fn = url.pathname === "/api/sign" ? sign : url.pathname === "/api/spots" ? spots : url.pathname.startsWith("/api/desk/") ? desk : url.pathname.startsWith("/api/chair/") ? chair : portal;
      const r = await fn(new Request(url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body }), { ip: req.socket.remoteAddress });
      const headers = {}; r.headers.forEach((v, k) => (headers[k] = v));
      res.writeHead(r.status, headers); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let p = path.join(root, decodeURIComponent(url.pathname));
    if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
    if ((await stat(p).catch(() => null))?.isDirectory()) p = path.join(p, "index.html");
    const type = types[path.extname(p)] || "application/octet-stream", file = async () => new Response(await readFile(p), { headers: { "content-type": type } });
    const r = /^\/portal\/desk(\/(?!map\/)|$)/.test(url.pathname) ? await gate(new Request(url, { headers: req.headers }), { next: file }) : await file();
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    if (e.code !== "ENOENT") console.error(e);
    res.writeHead(e.code === "ENOENT" ? 404 : 500); res.end(e.code === "ENOENT" ? "Not found" : "Error");
  }
}).listen(PORT, () => console.log(`Portal preview on http://localhost:${PORT}/portal/`));
