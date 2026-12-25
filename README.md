# EDIFY site

Netlify deploys this repo from `main`. Pages live in `site/`.

- `site/index.html`: main one-page site (form `check-request`)
- `site/calculator/`: free estimating health calculator (form `calculator`)
- `site/start/`: sign the Client Services Agreement online (replaces DocuSign), then on to the Stripe deposit. Every purchase button points here.
- `site/welcome/`: post-payment page (Stripe success URL), points to the client portal.
- `site/legal/`: Terms of Service, Privacy Policy, Client Services Agreement (attorney review pending).
- `netlify/functions/stripe-webhook.mjs`: on `checkout.session.completed`, emails the buyer the welcome packet, sends the $1,500 balance invoice through Stripe (due in 14 days), saves them as a Brevo client contact, and alerts EDIFY.
- `netlify/functions/submission-created.mjs`: runs on every form submission. For `onboarding` it emails the client their signed copy, updates the contact, and emails EDIFY every answer plus the signature record. For the calculator it builds the custom PDF report (`lib/report.mjs`), emails it to the lead with Brevo, saves the lead as a Brevo contact, and emails EDIFY a copy.

## Netlify environment variables (Site configuration > Environment variables)

| Name | Required | Value |
|---|---|---|
| `BREVO_API_KEY` | yes | Brevo > SMTP & API > API keys |
| `SENDER_EMAIL` | yes | A sender verified in Brevo, e.g. `hello@edifyconstructionservices.com` |
| `SENDER_NAME` | no | Defaults to `EDIFY` |
| `BREVO_LIST_ID` | no | Number of the Brevo list for calculator leads |
| `NOTIFY_EMAIL` | no | Where you get a copy of every lead and report |
| `BOOK_URL` | no | Booking link (Calendly) used in the emails and PDF; defaults to the 30-min Calendly link |
| `STRIPE_WEBHOOK_SECRET` | for payments | Stripe > Developers > Webhooks > your endpoint > Signing secret |
| `STRIPE_SECRET_KEY` | for balance invoice | Restricted key used by `lib/stripe-balance.mjs` to send the $1,500 balance invoice after a deposit |
| `BREVO_CLIENT_LIST_ID` | no | Number of the Brevo list for paying clients |

## Stripe setup (post-payment trigger)

1. Payment Link > After payment > redirect to `https://edifyconstructionservices.com/welcome/?session_id={CHECKOUT_SESSION_ID}`.
2. Buyers reach the Payment Link from `/start/` after signing; the link carries `client_reference_id` (their signature id) and `prefilled_email`, which the webhook uses to tie the payment to the signed agreement. Leave the Stripe terms checkbox on if you like, it does no harm. Someone who pays with the bare link and never signed shows up in the NEW CLIENT email as NOT SIGNED.
3. Developers > Webhooks > Add endpoint `https://edifyconstructionservices.com/.netlify/functions/stripe-webhook`, event `checkout.session.completed`. Put its signing secret in Netlify as `STRIPE_WEBHOOK_SECRET`, then redeploy.

Optional Brevo contact attributes (Contacts > Settings > Attributes) so every answer is saved on the contact: COMPANY, PHONE, CITY_STATE, ROLE, ESTIMATORS, ESTIMATES_PER_MONTH, REVENUE_5K_100K, SOFTWARE, INSURANCE_SHARE, BOTTLENECK, HOURS_TO_SUBMIT, CLOSE_RATE, GROSS_MARGIN, GRADE, SCORE, SOURCE. If they are missing, the contact is still saved with email and first name, and the full answers are in Netlify Forms and the copy email.

Report copy and scoring live in `netlify/functions/lib/report.mjs` and must match `site/calculator/index.html`.

## Client portal (`/portal/`, admin at `/portal/admin/`)

