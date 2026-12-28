// The door in front of Second Chair's files. Nobody gets the screens or the code behind them without a sign-in that still works.
// The page goes to the sign-in page, everything else is refused. If the check itself fails, the door stays shut.
export const config = { path: ["/portal/desk", "/portal/desk/*"], excludedPath: "/portal/desk/map/*" }; // the map is public data

const seen = new Map(), HOLD = 60e3; // one check a minute per sign-in, so a page made of ten files asks once
const ask = async (origin, cookie) => {
  const now = Date.now(), had = seen.get(cookie); if (had && now - had.at < HOLD) return had.r;
  if (seen.size > 500) seen.clear();
  const r = fetch(origin + "/api/desk/pass", { headers: { cookie } }).then((x) => x.status, () => 503);
  seen.set(cookie, { at: now, r }); if ((await r) !== 200) seen.delete(cookie); // only a yes is remembered
  return r;
};

export default async (req, context) => {
  const url = new URL(req.url), cookie = (req.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith("edify_portal=")) || "";
  const status = cookie ? await ask(url.origin, cookie) : 401;
  if (status === 200) { const res = await context.next(), out = new Response(res.body, res); out.headers.set("cache-control", "private, no-cache"); out.headers.set("vary", "cookie"); return out; }
  if (/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith(".html")) return new Response("Sign in first.", { status: status === 503 ? 503 : 403, headers: { "cache-control": "no-store", "content-type": "text/plain" } });
  if (status === 503) return new Response("Second Chair is taking a minute. Refresh to try again.", { status: 503, headers: { "cache-control": "no-store", "content-type": "text/plain" } });
  return new Response(null, { status: 302, headers: { location: status === 401 ? "/second-chair/in/" : "/portal/", "cache-control": "no-store" } });
};
