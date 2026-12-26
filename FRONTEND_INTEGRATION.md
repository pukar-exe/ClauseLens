# Frontend integration guide

> Historical handoff for the original branches. On the new completed branch these UI features have been implemented; see CHANGES.md and DEPLOYMENT.md for the current state.

For the frontend developer. The design is yours: this file says what the backend offers and what it needs. It does not tell you how things should look.

## A. Overview

| Feature | Backend | Frontend |
|---|---|---|
| Analysis by the server | Ready | **Works with your page already** |
| Missing score, consent text, full report | Ready | Three small changes **waiting for your approval** (part B) |
| Log in and sign up | Ready | Forms needed (D1) |
| Reports in the account | Ready | Buttons and list needed (D2) |
| Digital footprint | Ready | Dashboard needed (D3) |
| Agreements | Ready | Dashboard needed (D4) |
| Archive and compare policies | Ready | Dashboard needed (D5) |
| Export and delete data | Ready | Buttons needed (D6) |
| Smart Guard | Ready | Notification and on/off button needed (D7) |

On the `backend` branch, every file in `web/` is exactly your original.

**One visible effect:** `shared/config.js` now has a server address, so your existing choice "TermsGuard server" (`backend-choice`) appears and the form gets one line longer. To hide it, set `apiBaseUrl: ""`.

## B. Changes that need your approval

They are on the `integration` branch, one commit each. See one with `git show <commit>`. Refuse one with `git revert <commit>`.

### Proposal 1: show a missing score safely
- **Why:** the score can now be `null`. Without this change the ring disappears and the history shows "null/100".
- **Files:** `web/app.js` (3 lines in `drawReport()` and `showHistory()`), `web/translations.js` (new key `level-unknown`)
- **Looks like:** your ring, empty and grey, with "–". No CSS changes.

### Proposal 2: name the server in the consent text
- **Why:** people must know who gets their text before they agree. "Off my device" does not mention the server or Google Gemini.
- **Files:** `web/app.js` (new function `updateConsentText()`), `web/translations.js` (new key `consentBackend`)
- **Looks like:** the same checkbox with a longer text, only when the server is chosen. The text for the own AI key stays.
- **If you refuse:** do not put the server online with AI until there is another clear text.

### Proposal 3: open the exact report from the extension
- **Why:** the old way put the whole policy into the address and analyzed it a second time, sometimes with another result.
- **File:** `web/app.js` (the inside of `openHandoff()`)
- **If you refuse:** the button opens your page with the report on top of the "Saved" list, and the user clicks it.

### Texts that are not true any more
I did **not** change these. Please decide, and check the Nepali.

| Key | Problem | Idea in English | Idea in Nepali |
|---|---|---|---|
| `f2Text` | Good points do not lower the score now | One number from 0 to 100. The most serious finding decides the level. | ० देखि १०० सम्मको एउटा अंक। सबैभन्दा गम्भीर बुँदाले स्तर तय गर्छ। |
| `about2` | There is a server now | Your text stays in this browser unless you choose AI or the TermsGuard server. | तपाईंले AI वा TermsGuard सर्भर नछानेसम्म पाठ यही ब्राउजरमा रहन्छ। |
| `cardText` | We can never promise "safe" | No known risks were found in this text. | यो पाठमा चिनिएको जोखिम भेटिएन। |
| `accountText` | Only when the login forms are ready | (remove) | (हटाउनुहोस्) |

The website also needs a **privacy policy** before it goes online.

## C. One place for all server calls

Never write your own `fetch()`. `shared/provider.js` is on your page already and has everything:

```js
const account = new OnlineAccount();

async function showMyReports() {
  try {
    const reports = await account.getReports();
    console.log(reports.length + " reports");
  } catch (error) {
    showMessage(error.message, true); // error.message is always readable for users
  }
}
```

The server address is only in `shared/config.js`. The login cookie is sent automatically. Show answers with `textContent`, never `innerHTML`.

**Errors that every function can throw** (`error.code`): `NETWORK` (server is off), `LOGIN_NEEDED` (401), `TOO_MANY` (429), `NOT_FOUND` (404), `INVALID` (400), `SERVER` (500).

## D. Features waiting for a design

The IDs are suggestions. Your own names are fine.

### D1. Log in and sign up

