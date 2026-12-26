# ClauseLens deployment steps (Vercel + Supabase)

This project still runs locally using SQLite. Supabase is optional locally and required on Vercel.
The original website layout and existing API URLs, element IDs and storage keys were preserved.
Only account/records interfaces, brand text, and extension controls were added or updated.

## 1. Local testing (Windows CMD)
Extract the project, open its root in VS Code, select Command Prompt, and run:
```
npm ci
npm test
if not exist server\.env copy server\.env.example server\.env
npm start
```
Open http://localhost:3000, register a test account, and open My records.
To use the extension, open chrome://extensions, turn on Developer mode, and Load unpacked from extension/.
All local data is SQLite (server/clauselens.db) or browser storage. It is NOT automatically migrated to online storage.
Use the extension's explicit Copy to my ClauseLens account action after logging in.
Do not upload a SQLite database, .env, or any API keys to Git.

## 2. Supabase
Create a Supabase project. Open its SQL Editor, paste server/supabase.sql, and Run.
Use the project's Connect dialog to obtain the **transaction pooler** PostgreSQL connection string (port 6543).
The server uses its private schema and parameterized SQL; no database URL or key goes into the frontend.
Keep the database connection string secret. Set DATABASE_URL in server/.env for local testing of the actual Supabase project.
Use the Supabase CA certificate if your TLS certificate requires it; supply DATABASE_CA_CERT as PEM (literal backslash-n accepted) rather than turning off certificate verification.
Create a test registration and verify persistence across server restarts.
The private schema is not intended for Supabase Data API exposure; do not add it to exposed schemas.

## 3. Git and Vercel
Share changes with your frontend teammate on the completed branch. Do not force-push or replace your existing remote history.
Import your team's repository in Vercel, select its root (not server/) and the Express framework preset.
Root package.json, app.js, build.js and vercel.json prepare the Express backend and generate public/ for the CDN.
Add environment variables in the Vercel dashboard:
- DATABASE_URL: the Supabase transaction pooler URL.
- SESSION_SECRET: a fresh random secret. Generate with node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
- NODE_ENV: production (Secure cookies).
- ALLOWED_ORIGINS: exact HTTPS production domain(s) and, later, the Chrome extension origin. No wildcards.
- DATABASE_CA_CERT: if necessary, the database CA certificate.
- GEMINI_API_KEY and GEMINI_MODEL: optional, only after choosing and confirming an available model.
Vercel preview and project hostnames are allowed from Vercel's environment. Set the custom production domain explicitly.
Deploy a preview. Visit /health (must answer {"ok":true}), open the homepage, create a test account,
check saving, editing, exporting and deleting records, and test after a new deployment.
Do not promote to public production until these tests pass.
References: https://vercel.com/docs/frameworks/backend/express and https://supabase.com/docs/guides/database/connecting-to-postgres

## 4. Extension production packaging
Set apiBaseUrl in shared/config.js to your final HTTPS deployment URL.
Run node sync-extension.js. Reload the unpacked extension.
Run node package-extension.js. Zip the contents of the generated release/termsguard-extension directory.
The store will assign a production ID; add chrome-extension://THAT_ID in ALLOWED_ORIGINS.
Test on representative real policies with user permission. Test cross-origin policy links, blocked pages,
partial reading, prompt detection, opt-in and revocation, and online record copy from a real browser.
The extension makes reminders; it does not press accept/decline, capture credentials, or prove a registration happened.
Complete the privacy notice with your contact, actual hosting and retention details before submission.
Online account authentication currently uses password hashes and sessions, not Google OAuth or verified emails.
Email verification/password recovery, live provider configuration, real-site validation, store review and public launch remain operator tasks.
