# Frontend contract

What the JavaScript needs from the frontend, taken from the original project. `npm test` checks this automatically (`tests/contract.test.js`).

**The rule:** new things may be added freely. Renaming or removing something from this list breaks the app, so both developers must agree first.

## Who owns what

| Frontend developer | Backend developer | Both, talk first |
|---|---|---|
| `web/index.html`, `web/styles.css` | `server/` | `shared/` |
| `web/page.js`, `theme.js`, `samples.js` | `extension/*.js`, `manifest.json` | `web/app.js` |
| `web/translations.js`, `logo.svg`, `fonts/` | `tests/` | |
| `extension/popup.html`, `popup.css` | `API.md` | |

`extension/shared/` and `extension/web/` belong to nobody. `node sync-extension.js` makes them.

## IDs in `web/index.html`

| ID | Used by | For |
|---|---|---|
| `analyzer-form` | `app.js` | Reads the fields and the chosen `mode` (`local`, `byok`, `backend`) |
| `policy-title`, `policy-text`, `character-count` | `fillForm()`, `updateCharacterCount()`, `analyze()` | Policy name, text, counter |
| `policy-file` | `app.js`, its `change` event | File upload |
| `backend-choice` | `app.js` | Appears when `apiBaseUrl` is set |
| `byok-settings`, `byok-endpoint`, `byok-model`, `byok-key` | `updateModeFields()`, `analyze()` | The user's own AI |
| `consent-row`, `consent` | `updateModeFields()`, `analyze()` | Permission to send the text |
| `analyze-button`, `form-message` | `analyze()`, `showMessage()` | Start button, messages and errors |
| `report`, `report-title`, `report-meta`, `report-summary`, `report-notes` | `showReport()`, `drawReport()` | The report |
| `score`, `score-number`, `score-level` | `drawReport()` | Ring. Uses `data-level` and the CSS variable `--score` |
| `filters`, `clause-list` | `drawFilters()`, `drawClauses()` | Severity filters and findings |
| `export-json`, `export-md` | `downloadReport()` | Downloads |
| `history`, `history-list`, `clear-history` | `showHistory()` | Saved reports |
| `menu-button`, `menu`, `nav-links` | `page.js`: `setMenuOpen()`, `updateActiveLink()` | Menu |
| `theme-button`, `language-select` | `page.js` | Dark mode, language |
| `account-dialog`, `account-title` | `page.js` | Log in / Sign up message |
| `home`, `analyzer`, `features`, `how`, `extension`, `about` | Menu links | Sections |
| `icon-...` (12), `shape-color` | `<use href="#...">` in the HTML | Drawings |

**IDs in `extension/popup.html`:** `message`, `consent-row`, `consent`, `result`, `score`, `level`, `clauses`, `analyze`, `actions`, `highlight`, `open-web`, `reset`.

**Attributes:** `data-sample` (`harsh`, `kind`), `data-account` (`login`, `signup`), `data-i18n` (76 keys), `data-theme` on `<html>`.

## CSS classes that JavaScript uses

- **Findings:** `clause`, `clause-label`, `clause-meaning`, `clause-action`, `clause-original`, `original-label`, `severity`, `severity-high`, `severity-medium`, `severity-low`, `severity-good`
- **Lists and buttons:** `filter`, `history-open`, `history-score`, `plain-button`
- **States:** `is-error`, `is-open`, `is-visible`, `fade-in`

## Scripts

`index.html` must load them in this order: `config.js`, `schema.js`, `localEngine.js`, `provider.js`, `translations.js`, `samples.js`, `page.js`, `app.js`. `theme.js` is in the `<head>`.

The security rule (CSP) in `index.html` allows only our own scripts, and `form-action 'none'` blocks normal form sending. New forms need `event.preventDefault()`.

## Functions the pages call

| Function | From | Gives back |
|---|---|---|
| `createProvider(mode, storage, settings)` | `provider.js` | Local rules, own AI, or our server |
| `runAnalysis(provider, input)` | `provider.js` | A report. Throws an `AnalyzerError` with `code` and `message` |
| `getHistory()`, `deleteReport(id)`, `clearHistory()`, `exportReport(report, format)`, `summarize(report)` | the provider | As before |
| `countBySeverity(clauses)`, `SEVERITIES` | `schema.js` | For the filters |

None of these names or parameters changed.

## A report

```
schemaVersion, id, title, sourceUrl, createdAt, provider, textHash, wordCount,
score, level, summary, clauses[], notes[],     ← as before
analysisStatus, sections                       ← new, may be ignored
```

**One thing changed:** `score` can be `null`, and `level` can be `"unknown"`. That means "we do not know enough". It used to be a wrong `0` and "Low risk".

| `analysisStatus` | Meaning |
|---|---|
| `complete` | The whole submitted text was read, and there are points to check |
| `no-known-risks` | Read, but nothing found. This does not mean "safe" |
| `partial` | Something could not be read |
| `incomplete` | This does not look like a policy |
| `unsupported-language` | The local rules cannot read this language |

`summary` and `notes` already explain this in words, so the page needs no new element.

## Requests of the original frontend

Only one: `POST {apiBaseUrl}/analyze` with `{ title, url, text }`. It expects `{ clauses: [...] }`. See `API.md`.

| Status | What the page does |
|---|---|
| 401, 403 | Shows the error and does not use the local rules |
| 429, 5xx, no answer in 30 seconds | Uses the local rules and adds a note |

## Saved data

| Key | Where | What |
|---|---|---|
| `termsguard-history` | `localStorage` on the website, `chrome.storage.local` in the extension | At most 20 reports. Old reports get a corrected score when they are opened |
| `termsguard-theme`, `termsguard-language` | `localStorage` | `light` / `dark`, `en` / `ne` |
| `clauselens-footprints`, `clauselens-agreements`, `clauselens-smartguard` | `chrome.storage.local` | New, extension only |
| `clauselens-archive` | IndexedDB of the extension | New, archived policies |

## Behavior that must stay

- **Local** is chosen first. Nothing is sent before the consent box is ticked, and changing the mode clears the tick.
- Policy text is shown with `textContent`, never `innerHTML`.
- Everything works without a server.
- Theme and language are remembered.