| | |
|---|---|
| **Endpoints** | `POST /auth/signup`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| **Request** | `{ "email": "sita@example.com", "password": "at least 10 characters" }` |
| **Answer** | `{ "user": { "id": "...", "email": "sita@example.com", "createdAt": "..." } }` |
| **Errors** | `INVALID_EMAIL`, `INVALID_PASSWORD` (400), `WRONG_LOGIN` (401), `EMAIL_TAKEN` (409), `TOO_MANY` (429) |
| **Elements** | Form, email, password (`minlength="10"`), button, message, log out button, name of the user |
| **Suggested IDs** | `account-form`, `account-email`, `account-password`, `account-submit`, `account-message`, `log-out`, `account-user` |
| **Login needed** | No |
| **Consent** | Say that the email is saved, and link the privacy policy |

```js
async function submitAccountForm(isNewUser, email, password) {
  const user = isNewUser
    ? await account.registerUser(email, password)
    : await account.loginUser(email, password);
  return user.email;
}
// When the page opens: await account.getCurrentUser() gives the user, or null.
// Log out: await account.logoutUser()
```
Use `event.preventDefault()` on the form. Never save the password or a token yourself.

### D2. Reports in the account

| | |
|---|---|
| **Endpoints** | `GET /reports`, `POST /reports`, `DELETE /reports/:id` |
| **Request** | A finished report |
| **Answer** | `{ "items": [ { "id": "...", "title": "...", "score": 78, "level": "high", "clauses": [] } ] }` |
| **Errors** | `LOGIN_NEEDED`, `INVALID`, `FULL` (more than 500) |
| **Elements** | Button "Save to my account", list with delete buttons |
| **Suggested IDs** | `save-online`, `online-reports` |
| **Login needed** | Yes |
| **Consent** | Only save after a click. Reports contain quotes from the policy |

```js
async function saveCurrentReport() {
  const saved = await account.saveReport(currentReport); // currentReport is in app.js
  return saved.id; // for account.deleteReport(id)
}
```

### D3. Digital footprint (accounts on other websites)

| | |
|---|---|
| **Endpoints** | `GET /footprints`, `GET`, `PUT`, `DELETE /footprints/:id`, `POST /footprints` |
| **Request** | `{ "domain": "shop.example", "websiteName": "My Shop", "email": "sita@gmail.com", "accountStatus": "active" }` |
| **Answer** | `{ "item": { "id": "...", "domain": "shop.example", "registeredAt": "", ... } }` |
| **Errors** | `LOGIN_NEEDED`, `INVALID`, `NOT_FOUND`, `FULL` |
| **Elements** | List, form, edit and delete buttons. All fields are in `API.md` |
| **Suggested IDs** | `footprint-list`, `footprint-form`, `footprint-consent` |
| **Login needed** | Yes |
| **Consent** | A checkbox before saving. Say "no passwords here" next to the notes |

```js
async function changeFootprint(id, changes) {
  const full = await account.getFootprint(id); // the list only has "s•••@gmail.com"
  return account.updateFootprint(id, { ...full, ...changes });
}
```
An empty `registeredAt` means "unknown". Show that, never today's date.

### D4. Agreements

| | |
|---|---|
| **Endpoints** | `GET /agreements`, `GET`, `PUT`, `DELETE /agreements/:id`, `POST /agreements` |
| **Request** | `{ "domain": "shop.example", "agreementType": "terms", "decision": "accepted", "decidedAt": "2026-12-26T10:00:00Z", "recordSource": "user-confirmed" }` |
| **Answer** | `{ "item": { "id": "...", "decision": "accepted", "score": 78, ... } }` |
| **Errors** | `LOGIN_NEEDED`, `INVALID`, `NOT_FOUND`, `FULL` |
| **Elements** | List, and the buttons "I accepted", "I declined", "Not sure" |
| **Suggested IDs** | `agreement-list`, `decision-accepted`, `decision-declined`, `decision-unconfirmed` |
| **Login needed** | Yes |
| **Consent** | Only save what the user clicked. A ticked box on a website is not proof |

```js
async function confirmDecision(id, decision) {
  const now = new Date().toISOString();
  return account.updateAgreement(id, { decision: decision, decidedAt: now, recordSource: "user-confirmed" });
}
```

### D5. Archive and compare policies

