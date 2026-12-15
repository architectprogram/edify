// One-time copy of the portal's Netlify Blobs store into Supabase. Safe to re-run (upserts).
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/blobs-to-supabase.mjs
import { getStore } from "@netlify/blobs";
import { supabaseStore } from "../netlify/functions/lib/supabase-store.mjs";
const from = getStore({ name: "edify-portal", siteID: process.env.NETLIFY_SITE_ID, token: process.env.NETLIFY_AUTH_TOKEN });
const to = supabaseStore();
let n = 0;
for await (const page of from.list({ paginate: true })) {
  for (const { key } of page.blobs) {
    if (key.startsWith("files/")) await to.set(key, await from.get(key, { type: "arrayBuffer" }));
    else await to.setJSON(key, await from.get(key, { type: "json" }));
    if (++n % 50 === 0) console.log(n, "copied");
  }
}
console.log(`Done: ${n} keys copied`);
