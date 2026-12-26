# ClauseLens server API

Base address while developing: `http://localhost:3000`. Everything is JSON.

## Rules for every request

- Send `Content-Type: application/json` when there is a body.
- Private addresses (marked 🔒) need a login. The login is an HttpOnly cookie, so use `credentials: "include"` in `fetch()`.
- The website that calls the server must be listed in `ALLOWED_ORIGINS` in `server/.env`.
- An error always looks like this: `{ "error": { "code": "TOO_SHORT", "message": "..." } }`

| Status | Meaning |
|---|---|
| 200 / 201 | Worked / something new was saved |
| 400 | The request is wrong |
| 401 | Not logged in, or wrong login |
| 403 | This website is not allowed, or wrong password when deleting the account |
| 404 | Not found, **or it belongs to another user** |
| 409 | This email already has an account |
| 413 | Too large |
| 429 | Too many requests |
| 500 | Mistake on the server |
| 503 | The AI is not available. The website then uses the local rules |

## Analysis

### `GET /health`
Answers `{ "ok": true }`.

### `POST /analyze`
```json
{ "title": "Example terms", "url": "https://example.com", "text": "200 to 300,000 characters" }
```
`title` and `url` are optional. The server never opens the `url`, and never saves or logs the text.

Answer:
```json
{
  "clauses": [
    { "severity": "high", "category": "Your data", "title": "...", "plain": "...", "action": "...", "quotes": ["exact sentence"] }
  ],
  "analysis": {
    "engine": "gemini",
    "notes": [],
    "limits": [],
    "sections": { "total": 1, "read": 1 },
    "unsupportedLanguage": false,
    "notEnoughText": false
  }
}
```
`clauses` is exactly the format of `BACKEND_HANDOFF.md`. `analysis` is new and optional:

| Field | Meaning |
|---|---|
| `engine` | `"gemini"`, or `"rules"` when the server has no AI key |
| `notes` | Information for the user |
| `limits` | What could not be read or checked. If it is not empty, the report is "Partial" |
| `sections` | Long texts are cut into sections of 60,000 characters. `read` < `total` means some failed |

The browser works out the score. Limit: 20 requests per minute from one address.

## Accounts

| Route | Send | Answer |
|---|---|---|
| `POST /auth/signup` | `{ email, password }`, password 10 to 72 characters | 201 `{ user: { id, email, createdAt } }` and the cookie |
| `POST /auth/login` | `{ email, password }` | `{ user }` and the cookie |
| `POST /auth/logout` | `{}` | `{ ok: true }` |
| 🔒 `GET /auth/me` | | `{ user }`, or 401 |
| 🔒 `DELETE /account` | `{ password }` | `{ ok: true }`. Deletes the account and all its records |

A login lasts 7 days. Limit: 20 tries in 15 minutes from one address.
There is no "forgot password" and no email check yet, because both need an email service.

## Records 🔒

All four kinds work the same way:

| | `/reports` | `/footprints` | `/agreements` | `/policies` |
|---|---|---|---|---|
| `GET /x` → `{ items }` | ✓ | ✓ email and phone hidden | ✓ | ✓ without the text |
| `GET /x/:id` → `{ item }` | ✓ | ✓ complete | ✓ | ✓ with the text |
| `POST /x` → `{ item }` | ✓ | ✓ | ✓ | ✓ |
| `PUT /x/:id` → `{ item }` | | ✓ | ✓ | |
| `DELETE /x/:id` | ✓ | ✓ | ✓ | ✓ |
| `DELETE /x` (all) | ✓ | | | |

- Reports and archived policies cannot be edited, so history cannot be rewritten.
- `PUT` only changes the fields you send.
- **Load `GET /footprints/:id` before editing.** The list has hidden values such as `s•••@gmail.com`, and the server refuses to save those.
- Add `localId` to a `POST` to avoid doubles. The same `localId` again updates the record (an archived policy is left as it is).
- Unknown fields are thrown away. At most 500 records of each kind.

### Footprint (an account on some website)
```json
{
  "websiteName": "My Shop", "domain": "shop.example", "registeredAt": "2026-05-01T10:00:00Z",
  "email": "", "phone": "", "username": "", "notes": "",
  "accountStatus": "active | inactive | closed | unknown",
  "deletionStatus": "not-requested | requested | deleted | refused",
  "confirmationStatus": "confirmed | unconfirmed",
  "isOlderAccount": false
}
```
Only `domain` is required. An unknown `registeredAt` stays `""`.

### Agreement
```json
{
  "websiteName": "My Shop", "domain": "shop.example",
  "agreementType": "terms | privacy | cookies | subscription | free-trial | checkout | other",
  "policyUrl": "https://shop.example/terms", "snapshotId": "",
  "decision": "accepted | declined | unconfirmed", "decidedAt": "2026-05-01T10:00:00Z",
  "score": 78, "analysisStatus": "complete", "findings": [],
  "recordSource": "manual | observed | user-confirmed"
}
```
With `"recordSource": "observed"` the decision always becomes `unconfirmed`. For a copied record, `snapshotId` equals the `localId` of its policy.

### Archived policy
```json
{
  "title": "Terms", "domain": "shop.example", "policyUrl": "https://shop.example/terms",
  "policyType": "terms", "version": "", "text": "the full policy", "report": { "clauses": [], "score": null, "analysisStatus": "complete" }
}
```
The server works out `hash` (SHA-256) itself.

### `POST /policies/compare`
Send `{ "oldId": "...", "newId": "..." }`, or `{ "oldId": "...", "newText": "..." }`. Answer:
```json
{
  "changes": {
    "isSameText": false, "hasMeaningfulChange": true, "summary": "Sentences added: 1, removed: 0, changed: 2. ...",
    "added": ["..."], "removed": ["..."], "modified": [{ "before": "...", "after": "..." }],
    "newRisks": [], "lostProtections": []
  }
}
```

### `GET /export`
All records of the user in one file.
