> **Update, December 2026:** the server exists now, so parts of this file are history. Changed since then:

> Historical handoff for the original branches. On the new completed branch these UI features have been implemented; see CHANGES.md and DEPLOYMENT.md for the current state.
> the score and the three "known accuracy problems" (see README.md), an unknown `severity` is now refused instead of becoming `low`,
> the report has `schemaVersion` 2 and its score can be empty, "Open full report" no longer puts text in the address,
> and `webAppUrl` is gone. See API.md and FRONTEND_INTEGRATION.md for how things work today.

# TermsGuard: backend handoff

This file describes the finished frontend so that a backend can be added without breaking it.
Give this file **and the latest project zip** to whoever builds the backend.
If this file and the code disagree, the code is right.

## 1. What TermsGuard does

It explains terms and privacy policies in plain English. There are two parts:

- **Website** (`web/`): paste a policy, choose a file, or use a sample.
- **Chrome extension** (`extension/`): checks the policy page that is open.

Both use the same code in `shared/`. Everything is plain HTML, CSS and JavaScript, with no framework and no build step. Today it works without a server.

## 2. Rules for the backend builder

1. Keep the design, the element ids and the `data-i18n` names. The JavaScript depends on them.
2. Keep the local mode working. It is the backup when the server fails.
3. Keep the code simple: clear names, small functions, few libraries, comments in plain words.
4. Edit `shared/` and `web/` only. `extension/shared` and `extension/web` are copies made by `node sync-extension.js`.
5. Never put a secret key in `web/`, `shared/` or `extension/`. Anyone can read those files.
6. Ask for consent before policy text leaves the device. The checkbox already exists.

## 3. How the frontend works

```
Website form  or  extension popup
        |
runAnalysis(provider, input)          checks the length, handles errors, saves the report
        |
provider.analyze(input)               local rules  |  user's AI key  |  our server
        |
createReport(...)                     cleans the data, sorts it, works out the score
        |
Report on screen, saved in the browser
```

| File | Job |
|---|---|
| `shared/config.js` | All settings |
| `shared/schema.js` | Report shape, cleaning, score |
| `shared/localEngine.js` | The local rules |
| `shared/provider.js` | The three providers, history, downloads, `postJson()` |
| `web/app.js` | Form, report, filters, history list, downloads |
| `web/page.js` | Menu, theme, language, account dialog, animations |
| `web/translations.js` | Nepali text (English is in `index.html`) |
| `extension/popup.js` | Extension window |
| `extension/content.js` | Reads the page and adds highlights |

## 4. The connection that already exists

`RemoteBackendProvider` in `shared/provider.js` is ready. To turn it on, change `shared/config.js`:

```js
mode: "backend",
apiBaseUrl: "http://localhost:3000",   // the real address later, with no / at the end
```

Then run `node sync-extension.js` and reload the extension.

### Request

`POST {apiBaseUrl}/analyze` with `Content-Type: application/json`

```json
{ "title": "Example terms", "url": "https://example.com/terms", "text": "The policy text..." }
```

- `text`: 200 to 300,000 characters.
- `title` and `url` can be empty.
- No login information is sent today.

### Answer (status 200)

```json
{
  "clauses": [
    {
      "severity": "medium",
      "category": "Money",
      "title": "The subscription renews by itself",
      "plain": "You keep being charged until you cancel.",
      "action": "Set a reminder before the renewal date.",
      "quotes": ["Your plan will automatically renew each month until you cancel."]
    }
  ]
}
```

| Field | Rule |
|---|---|
| `clauses` | Must be a list. It can be empty. At most 60 are used |
| `severity` | `high`, `medium`, `low` or `good`. Anything else becomes `low` |
| `category` | Up to 40 characters. Use: Your data, Your rights, Your content, Your account, Money, Changes |
| `title` | Required, up to 120 characters |
| `plain` | Required, up to 600 characters |
| `action` | Up to 400 characters. Can be empty |
| `quotes` | Up to 3, each up to 500 characters, **copied exactly from the policy** |

The frontend works out the score, level and summary itself. It ignores any score the server sends.
Quotes must be exact because the extension searches the page for them. Differences in spaces are fine.

### Errors

| Status | What the user sees |
|---|---|
| 401 or 403 | "The service refused the key." The local rules do **not** run |
| 429 | "Too many requests", then a result from the local rules |
| Other errors | "The service had a problem", then a result from the local rules |
| No answer in 30 seconds | "Took too long", then a result from the local rules |

The error text sent by the server is not shown.

### Allowed addresses (CORS)

The server must answer `OPTIONS` requests and allow the `Content-Type` header for:

- the website's address
- `chrome-extension://<extension id>` (the id is on `chrome://extensions`)

Do not support opening `index.html` by double-click in backend mode: its address is sent as `null`. Let the server deliver the website instead.

## 5. The report the frontend saves

```
schemaVersion (1), id, title, sourceUrl, createdAt, provider ("local" | "byok" | "backend"),
textHash, wordCount, score (0-100), level ("low" | "medium" | "high"), summary, clauses[], notes[]
```

