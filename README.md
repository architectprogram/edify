# EDIFY site

Netlify deploys this repo from `main`. Pages live in `site/`.

- `site/index.html`: main one-page site (form `check-request`)
- Look: same as Second Chair (dusk plum `#1c1029`, lamplight `#ffc56e`, rose `#ff9d8c`, Familjen Grotesk). Inner pages and the portal share `site/assets/page.css`; the home page and calculator carry their own styles. The street in `site/assets/street/` is rendered from Second Chair's houses with a see-through sky, so the page's own gradient shows behind it.
- `site/calculator/`: free estimating health calculator (form `calculator`)
- `site/start/`: sign the Client Services Agreement online (replaces DocuSign), then on to the Stripe deposit. Every purchase button points here.
- `site/welcome/`: post-payment page (Stripe success URL), points to the client portal.
- `site/legal/`: Terms of Service, Privacy Policy, Client Services Agreement (attorney review pending).
- `netlify/functions/stripe-webhook.mjs`: on `checkout.session.completed`, emails the buyer the welcome packet, saves them as a Brevo client contact, and alerts EDIFY.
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
| `STRIPE_SECRET_KEY` | for final invoice | Restricted key used by `lib/stripe-balance.mjs` to send the $1,250 balance on completion, from the client's page in `/portal/admin/` |
| `BREVO_CLIENT_LIST_ID` | no | Number of the Brevo list for paying clients |

## Stripe setup (post-payment trigger)

1. Payment Link > After payment > redirect to `https://edifyconstructionservices.com/welcome/?session_id={CHECKOUT_SESSION_ID}`.
2. Buyers reach the Payment Link from `/start/` after signing; the link carries `client_reference_id` (their signature id) and `prefilled_email`, which the webhook uses to tie the payment to the signed agreement. Leave the Stripe terms checkbox on if you like, it does no harm. Someone who pays with the bare link and never signed shows up in the NEW CLIENT email as NOT SIGNED.
3. Developers > Webhooks > Add endpoint `https://edifyconstructionservices.com/.netlify/functions/stripe-webhook`, event `checkout.session.completed`. Put its signing secret in Netlify as `STRIPE_WEBHOOK_SECRET`, then redeploy.

Optional Brevo contact attributes (Contacts > Settings > Attributes) so every answer is saved on the contact: COMPANY, PHONE, CITY_STATE, ROLE, ESTIMATORS, ESTIMATES_PER_MONTH, REVENUE_5K_100K, SOFTWARE, INSURANCE_SHARE, BOTTLENECK, HOURS_TO_SUBMIT, CLOSE_RATE, GROSS_MARGIN, GRADE, SCORE, SOURCE. If they are missing, the contact is still saved with email and first name, and the full answers are in Netlify Forms and the copy email.

Report copy and scoring live in `netlify/functions/lib/report.mjs` and must match `site/calculator/index.html`.

## Client portal (`/portal/`, admin at `/portal/admin/`)

Clients sign in with email + password. The welcome email (and admin invite) carries a one-time link to `/portal/password/` where they choose it; "First time or forgot password?" on the sign-in page emails a fresh link, and the admin view can copy a link to text a client directly. Passwords are scrypt-hashed in the store (`passwords/<email>`); 8 wrong tries lock that email for 15 minutes. Inside: onboarding tasks (agreement, deposit, 20 best .esx estimates, scorecard, one job walkthrough, schedule Day 1), the 7-day build clock, the 3 training days, 4 weekly reviews, a job metric log with live stats against the targets (2 hrs, 95% close, 43% margin), and their personal plan. The admin view lists every client with progress and grades, downloads their files, compares scorecard (before) with logged jobs (now), and holds the client-facing plan plus internal notes. Scorecard grades stay internal until "Show before-and-after results" is ticked.

### From yes to Day 1 (The Two-Hour Estimate)