| | |
|---|---|
| **Endpoints** | `GET /policies`, `GET`, `DELETE /policies/:id`, `POST /policies`, `POST /policies/compare` |
| **Request** | Archive: `{ "domain": "shop.example", "title": "Terms", "text": "full policy" }`. Compare: `{ "oldId": "...", "newId": "..." }` |
| **Answer** | Compare: `{ "changes": { "summary": "Sentences added: 1, ...", "added": [], "removed": [], "modified": [{ "before": "", "after": "" }], "newRisks": [], "lostProtections": [] } }` |
| **Errors** | `LOGIN_NEEDED`, `INVALID`, `NOT_FOUND`, `FULL` |
| **Elements** | List, two choices for old and new, place for the result |
| **Suggested IDs** | `policy-list`, `compare-old`, `compare-new`, `compare-result` |
| **Login needed** | Yes |
| **Consent** | Only archive after a click |

```js
async function showComparison(oldId, newId) {
  const changes = await account.comparePolicies(oldId, newId);
  return changes.summary;
}
```

### D6. Export and delete

| | |
|---|---|
| **Endpoints** | `GET /export`, `DELETE /account` |
| **Request** | Delete: `{ "password": "..." }` |
| **Answer** | Export: `{ "exportedAt": "...", "email": "...", "reports": [], "footprints": [], "agreements": [], "policies": [] }` |
| **Errors** | `LOGIN_NEEDED`, `WRONG_PASSWORD` (403) |
| **Elements** | Two buttons, a password field, a clear warning |
| **Suggested IDs** | `export-data`, `delete-account`, `delete-password` |
| **Login needed** | Yes |
| **Consent** | Ask again before deleting. It cannot be undone |

```js
async function getMyDataAsText() {
  return JSON.stringify(await account.exportData(), null, 2); // put this in a Blob, like downloadReport()
}
// Delete: await account.deleteAccount(password)
```

### D7. Smart Guard

It notices pages that ask you to agree. There is no server address: the popup and the shield talk to `extension/background.js`.

**In the popup** it needs a button to switch it on for one website. Chrome only shows its permission question after a real click:
```js
// extension/popup.js, "tab" and askBackground() are there already
async function turnSmartGuardOn() {
  const saving = askBackground("smartguard-enable"); // first, because Chrome's question can close the popup
  const isAllowed = await chrome.permissions.request({ origins: [new URL(tab.url).origin + "/*"] });
  await saving;
  if (!isAllowed) await askBackground("smartguard-disable");
}
// askBackground("get-guard") gives { isOn, isPaused, agreement }
// askBackground("smartguard-disable"), askBackground("smartguard-pause", { isPaused: true })
```

**On the page** a floating shield can use `window.clauseLensSmartGuard`. Create `extension/shield.js` and add its name to `SMART_GUARD_FILES` in `extension/background.js`:
```js
// extension/shield.js
clauseLensSmartGuard.onDetected(async (detection) => {
  // detection = { types: ["registration"], links: [{ label: "Terms", url: "https://..." }] }
  // Show your shield here. When the user clicks "Analyze agreement":
  const answer = await clauseLensSmartGuard.analyze(detection.links[0]?.url);
  // { ok: true, report } or { ok: false, code, message }
});
```

| Function | Job |
|---|---|
| `analyze(policyUrl)` | Reads the linked policy, or this page without a link |
| `viewReport(reportId)` | Opens the full report |
| `dismiss()` | Quiet for this agreement until the browser closes |
| `pause()`, `resume()` | For all websites |
| `disableSite()` | Off for this website |

| | |
|---|---|
| **Types** | `terms-checkbox`, `cookie-banner`, `registration`, `free-trial`, `subscription`, `checkout`, `updated-terms` |
| **Errors** | `NEEDS_PERMISSION` (the policy is on another website), `UNKNOWN_LINK`, `EMPTY`, `PDF`, `BLOCKED`, `BUSY` |
| **Elements** | Popup: on/off button. Page: shield, "Analyze agreement", "View report", "Dismiss", "Pause", "Off for this website" |
| **Suggested IDs** | `guard-button`, `guard-text`, `clauselens-shield` |
| **Login needed** | No |
| **Consent** | Off until the user switches it on. The shield must never tick a box, send a form or cover the page's own buttons |

### Records without an account
The extension can also keep D3 to D5 on the computer, without the server. The functions are in `extension/storage.js`: `saveFootprint()`, `listFootprints()`, `saveAgreement()`, `saveSnapshot()`, `exportEverything()`, `deleteEverything()`, `copyToAccount()`. They only work on the extension's own pages.

### Want to see an example?
The branch `ui-example` has a simple popup and records page that use all of this. It is only an example to look at, not a design to accept.