Clients sign in with email + password. The welcome email (and admin invite) carries a one-time link to `/portal/password/` where they choose it; "First time or forgot password?" on the sign-in page emails a fresh link, and the admin view can copy a link to text a client directly. Passwords are scrypt-hashed in the store (`passwords/<email>`); 8 wrong tries lock that email for 15 minutes. Inside: onboarding tasks (agreement, deposit, upload 20 best .esx jobs, Key Metric Scorecard, schedule Day 1), the 3 training days, 4 weekly reviews, a job metric log with live stats against the targets (2 hrs, 95% close, 43% margin), and their personal plan. The admin view lists every client with progress and grades, downloads their files, compares scorecard (before) with logged jobs (now), and holds the client-facing plan plus internal notes. Scorecard grades stay internal until "Show before-and-after results" is ticked.

- API: `netlify/functions/portal-api.mjs` at `/api/portal/*`; data in EDIFY's own Supabase project (`lib/supabase-store.mjs`, setup in `supabase/README.md`) once `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are set, otherwise Netlify Blobs store `edify-portal` (`lib/store.mjs`, `lib/clients.mjs`).
- A paid Stripe checkout creates the portal account and puts a set-password link in the welcome email (`stripe-webhook.mjs`).
- Local preview: `node scripts/portal-dev.mjs`, then open `http://localhost:8888/__dev/login?email=you@x.com` (client) or `...&role=admin`. Tests: `node --test test/*.test.mjs`.

| Name | Required | Value |
|---|---|---|
| `PORTAL_SECRET` | yes | 32+ random characters (signs sign-in links and sessions). Changing it signs everyone out. |
| `ADMIN_EMAILS` | yes | Comma list of emails that get the admin view |
| `SUPABASE_URL` | for Supabase | EDIFY project URL, e.g. `https://<ref>.supabase.co` (never an Architect project) |
| `SUPABASE_SERVICE_ROLE_KEY` | for Supabase | EDIFY project secret key (`sb_secret_...` or legacy `service_role`); server-only |
| `DAY1_BOOK_URL` | no | Calendly link for the 3-day training start (defaults to `BOOK_URL`) |
| `REVIEW_BOOK_URL` | no | Calendly link for weekly reviews (defaults to `BOOK_URL`) |
| `SCORECARD_TEMPLATE_URL` | no | Scorecard template to download (defaults to `/portal/docs/EDIFY_Scorecard_Submittal.pdf`; CSV version at `/portal/EDIFY_Key_Metric_Scorecard.csv`) |

## Is email working?

Open `https://edifyconstructionservices.com/api/portal/health` (or the same path on a deploy preview). It lists which settings are set (never their values) and does a live Brevo check that names the problem in plain English: missing variable, wrong or revoked API key, Brevo's Authorized IPs blocking Netlify, or a SENDER_EMAIL that isn't a verified Brevo sender. Netlify variables must include the Functions scope and the deploy context you're testing (Production and Deploy Previews). Failed sends now show the reason in the admin view and on the admin sign-in page instead of a silent "check your inbox".

## Agreement signing

`/start/` shows the agreement, takes company, address, signer name, title, email and phone, an "I agree" box and the typed name as signature, then `POST /api/sign` (`netlify/functions/sign-agreement.mjs`):
records the signature (`signatures/<id>`: fields, consent text, IP, browser, time, agreement version and SHA-256 of the exact PDF), creates the portal account with the agreement task signed, emails the signed PDF to the client and to EDIFY (`NOTIFY_EMAIL`, else edifyconstructionservices@gmail.com), and sends the buyer to the Stripe deposit link. EDIFY's side is signed automatically as `EDIFY_SIGNER_NAME`, `EDIFY_SIGNER_TITLE` (default Cole Gorham, President). The signed PDF is rebuilt from the record on demand (`/api/portal/agreement.pdf`, in the client portal Documents and in the admin view), stamped by `lib/agreement.mjs` onto the real agreement PDF plus a signature record page. Optional env `STRIPE_DEPOSIT_LINK` overrides the deposit link.

