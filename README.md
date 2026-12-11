# EDIFY site

Netlify deploys this repo from `main`. Pages live in `site/`.

- `site/index.html`: main one-page site (form `check-request`)
- `site/calculator/`: free estimating health calculator (form `calculator`)
- `site/welcome/`: post-payment page (Stripe success URL). Holds the `onboarding` form: Pre-30-Day Audit intake + agreement signature.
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
2. Payment Link > require customers to accept terms, with the terms URL set to `https://edifyconstructionservices.com/legal/agreement/` (Settings > Public details).
3. Developers > Webhooks > Add endpoint `https://edifyconstructionservices.com/.netlify/functions/stripe-webhook`, event `checkout.session.completed`. Put its signing secret in Netlify as `STRIPE_WEBHOOK_SECRET`, then redeploy.

Optional Brevo contact attributes (Contacts > Settings > Attributes) so every answer is saved on the contact: COMPANY, PHONE, CITY_STATE, ROLE, ESTIMATORS, ESTIMATES_PER_MONTH, REVENUE_5K_100K, SOFTWARE, INSURANCE_SHARE, BOTTLENECK, HOURS_TO_SUBMIT, CLOSE_RATE, GROSS_MARGIN, GRADE, SCORE, SOURCE. If they are missing, the contact is still saved with email and first name, and the full answers are in Netlify Forms and the copy email.

Report copy and scoring live in `netlify/functions/lib/report.mjs` and must match `site/calculator/index.html`.
