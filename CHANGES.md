# ClauseLens 1.2 — Integration and corrections

## What changed
- New `completed` branch, based on the existing integration/example work. The original branches remain unchanged.
- Original website stylesheet, visual layout, IDs, stored-data keys and API route names are retained. Visible product text now says ClauseLens.
- Website log in, sign up, online report saving and the digital footprint dashboard are connected to existing APIs.
- The dashboard shows registered sites, manually entered account/email/phone/date details, accepted/declined/unconfirmed decisions, archived policy versions, comparisons, reports, export and account deletion.
- Optional local-copy-to-online workflow preserves linked policy IDs and requires explicit user confirmation.
- Chrome popup exposes analysis, highlights, linked policy analysis, archiving, decision logging and Smart Guard. Decision logging can include the exact policy copy if the user ticks the box.
- Smart Guard has a small non-blocking, on-page reminder on individually permitted sites. It cannot confirm another site's transaction or click accept/decline for the user.
- AI and local results are reconciled: confirmed high/medium risks cannot be replaced by lower-risk AI findings. No known risks is not a safety guarantee.
- SQLite remains usable locally; PostgreSQL adapter, private schema, shared serverless rate counters, Vercel entry/build configuration and setup instructions added.
- Privacy notice draft and deployment guide included. External-service passwords, payment information and OTPs are not collected; users should not enter secrets in notes or submitted text.

## Important files in beginner language
| File | What it does |
| --- | --- |
| web/account.js | Sends the login/signup form to the backend and controls account navigation |
| web/dashboard.js | Fetches the logged-in user's records and connects buttons to the API |
| web/account.css | Styles the new account and dashboard screens without changing styles.css |
| extension/guard-ui.js | Shows a reminder before an agreement on an opted-in site |
| shared/provider.js | Chooses local/AI/server analysis and keeps confirmed risky findings |
| server/database.js | Uses SQLite locally, or PostgreSQL when DATABASE_URL is configured |
| server/supabase.sql | Creates private tables in Supabase; run before using the online database |
| app.js, build.js, vercel.json | Prepare the root project for hosting |
| DEPLOYMENT.md | Local commands, Supabase setup, Git and Vercel launch checklist |

## Verification
- 114 automated tests passed (no failures or skips), including backend and frontend contract tests and mocked AI regression tests.
- Real headless Chromium website smoke test passed: signup, login, footprint creation and editing, agreement history, report saving, export, logout, deletion, mobile width and no page errors.
- Embedded PostgreSQL (PGlite) smoke test passed: schema execution twice, API calls, account isolation, duplicate handling, counters and cascade deletion.
- Floating reminder rendered and cleared in Chromium using a simulated extension interface; form values were left unchanged.
- Original web/styles.css remains byte-identical to the frontend branch.
- Vercel static website build was executed locally.

## Remaining external verification
The full Chrome extension UI suite needs a full Chrome/Chromium installation; this environment's browser download was blocked and its headless shell did not load extensions. Do not treat the simulated reminder test as end-to-end extension validation.
The actual Supabase service, network TLS, Vercel deployment and Gemini calls were not tested live. No cloud credentials are included. DEPLOYMENT.md has the setup and verification steps.
Online email verification, password recovery and optional Google sign-in are not implemented. Do not launch publicly until account lifecycle, privacy contacts/retention, actual policies, Chrome permissions and Chrome Web Store review are addressed.
No automatic recovery of pre-installation agreements is possible: older registrations and decisions must be supplied by the user. The new dashboard screens are English; the original website retains its existing English/Nepali switch.

## Running the optional tests
Run from the project root. The main tests need only npm ci.
- `npm install --no-save playwright` and `npx playwright install chromium`
- `node tests/website-smoke.js`, `node tests/guard-ui-smoke.js`, `node tests/browser-ui.js`
- For SQL smoke: `npm install --no-save @electric-sql/pglite` then `node tests/postgres-smoke.js`
These extra test dependencies are not included in the production package.
