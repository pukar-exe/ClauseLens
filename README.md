# TermsGuard

Explains terms and privacy policies in plain English. It has a website and a Chrome extension, and needs no server. The results are informational summaries, not legal advice.

## Open the website
Unzip the folder, then double-click `web/index.html`.

## Load the extension
1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension` folder.
4. Open a policy page and click the TermsGuard icon.

## Where things are
| File | Job |
|---|---|
| `shared/config.js` | All settings |
| `shared/schema.js` | The shape of a report, and the score |
| `shared/localEngine.js` | The rules that find risky sentences |
| `shared/provider.js` | Local rules, AI, or server; also history and downloads |
| `web/index.html`, `styles.css` | The page and its look |
| `web/app.js` | The analyzer |
| `web/page.js` | Menu, theme, language and small animations |
| `web/theme.js` | Picks dark or light before the page appears |
| `web/translations.js`, `samples.js` | Nepali text, sample policies |
| `extension/content.js` | Reads and highlights the page |
| `extension/popup.js` | The small extension window |

`extension/shared` and `extension/web` are copies. After editing the originals, run `node sync-extension.js` (or copy the two folders by hand), then press reload on `chrome://extensions`.

## Connect a server later
1. Make a server that accepts `POST /analyze` with `{ title, url, text }` and replies `{ "clauses": [...] }`. Each clause has `severity`, `category`, `title`, `plain`, `action` and `quotes`.
2. In `shared/config.js`, set `apiBaseUrl` and `mode: "backend"`.
3. Your server must allow requests from the site's address and from the extension (CORS).

## Known limits
- The local rules understand English only and can miss unusual wording.
- PDFs, pages behind a login, and frames from another website cannot be read. Paste the text instead.
- An API key typed into any web page can be seen by other browser extensions you installed. Use a key with a spending limit.