When the agreement source changes, run both, then commit:
```
python3 scripts/agreement_fields.py /mnt/project-files/client-docs/EDIFY_Client_Agreement_v1.2.pdf   # PDF + field positions (needs pdfplumber)
python3 scripts/sync_agreement.py /mnt/project-files/client-docs/source                              # site page text (needs reportlab)
```
A new version number means a new PDF file name; `agreement_fields.py` picks the version from it. Old signatures keep their own version on record.

## Agreement page

`site/legal/agreement/` must say exactly what the signed PDF says (see above). The portal's Payback Score (`payback()` in `netlify/functions/lib/clients.mjs`) implements Section 6: baseline from the 20 uploaded jobs plus the client's margin and monthly gross profit, estimator time at a fixed $50/hr, qualifying jobs $5K to $100K water, fire or mold, Day 1 to Day 30.

## The EDIFY Clock

A two-hour countdown from the estimator's arrival to the sent estimate, shown to the homeowner too, and a public record built from the results.

| Page | Who | Sign-in |
|---|---|---|
| `/portal/clock/` | Estimators: start, walk checklist, send, log the adjuster's answer, public record settings | Client portal |
| `/c/#<token>` | Homeowner: live clock, confirms the times, says if they felt listened to | Unguessable link |
| `/a/#<token>` | Adjuster: "I have it", approved, or what they need | Unguessable link |
| `/verified/<company>` and `/api/clock/badge/<company>.svg` | Anyone | None, only if the company turned it on |
| `/portal/admin/clock/` | EDIFY: companies, carriers, most-missed items, flags | Admin |
| `/clock/` | Sales page with a working demo that saves nothing (noindex for now) | None |

Rules are in `site/clock/core.js`, permissions and storage in `site/clock/service.js`; the API and the demo both run them, so the demo can't drift from the product. No new env vars or tables: it uses the portal store (keys `clock/`, `clocktok/`, `clockset/`, `clockslug/`, `clocknet/`) and `PORTAL_SECRET`.

Keep these true:
- Times come from the server. No route edits or deletes a started job. Late, disputed and stopped jobs stay on the record.
- Never store estimate content, line items, prices or an adjuster's name. (Xactware EULA; pooling prices between competitors is an antitrust problem.)
- Carrier numbers across companies stay hidden below 3 companies and 10 answers (`NETWORK_MIN`). They refresh when an admin opens the clock page.
- Demo data uses invented carriers only.
- A confirmation from the same connection that sent the estimate is not counted, and is flagged. This catches careless cheating, not a determined cheat.

## EDIFY Open Wall

Upgrade menus for insurance rebuilds. The claim pays to put the house back; while it's open, the homeowner can buy improvements from the contractor with their own money. EDIFY earns 10% of what the contractor collects.

| Page | Who | Sign-in |
|---|---|---|
| `/portal/open/` | Contractor: own prices, build a menu, clear the claim, send, record signed and collected | Client portal |
| `/u/#<token>` | Homeowner: choose, ask, or say no thanks | Unguessable link |
| `/portal/admin/open/` | EDIFY: fees, results by company, what homeowners pick, overdue follow-ups | Admin |
| `/open/` | Sales page with a working demo that saves nothing (noindex for now) | None |

Rules are in `site/open/core.js`, permissions and storage in `site/open/service.js`; the API and the demo both run them. No new env vars or tables: it uses the portal store (keys `open/`, `opentok/`, `openset/`, `opennet/`) and `PORTAL_SECRET`.

Keep these true:
- A menu can't go out until the claim is approved, the job is signed, and every item the insurer or code might owe has been ruled out.
- No menu goes out at the example prices in the catalog. The shop sets its own first.
- Never store claim numbers, insurers, estimate lines or addresses here. Nothing comes from Xactimate.
- The homeowner's picks aren't a contract, and "No thanks" stays as big as "Send". The homeowner page says who pays EDIFY.
- Pick rates are shared only after 3 companies and 30 showings. Prices and sales are never shared between companies.
- The fee is counted from money collected, by the month it moved, and drops if money is given back.
- EDIFY never contacts homeowners or sells to them. Some states require people who sell home improvements to register.