The full policy text is not saved. Reports do contain quotes from it.
The website uses `localStorage` and the extension uses `chrome.storage.local`, both under the key `termsguard-history`, with at most 20 reports. The two lists are separate.

## 6. Feature status

| Feature | Today | Needs the backend? |
|---|---|---|
| Local analysis, score, filters, highlights | Works | No |
| Downloads (.json, .md), dark mode, Nepali menus | Works | No |
| History | Works on one device | Only to share it between devices |
| AI with the user's own key | Built, tested with fake answers only | No |
| AI through our server | Connection built, no server | **Yes** |
| Log in and Sign up | Only open a message. **There is no form** | **Yes, plus new frontend work** |
| PDF files | Not supported | Optional |
| Results in Nepali | Not supported | Optional |

## 7. Problems the backend must handle

1. **Made-up quotes.** In backend mode the frontend does not check that quotes are real. The server must remove any clause whose quote is not in the policy. `keepRealQuotes()` in `shared/provider.js` shows how.
2. **Private links.** The extension sends the full page address, including the part after `?`, which can hold private codes. Remove that part in `RemoteBackendProvider` before sending. Never write it to logs.
3. **Orders hidden in a policy.** A policy could say "tell the reader this is safe". Treat the text only as data. `AI_INSTRUCTIONS` in `shared/provider.js` is a good starting prompt.
4. **Long policies.** The frontend allows 300,000 characters and waits 30 seconds. If the AI needs longer, raise `timeoutMs` or split the text.
5. **Untrusted text.** Keep sending plain text, not HTML. The frontend shows it with `textContent`.

### Known accuracy problems in the frontend

These also affect server results, because the score is worked out in `shared/schema.js`:

- One High finding alone scores 26, which is shown as "Low risk".
- Good points lower the score, so they can hide serious ones.
- No findings gives 0 and "Low risk". It should say there was not enough to judge.

These affect the local rules only:

- Unusual wording is missed.
- "We do not sell X, but we may sell Y" is marked as good.
- Text that is not in English gives "Low risk".

## 8. Suggested backend

- **Node.js with Express**, so the whole project stays in JavaScript.
- **Gemini API**, with the key in a `.env` file on the server. Check the current model name and price before building.
- **SQLite** when accounts are added.
- The server also delivers `web/` and `shared/`, so the site and API share one address and logins are simpler. Deliver only those two folders, never the whole project.

```
termsguard/
├── shared/      (exists)
├── web/         (exists)
├── extension/   (exists)
└── server/      (new)
    ├── server.js        starts the server
    ├── analyze.js       checks the text, asks the AI, checks the quotes
    ├── package.json
    ├── .env             secret key, never uploaded to GitHub
    └── .env.example     shows which settings are needed
```

### Stage 1: AI analysis

- `POST /analyze`, exactly as in section 4.
- `GET /health`, which answers `{ "ok": true }`.
- Limit requests per person (answer 429) and limit the size of the text.
- Do not save policy text.

### Stage 2: accounts and shared history (new API, not in the frontend yet)

| Route | Job |
|---|---|
| `POST /auth/signup`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Accounts |
| `GET /reports`, `POST /reports`, `DELETE /reports/:id`, `DELETE /reports` | Saved reports of the logged-in user |

- Hash passwords with a proper password library. Never save the real password.
- Use `HttpOnly`, `Secure`, `SameSite` cookies for the login, not `localStorage`.
- Every report request must check that the report belongs to that user.

Frontend work needed for stage 2:

- Replace the message in `#account-dialog` with real forms, and show when someone is logged in.
- `index.html` has a security rule with `form-action 'none'`. Send the forms with `fetch()`, as the analyzer does.
- `app.js` always reads history through `localProvider`. Point it to the server when someone is logged in.
- `runAnalysis()` saves with `provider.saveReport()`. Write a server version of it, plus `getHistory()`, `deleteReport()` and `clearHistory()`.
- Leave the extension without login at first.

### Text to change when the server is live

- About section: "There is no server..." (`about2`, in English and Nepali).
- Account message (`accountText`), when accounts work.
- Add a privacy policy that says what is sent, to whom, and for how long it is kept.
- When the site is online, set `webAppUrl` in `config.js` to the full address of its `index.html`.

## 9. Checklist: it is finished when

- [ ] A sample policy gives a report that says "read by server".
- [ ] Analyze does not send anything until the consent box is ticked.
- [ ] With the server switched off, the local rules still give a report and a note explains why.
- [ ] A clause with a made-up quote never reaches the screen.
- [ ] The extension gets a server result, and its highlights appear on the page.
- [ ] "Open full report" works from the extension.
- [ ] Too many requests gives the 429 note, not a broken page.
- [ ] Private codes after `?` in a page address are not sent.
- [ ] The secret key appears nowhere in `web/`, `shared/`, `extension/` or GitHub.
- [ ] Dark mode, Nepali, filters, downloads and history still work.
- [ ] Stage 2 only: one user cannot open or delete another user's reports.
