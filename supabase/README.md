# EDIFY on Supabase

The client portal keeps its data in **EDIFY's own Supabase project**, separate from any Architect Programs project.
Nothing here reads or writes another project; the keys in Netlify belong to the EDIFY project only.

| What | Where |
| --- | --- |
| Client records, sign-in email index, metric log, upload sessions | table `public.edify_portal_records` (JSON per key) |
| Readable client list for the dashboard | view `public.edify_clients` |
| `.esx` and scorecard uploads (3 MB chunks) | private Storage bucket `edify-portal-files` |

Sign-in stays as emailed links (Brevo) with a signed cookie, so clients never get Supabase accounts.

## One-time setup
1. In the Supabase account, create a new project named **edify** (same org is fine; it is a separate database, API and key set).
2. SQL editor: run `migrations/20261215000000_edify_portal.sql`.
3. Project Settings > API Keys: create/copy a **secret key** (`sb_secret_...`). The legacy `service_role` JWT also works.
4. Netlify > Site configuration > Environment variables (Functions scope): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Redeploy.

Until both variables are set the portal keeps using Netlify Blobs, so deploying this code changes nothing by itself.
Never put the service_role key in the browser or in `site/`.

## Check it
`SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/supabase-check.mjs` writes, reads, lists and deletes one test record and one test file chunk.

## Copy existing Blobs data (only if real clients signed up before the switch)
Run `node scripts/blobs-to-supabase.mjs` with `NETLIFY_SITE_ID`, `NETLIFY_AUTH_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` set.