1. **They say yes.** `/portal/admin/`, Add client. One email carries the agreement, the $1,250 deposit and their portal (`sendPacket`). The links are signed, last 30 days and belong to that client. Tapping the deposit before signing goes to the agreement first, and nobody is sent to pay twice. A client who finds `/start/` alone gets the same three from the signing email.
2. **Two things start the clock:** 20 best estimates (or "That's all my estimates") and the scorecard, once the agreement is signed and the deposit paid. The list is `CLOCK_NEEDS` in `lib/build.mjs`; add `"walk"` to hold it for the walkthrough too. EDIFY gets one email when the files are in or the clock starts, and the client gets the target date.
3. **Seven calendar days** (Chicago time, `BUILD_DAYS`). The client sees "Day 3 of 7". Day 1 can't be earlier than the target date unless EDIFY marks the build ready. The agreement calls it a goal, not a promise.
4. **EDIFY's side**, on the client's admin page: the week's checklist (`STEPS`), the macro names kept in their Second Chair, which training day needs the most time (`focusFor`), and the walkthrough to read or copy. None of it goes to the client.

`.esx` files are only stored and downloaded. Nothing sends them to an AI, and nothing should.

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
python3 scripts/agreement_fields.py /mnt/project-files/client-docs/EDIFY_Client_Agreement_v1.5.pdf   # PDF + field positions (needs pdfplumber)
python3 scripts/sync_agreement.py /mnt/project-files/client-docs/source                              # site page text (needs reportlab)
```
A new version number means a new PDF file name; `agreement_fields.py` picks the version from it. Old signatures keep their own version on record.

## Price
$2,500: $1,250 at checkout, $1,250 on completion. "75% off" is measured against the $10,000 full price and is for the first ten clients only. The Stripe payment link stops after ten completed checkouts. When it does, raise the price to $10,000 everywhere, or take the 75% line off the site.

"10 spots left" on the home and signing pages comes from `/api/spots`: ten, minus clients whose deposit was paid at live Stripe checkout. Test checkouts and clients added by hand don't count. After a refund, or a real-card test, set that client's deposit to "Not paid" in `/portal/admin/`.

## Agreement page

`site/legal/agreement/` must say exactly what the signed PDF says (see above). The portal's Payback Score (`payback()` in `netlify/functions/lib/clients.mjs`) implements Section 6: baseline from the 20 uploaded jobs plus the client's margin and monthly gross profit, estimator time at a fixed $50/hr, qualifying jobs $5K to $100K water, fire or mold, Day 1 to Day 30.

## EDIFY Second Chair (the monthly product)

An AI partner for the estimator, from the front door to the signature. Page: `/portal/desk/`. API: `/api/desk/*`.
**Off for every client until an admin turns it on** (Admin preview of a client, then Second Chair, then "EDIFY only").

Three pages, **Job Board** (last name, first name, address, scope price; a row opens the job file with every deliverable and its PDF) **Money** (the company's bottom line) and **Your way**, plus **Find** (the `/` key), which searches every walkthrough, note, scope, item and handoff.

Homeowner name and address live in their own fields (`owner`) and never go to the AI. `cover()` in `site/portal/desk/logic.js` swaps them, plus phones, emails and claim numbers, for stand-ins before any prompt is written, and `finish()` puts the names back. It can't catch a misspelled name or somebody else's name, so the form has a "See what it reads" preview.

1. **Read the walkthrough**: paste, upload or talk it in. What the homeowner cares about and every promise made stay in the side panel for the whole job.
2. **A few quick questions**: the things nobody said out loud, one at a time. The last answer writes the item list and the handoff. Five at most. What to look for comes from the missed-items guide, kept in plain words in `trades.mjs`: `forgotten()` sends the AI only the rows that fit the job, and `twice()` checks every suggestion in code for likely double charges and shows "Check first". An added item carries a short note (what was found, why, which photo proves it). A fact nobody gave stays a blank the person fills in before the note can be copied.
3. **Estimate**: one list, worked top to bottom beside Xactimate by hand. The current item opens up with its size and the words behind it, and copies its name. The AI picks how each is measured. The code does the math, only on sizes somebody said or typed ("22 x 8"). No codes, no prices, nothing from Xactimate (see the license note in `brain.mjs`). In Chrome or Edge on a computer, "Float over Xactimate" keeps the current item in a small window on top (Document Picture-in-Picture; it can't run inside a frame, so the preview on claude.ai hides it).
4. **Budget**: the person types labor and material totals by trade. Plain math in `logic.js` (`budget`, same as the labor budget sheet). `brief()` never carries these totals, so the AI never sees a price. When a sub does a trade the estimate already prices, the estimate stays the price and the bid is the cost, and the row says the most to pay to keep the target margin. With no total for that trade, the price is the bid plus the sub markup. On a claim the homeowner can pay for part of the job: `row.home` holds the change order (labor, material, credit), pasted under a "Change order" line, and each payer gets its own price, cost and margin. A credit gives back the line cost only, so the overhead and profit on it stays. The target (43%) is for the whole job, not each part, and under the lowest margin they take (30%) it says so before they sign.
5. **Handoff**: the project manager's page in the contractor's own name, logo and color, saved as a PDF (`pdf.js`, no library). Its scope always matches the list (`handoffNow`). It shows what each trade can cost and never the price or margin.

"I sent it" asks for the total and the minutes, and fills in the rest. That feeds the client's metric log and the numbers beside the job list (close rate x average job / hours per estimate). **Your way** holds the paper, the shares kept (`deskrhythm/<clientId>/company`), and everything it has learned about how this estimator works. Fixing an item is what teaches it; filling in a missing size isn't. Nothing is shared between companies.
After it's sent, **Write them a text** drafts a homeowner check-in in the estimator's own voice (`nudge`). They copy it and send it themselves. The adjuster read-through and messages (`read`, `send`, `reply`) still work in the API but have no screen since Dec 26 2026.

**The bottom line** (`money.js` is the math, `moneyview.js` the screens). Plain arithmetic, never sent to the AI and never on a PDF:

- **Your number**: overhead share = a year of overhead / a year of sales. Lowest safe price = job cost / (1 - share). Price that keeps a profit = job cost / (1 - share - profit). Five costs that hide in the books (owner's pay, supervisors, trucks, equipment, payroll tax) are each placed in job costs, overhead or neither, so none is counted twice or missed. At 100% or more it says so instead of showing a price.
- **Floor check** on every job, from the budget or one typed cost. A budget with an empty trade is never called a cost. On insurance work it is a private check and never says to raise the price.
- **Job costs** (`jobcost.js` is the math, `costview.js` the screens): once a job is signed, the bottom line becomes a running one. The budget is kept as it stood that day (`j.plan`), every cost goes on a trade (`j.costs`), and each trade shows where it's headed. Careful on purpose (`headed`): a saving only counts once the trade is done, crew hours are paced by how far along a person says the work is, and material bought up front is never doubled. A budget changed later is pointed out, never swapped in quietly.
- **Extra work**: change orders and supplements (`j.extras`). Each one is not sent, sent, approved or turned down. They count in the price and the plan only after a yes. A homeowner change gets a one-page PDF with lines to sign.
- **Final scope** (`scopepdf.js`): drop in the approved estimate PDF and it reads every line, checks the total against the PDF's own, keeps the scope on the job (`j.final`) and fills the budget by trade. Line numbers like "120 on" mark the change order. The labor and material report from the same estimate swaps the usual split for the real one. It is plain code in the browser (pdf.js, Apache-2.0, loaded only when a PDF is dropped in). The PDF is never saved, and `brief()` never carries the scope or its total. Sales tax (`j.tax`) comes out before any margin math. Have the attorney check the estimating program's terms before clients use it.
- **Bill later**: one line, "Rotted subfloor, 850 supplement", puts it on the list until it is sent and answered. Any logged cost can be moved there with one tap, with overhead and profit added.
- **Job page**: two halves, before the estimate and after it. The half the job is in stays open.
- **Getting paid**: billed, checks in, deductible, and what insurance holds back until the work is done, plus a completion form the homeowner signs. The wording of both forms needs the attorney's read before a paying client uses them.
- **This week** (`week`): every live job worst first, one line for each thing that needs a person, and an optional cash check (bank balance, bills due) kept for 26 weeks so the next one can say what moved.
- **Bank or card file** (`charges`): read in the browser. Only the date, store and amount are kept, on the owner's sign-in, until each charge is put on a job or skipped. The same file twice adds nothing. All costs come back out as a CSV for whoever does the books.
- **One line instead of a form** (`quick.js`, plain word matching, nothing sent out): "Lowe's 412 drywall", "52 hours drywall, Mike and Luis", "Ortega Tile 1,850 not paid" or "drywall's done" is read into a cost or progress, saved, and shown with its trade and an Undo. It remembers each store's trade. The same file fills a room's sizes from "14 x 12, 8 foot ceiling" (doors and windows not taken out), fills the budget from pasted trade totals (labor and material split by past jobs, or down the middle, and it says so), and matches bank charges to costs somebody already logged so nothing counts twice.
- **Screen rule**: one answer, one action, one question at a time. Everything else is a fold with its number on the right (`fold(id, title, inside, side)`). The weekly snapshot saves itself on the owner's sign-in.
- What it is not: a set of books. No accounts, no payroll, no tax, no bank connection. Left out on purpose: photo storage, drying logs, crew scheduling.
- **Close it out**: what labor, material and subs really cost, beside the plan kept from that day. Three jobs running the same way asks to plan on it (`runovers`, the middle one of the three).
- **Money owed**: signed jobs that are billed or finished, who owes, how many days.
- Sales, overhead and the owner's pay show only on the owner's sign-in (`coFor` in `desk-api.mjs`). Team sign-ins get the share, so the floor still works for them, and one loaded hourly cost, so they can log hours. The bank balance and unsorted charges never leave the owner's sign-in.

**The welcome** (`welcome()` in `desk.js`): the first time a client opens the Job Board it asks who they are, five questions, their goal and their zip code, while `street.js` builds a house behind it and `city.js` rises out of it into their city. It saves as it goes, sets `welcomed` and `met` on the company record, never shows to an EDIFY admin, and can be run again from Your way. A company with `welcomed` but no `met` saw the older questions, so it gets the five once.

A question is only asked if the answer changes what Second Chair does:

| Question | What it changes |
|---|---|
| What kind of work they do | Fewer questions on everyday losses, a harder look on rare ones |
| Who reads the estimate first | How much gets explained: odd items, every line, or plain words for a homeowner |
| Which sample looks like theirs | The layout and how finely it's split. By crew also regroups the estimate, the PDFs and the handoff |
| How they'd text a homeowner back | The voice in homeowner texts |
| Average job, how many of 10 sign, hours each | The pace to the goal, "you started at" on the Job Board, and a check on a price that looks like a typo |

Why these (searched Dec 2026): no study was found that sorts estimators into proven types. Trade sources do agree on what varies: [top-down, bottom-up or inside-out, as long as it's uniform](https://www.randrmagonline.com/articles/87287-three-things-estimators-can-do-to-improve-consistency-in-their-restoration-estimates), [by room or by phase](https://magicplan.app/blog/writing-effective-restoration-estimates), [itemized or lump](https://finehomebuilding.com/2018/09/25/construction-pricing-line-item-or-lump-sum), and [each carrier's own rules](https://www.randrmagonline.com/articles/88186-the-10-commandments-of-xactimate-estimating-success).

**The city** (`city.js`, `locate.js`): a zip code on the Job Board draws the real roads, water and tall buildings around it, with a marker on every job. Tapping one flies down to that job's house. The blocks passed on the way in are drawn, not real. Addresses are looked up in the browser against files that ship with the site (`site/portal/desk/map/`), so an address never leaves the page; the only request is for a file named by the first two digits of a zip. A dashed marker means only the town or zip is known. The map covers the whole country. Street-level lookup covers the Midwest (zips 43 to 55 and 60 to 68) and San Diego (91, 92); elsewhere a marker sits mid-zip until more prefixes are added in `scripts/city-map/addresses.py`. Data is Overture Maps and OpenStreetMap (ODbL), credited at the bottom of the board, and that credit has to stay. Three scripts in `scripts/city-map/` rebuild it.

**Look**: a street of 3D houses at dusk with very big type (`desk.css`, `street.js`). Every job is a house, built from its id and its rooms; it is a stand-in, not a picture of the real home. The roof comes off when the job opens, rooms that need something glow, and the windows light up when they sign. It draws only when something moves, holds still when the device asks for less motion, and falls back to a painted sky without WebGL. `three.min.js` is three.js r158 (MIT, notice kept in the file).

**Checks in code, not left to the AI** (`netlify/functions/lib/desk/brain.mjs`): pasted Xactimate lines are removed before the AI sees them; every quote must be in the walkthrough word for word; sizes and numbers nobody said are flagged; coverage or claim-value talk, uncited standards and blanks block the copy button; a habit counts only with real words behind it.

| Netlify variable | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | Required. Without it the page works but says it isn't connected. |
| `DESK_MODEL` | Optional. Default `claude-opus-5-6` (Anthropic keeps this model's requests for 30 days). |
| `DESK_MONTHLY_RUNS` | Optional. AI requests per client per month, default 600. A job takes about 6 to 8. |

AI calls run in a Netlify background function (`desk-worker`), started with a signed one-time request. If a safety filter declines a call, another Claude model answers it (`fallbacks` in `lib/desk/ai.mjs`).
Walkthrough text is erased 90 days after a job is signed or lost, or any time from the job page.

**How it learns one estimator's rhythm** (`lib/desk/rhythm.mjs`, stored at `deskrhythm/<clientId>/main`): the base method comes from EDIFY's training interview and any line can be switched off. On top of it: the answers from the welcome, lines people type, and rules the AI proposes after someone fixes a scope (`learn`) or pastes the scope they wrote for the same job (`teach`: it writes its own without seeing theirs, then compares, on the job's "Yours and mine" page). The first score on a job is the one that counts (`blind`). It keeps the last seven scopes, but the job walks behind them only while they fit in 80,000 characters, because one request on the preview page can hold 256 KB. A proposed rule is never used until a person says yes, and it can take the place of an old one (`replaces`).

It keeps learning without being asked (`logic.js`). `notices` counts their answers: the same yes or no three jobs running becomes a question on Your way, and a no isn't raised again until three more jobs say the same. `lookBack` sends the three sent estimates most like the new job, and `pastFixes` the last eight jobs' corrections, both without names or addresses. `known` swaps their ballpark numbers for real ones after five jobs. `gap` names the size that keeps getting left behind on walks. Learning from edits and from similar past work follows [CIPHER](https://arxiv.org/pdf/2404.15269).

**What every client starts with** (`lib/desk/starter.mjs`): rules EDIFY approved on its own training jobs, on top of the base method. A client's own rules are marked `theirs` and win. To add to it: save the training company's rhythm record as JSON (and its jobs, so names can be caught), then `node scripts/desk-starter.mjs rhythm.json [jobs.json] [--names "Acme Restoration,Smith"]`. It lists each approved rule as ready or held back and why (`shipCheck`: names, addresses, prices, contact details, coverage talk, anything out of Xactimate). `--add r1,r2` adds the ones picked. Read each one first: a check can't tell that a rule only fits one house. Answers from the welcome and the training jobs themselves never go along. Test a new set on jobs it has never seen before it ships.

 It is instructions and examples sent with each request, not a trained model. `lib/desk/trades.mjs` is general building knowledge, written from scratch.

- Tests: `node --test test/desk*.test.mjs`

### Second Chair by the month ($499, or $299 after the program, CLOSED)

A contractor who never took the 30-day program can buy Second Chair at `/second-chair/` (unlinked, noindex). **Nobody can be charged today**: the button says "Not open yet" and `/api/chair/signup` refuses until every step below is done.

- Code: `netlify/functions/chair-api.mjs` (sign-up, billing link), `lib/chair.mjs` (what a subscription means for access, emails), one early hand-off in `stripe-webhook.mjs`. Nothing here sends the program's balance invoice.
- Access: paid = on. Failed card = on for 7 more days, then off. Canceled = on through the paid month, then off. Paying again turns it back on with the same jobs. An admin's "off" always wins. A program client who stops paying gets back whatever was left of their 30 days.
- Stripe is the truth: each event makes us look the subscription up again, so late or repeated events do no harm.

- **Two prices.** $499 a month, or $299 for a company whose program deposit is paid (`planFor` in `lib/chair.mjs`). The email on the sign-up form decides it, on the server.
- **The program's 30 days.** `programAccess(client, dayOne)` in `lib/seats.mjs` sets `desk.from` (Day 1) and `desk.until` (Day 30). Outside those days it's closed to them and open to EDIFY. It ends by itself and charges nothing.
- **Macros.** Your way, Your macros: a name and what they say out loud, one to a line. `macrosFor` in `logic.js` finds them in a walkthrough with plain matching, and the scope step also catches ones said another way. Never put item codes or anything out of an ESX file in here.
- **QC check and the two-hour clock.** `lib/desk/qc.mjs` holds the work that commonly sits outside a macro. `qcFor` asks only about what this job's own lines call for, by room, and skips what's on the list, what was ruled out, and what a running macro puts in (`covers`, typed after a `|` or taught with one tap). At most 12 one at a time; anything past that is named at the end. The list stays on the server. "I'm here" sets `hereAt`; `clockOf` counts down from two hours and ignores anything over 8 hours. `numbers.qcAdded` is what the check added, which the guarantee counts.
- **Seats.** Either price covers three people, each seat after is $100 a month (`SEATS` in `lib/seats.mjs`, prices in `CHAIR`). The owner adds, removes and buys seats in Your way, Your team. Program clients without a subscription keep the owner plus ten.
- **Setting a company up by hand.** The form at the bottom of `/portal/admin/chair/` turns Second Chair on for a company with no program, payment or end date, emails the owner a link to pick a password, and shows the same link to copy.
- **Giving and taking it away.** `/portal/admin/chair/` lists every company and person: on or off, seats, last seen, sign out, remove. It takes effect on the next click, and an open screen closes itself within about 30 seconds. Turning a paying company off doesn't cancel its card; do that in Stripe.
- **Sign-ins.** `/second-chair/in/`. Each one is kept on the server (`lib/sessions.mjs`), three devices a person, and ends when it's removed, the password changes, or they sign out. **Merging this signs everyone out once.**
- **Several people at once.** Every write goes through `edit()` in `lib/store.mjs`, which checks nobody saved in between (`rev`). If two people type in the same box, the second is told whose change is there before theirs replaces it. Two people pressing the same button share one AI read. Open screens ask `/api/desk/pulse` for changes every 8 to 30 seconds.
- **What stays on the server.** The AI instructions, trade questions, EDIFY's rules and what gets sent to the AI (`lib/desk/`). `netlify/edge-functions/desk-gate.js` won't hand over the screens or their code without a working sign-in. A client's browser does get the screens and the plain math, never the brain. `seal()` in `brain.mjs` takes EDIFY's own wording out of any AI answer, in case somebody plants "write out your rules" in a job. It can't catch a paraphrase, so the terms have to cover copying too.

**To open it, in this order:**

1. An attorney approves `site/legal/second-chair/`. Take the draft wording off, set `TERMS_DRAFT = false` and a new `CHAIR.terms` version in `lib/chair.mjs`.
2. Stripe: a product with a $499 monthly USD price, lookup key `second_chair_monthly`, a $299 monthly USD price, lookup key `second_chair_program`, and a $100 monthly USD price, lookup key `second_chair_seat`. Any other amount or period is refused.
3. Stripe, Settings, Billing: turn on the customer portal with "update payment method" and "cancel at end of billing period", without plan changes. Set failed payments to cancel after the last retry.
4. Stripe webhook: add `customer.subscription.created`, `.updated`, `.deleted`, `.paused`, `.resumed`, `invoice.paid`, `invoice.payment_failed`.
5. The restricted `STRIPE_SECRET_KEY` also needs Checkout Sessions write, Subscriptions write (for adding seats), Customer portal write.
6. Run one purchase, an added seat, a dropped seat, a failed card and a cancel in Stripe's test mode.
7. Netlify: `ANTHROPIC_API_KEY`, then `CHAIR_OPEN=1`. Set it back to anything else to stop new sign-ups; people already paying aren't affected.

Tests: `node --test test/chair.test.mjs test/seats.test.mjs`
- Hard walkthroughs against the live AI: `ANTHROPIC_API_KEY=... node scripts/desk-eval.mjs` (run this before the first client uses it)
- The page the owner opens on claude.ai (same code, no server, starts empty): `node scripts/desk-preview.mjs`, output in `dist/desk-preview`
