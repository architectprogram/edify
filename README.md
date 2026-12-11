# EDIFY site

Netlify deploys this repo from `main`. Pages live in `site/`.

- `site/index.html`: main one-page site (form `check-request`)
- `site/calculator/`: free estimating health calculator (form `calculator`)
- `netlify/functions/submission-created.mjs`: runs on every form submission. For the calculator it builds the custom PDF report (`lib/report.mjs`), emails it to the lead with Brevo, saves the lead as a Brevo contact, and emails EDIFY a copy.

## Netlify environment variables (Site configuration > Environment variables)

| Name | Required | Value |
|---|---|---|
| `BREVO_API_KEY` | yes | Brevo > SMTP & API > API keys |
| `SENDER_EMAIL` | yes | A sender verified in Brevo, e.g. `hello@edifyconstructionservices.com` |
| `SENDER_NAME` | no | Defaults to `EDIFY` |
| `BREVO_LIST_ID` | no | Number of the Brevo list for calculator leads |
| `NOTIFY_EMAIL` | no | Where you get a copy of every lead and report |
| `BOOK_URL` | no | Booking link (Calendly) used in the email and PDF |

Optional Brevo contact attributes (Contacts > Settings > Attributes) so every answer is saved on the contact: COMPANY, PHONE, CITY_STATE, ROLE, ESTIMATORS, ESTIMATES_PER_MONTH, REVENUE_5K_100K, SOFTWARE, INSURANCE_SHARE, BOTTLENECK, HOURS_TO_SUBMIT, CLOSE_RATE, GROSS_MARGIN, GRADE, SCORE, SOURCE. If they are missing, the contact is still saved with email and first name, and the full answers are in Netlify Forms and the copy email.

Report copy and scoring live in `netlify/functions/lib/report.mjs` and must match `site/calculator/index.html`.
