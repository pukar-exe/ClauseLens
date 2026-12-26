# ClauseLens 1.2 — completed integration

Explains terms and privacy policies in plain English. It has a website, a Chrome extension and a small server. The results are informational summaries, **not legal advice**.

The website and the extension also work **without** the server. The server adds AI, accounts and saved records.

## Start everything (VS Code)

You need [Node.js](https://nodejs.org) **24 LTS** (22.13 is the minimum). Check it with `node -v`.

Open this folder in VS Code, then open the terminal with **Terminal → New Terminal**:

```
npm ci
if not exist server\.env copy server\.env.example server\.env
npm start
```
On Mac or Linux, run `cp -n server/.env.example server/.env` instead of the Windows copy command. Then open **http://localhost:3000**. Stop the server with `Ctrl + C`.

**Turn on the AI (optional).** Make a key at https://aistudio.google.com/apikey, write it in `server/.env` after `GEMINI_API_KEY=`, set `GEMINI_MODEL` to an available model, and restart the server. Never put the key anywhere else.

**Load the extension**
1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Open a policy page and click the ClauseLens icon.

**Run the tests:** `npm test` from the root. The optional `tests/browser-ui.js` requires Playwright and full Chrome/Chromium. `tests/website-smoke.js` tests the website in Chromium, and `tests/postgres-smoke.js` tests the schema using PGlite.

## After you change something

| You changed | Do this |
|---|---|
| `shared/` or `web/` | `node sync-extension.js` in the main folder, then reload the extension and restart the server |
| `extension/` | Press reload on `chrome://extensions` |
| `server/` | Stop and start the server |

Never edit `extension/shared` or `extension/web`. They are copies and will be overwritten.

## Where things are

| File | Job |
|---|---|
| `shared/config.js` | All settings, also for the score |
| `shared/schema.js` | The shape of a report, the score, cleaning of addresses |
| `shared/localEngine.js` | The rules, and how "not" and "but" are understood |
| `shared/provider.js` | Local rules, own AI key or server. Checks AI answers |
| `shared/records.js` | Rules for accounts, agreements and archives. Compares two policies |
| `extension/background.js` | Does the work, also when the popup is closed |
| `extension/content.js` | Reads and highlights a page |
| `extension/smartguard.js` | Notices agreements on websites you allowed |
| `extension/storage.js` | Saves records on this computer |
| `extension/popup.js` | The small window |
| `server/server.js` | Starts the server, decides who may use it |
| `server/analyze.js` | `POST /analyze` and Gemini |
| `server/auth.js`, `records.js`, `database.js` | Logins, private records, SQLite or Supabase PostgreSQL |
| `tests/` | Automatic tests |

| Document | For |
|---|---|
| `API.md` | Every address of the server |
| `FRONTEND_CONTRACT.md` | IDs, classes and keys that must not change |
| `FRONTEND_INTEGRATION.md` | Original proposed frontend integration (historical handoff) |
| `GIT_GUIDE.md` | Branches and safe merging |

## How it works

```
Website or popup → runAnalysis() → a provider (local rules, own AI, or our server) → createReport() → screen
```

**The important functions**

- `runAnalysis()` checks the length, asks the provider, and uses the local rules if the network fails.
- `findClauses()` compares every sentence with every rule.
- `judgeMatch()` decides what a match means: yes, no, or unclear. For "We do not sell X, but we may sell Y" it only looks at the words after "but", so Y is a risk and X is not.
- `checkAiClauses()` throws away AI findings whose quote is not in the policy, or that say the opposite of the quoted sentence.
- `createReport()` cleans everything, removes doubles and works out the score.
- `readTab()` finds the real policy on a page, without menus, adverts and hidden text.
- `comparePolicies()` finds added, removed and changed sentences between two versions.
- `makeRequireLogin()` runs before every private address. The user's id is then part of every database question, so nobody can see the records of others.

## The score

1. The **worst** finding decides the row: high starts at 67, medium at 34, low at 5.
2. Every other finding adds points: high 6, medium 2, low 1.
3. The score never leaves its row (high 67–100, medium 34–66, low 1–33).

So one high finding is always "high risk", and good points never lower the score. The numbers are in `shared/config.js`.

There is **no score** when nothing risky was found, the text is not English, it does not look like a policy, or only a part was read and nothing serious was found. "We found nothing" is not the same as "it is safe".

**Limits:** the score counts known patterns. It does not know the law in your country, or which point matters most to you. Two policies with the same score can be very different.

## Why these four packages

| Package | Why |
|---|---|
| `express` | Handles web addresses and JSON |
| `bcryptjs` | Turns passwords into safe hashes. Never write this yourself |
| `express-rate-limit` | Local rate-limit middleware |
| `pg` | Connects the same API to Supabase PostgreSQL |

SQLite is a part of Node.js. On Node 22 it shows an "ExperimentalWarning". That is normal.

## Privacy

- The extension reads a page only when you click, or on websites where you turned on Smart Guard.
- Nothing is sent to the server before you tick the box. Only the site name is sent, never the full address.
- The server does not save or log policy texts from `/analyze`.
- Records on your computer are **not encrypted**. Passwords for other websites, codes and cookies are not captured. The login API saves only a password hash and a session-token hash. Do not put secrets in free-text notes or policy text.
- `exportEverything()` and `deleteEverything()` handle the data on the computer, `GET /export` and `DELETE /account` the online copy. Their buttons are available in My records and the online dashboard.

**Permissions:** `activeTab` and `scripting` read the page you click on, `storage` saves reports. Access to a website is optional, and Chrome asks for each one.

## Common errors

| You see | Do this |
|---|---|
| `Cannot find module 'express'` | Run `npm ci` from the root |
| `No such built-in module: node:sqlite` or `bad option: --env-file-if-exists` | Your Node.js is too old. Install version 24 |
| `EADDRINUSE` | The server runs already in another terminal. Close that one |
| "We could not reach the service" | Start the server. The result then came from the local rules |
| `This website may not use the server` or a CORS error | Add the address to `ALLOWED_ORIGINS` in `.env` and restart |
| `Gemini answered with status 400` or `403` | Check the key. Status `404` means the model name is wrong or too old |
| PowerShell does not run `npm` | Use the "Command Prompt" terminal in VS Code |
| The extension shows old behavior | Run `node sync-extension.js` and press reload |

## Going online

See [DEPLOYMENT.md](DEPLOYMENT.md) for the Supabase SQL, environment variables,
Vercel preview setup, Git collaboration and extension packaging. SQLite remains
available for local testing, not for Vercel. The actual Supabase project and
Vercel deployment require your own credentials and live verification.

The `completed` branch extends the original `ui-example` and `integration`
branches. The other branches are untouched. New account and dashboard screens
use the original colors and fonts. The original stylesheet and DOM IDs are
preserved. See [CHANGES.md](CHANGES.md) for the review and test results.

## Known limits

- The local rules understand English only and can miss unusual wording.
- PDFs, pages behind a login and frames from other websites cannot be read. Paste the text instead.
- Texts of more than 300,000 characters are only read by the local rules.
- An API key typed into any web page can be seen by other browser extensions you installed. Use a key with a spending limit.
- Smart Guard knows English pages only.
- Earlier agreements and registrations must be entered manually. The extension does not know past decisions or save other sites' passwords.
- Online sign-up is not email verification or Google sign-in. Password recovery and production contact/retention details still need implementation/approval for public launch.
- Real Chrome extension testing and real-site checks are required before publishing.
