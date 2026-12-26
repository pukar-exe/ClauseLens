// Protects the frontend. This test fails when an ID, a CSS class, a translation key,
// a storage key or a script that other code needs was renamed or removed.
// The lists come from the original project. New things may be added to the website
// freely. Only remove a name from a list when both developers agree.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const PAGE_IDS = [
  "icon-shield", "icon-logo", "icon-check", "icon-puzzle", "icon-page", "icon-score", "icon-filter",
  "icon-marker", "icon-download", "icon-key", "icon-moon", "icon-sun", "menu-button", "menu", "nav-links",
  "language-select", "theme-button", "home", "shape-color", "analyzer", "analyzer-form", "policy-title",
  "policy-text", "character-count", "policy-file", "backend-choice", "byok-settings", "byok-endpoint",
  "byok-model", "byok-key", "consent-row", "consent", "analyze-button", "form-message", "report", "score",
  "score-number", "score-level", "report-title", "report-meta", "report-summary", "report-notes",
  "export-json", "export-md", "filters", "clause-list", "history", "clear-history", "history-list",
  "features", "how", "extension", "about", "account-dialog", "account-title"
];

const POPUP_IDS = [
  "message", "consent-row", "consent", "result", "score", "level", "clauses", "analyze", "actions",
  "highlight", "open-web", "reset"
];

const TRANSLATION_KEYS = [
  "skip", "menu", "navHome", "navFeatures", "navHow", "navAbout", "navExtension", "logIn", "signUp", "badge",
  "hero1", "hero2", "hero3", "hero4", "heroLead", "cardTitle", "cardText", "card1", "card2", "card3",
  "cardButton", "analyzerTitle", "titleLabel", "textLabel", "characters", "otherWays", "chooseFile",
  "sampleHarsh", "sampleKind", "whoReads", "modeLocal", "modeByok", "modeBackend", "aiAddress", "aiModel",
  "aiKey", "consent", "analyze", "exportJson", "exportMd", "disclaimer", "historyTitle", "clearHistory",
  "featuresTitle", "f1", "f1Text", "f2", "f2Text", "f3", "f3Text", "f4", "f4Text", "f5", "f5Text", "f6",
  "f6Text", "howTitle", "h1", "h1Text", "h2", "h2Text", "h3", "h3Text", "extensionTitle", "extensionLead",
  "e1", "e2", "e3", "e4", "aboutTitle", "about1", "about2", "about3", "footer", "accountText",
  "accountClose"
];

// Classes that web/app.js and web/page.js add to elements
const CLASSES_USED_BY_JS = [
  "is-error", "filter", "clause", "clause-label", "severity", "severity-high", "severity-medium", "severity-low",
  "severity-good", "clause-action", "clause-original", "original-label", "history-open", "history-score", "plain-button", "is-open", "fade-in", "is-visible", "report", "score", "button"
];

const project = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(project, name), "utf8");
const page = read("web/index.html");
const popup = read("extension/popup.html");
const styles = read("web/styles.css");

function assertHasIds(html, ids) {
  for (const id of ids) {
    const count = html.split(`id="${id}"`).length - 1;
    assert.strictEqual(count, 1, `"${id}" must be there exactly once, but was found ${count} times`);
  }
}

test("index.html still has every original ID", () => assertHasIds(page, PAGE_IDS));

test("popup.html still has every original ID", () => assertHasIds(popup, POPUP_IDS));

test("every ID that the scripts ask for exists in the HTML", () => {
  const pairs = [["web/app.js", page], ["web/page.js", page], ["extension/popup.js", popup]];
  for (const [script, html] of pairs) {
    for (const match of read(script).matchAll(/getElementById\("([^"]+)"\)/g)) {
      assert.ok(html.includes(`id="${match[1]}"`), `${script} needs the ID "${match[1]}"`);
    }
  }
});

test("every original translation key is there, in English and Nepali", () => {
  const code = read("web/translations.js");
  for (const key of TRANSLATION_KEYS) {
    assert.ok(page.includes(`data-i18n="${key}"`), `English: ${key}`);
    assert.match(code, new RegExp(`\\b${key}: "`), `Nepali: ${key}`);
  }
});

test("styles.css still has the classes that JavaScript uses", () => {
  for (const name of CLASSES_USED_BY_JS) {
    assert.match(styles, new RegExp(`\\.${name}(?![\\w-])`), name);
  }
});

test("the scripts are loaded in the right order", () => {
  const names = [...page.matchAll(/<script src="([^"]+)"/g)].map((match) => path.basename(match[1]));
  const needed = ["config.js", "schema.js", "localEngine.js", "provider.js", "translations.js", "samples.js", "page.js", "app.js"];
  assert.deepStrictEqual(names.filter((name) => needed.includes(name)), needed);
});

test("the names of saved data did not change", () => {
  assert.ok(read("shared/provider.js").includes('"termsguard-history"'));
  assert.ok(read("web/page.js").includes('"termsguard-language"'));
  assert.ok(read("web/theme.js").includes('"termsguard-theme"'));
});

test("extension/shared and extension/web are exact copies", () => {
  for (const folder of ["shared", "web"]) {
    const list = (place) => fs.readdirSync(path.join(project, place), { recursive: true, withFileTypes: true })
      .filter((item) => item.isFile())
      .map((item) => path.relative(path.join(project, place), path.join(item.parentPath, item.name)))
      .sort();
    assert.deepStrictEqual(list("extension/" + folder), list(folder), "Run: node sync-extension.js");
    for (const name of list(folder)) {
      const original = fs.readFileSync(path.join(project, folder, name));
      const copy = fs.readFileSync(path.join(project, "extension", folder, name));
      assert.ok(original.equals(copy), `${folder}/${name} is different. Run: node sync-extension.js`);
    }
  }
});

test("JPG export controls and ZIP download are connected", () => {
  assert.ok(page.includes('id="export-jpg"'));
  assert.ok(page.includes('id="download-extension"'));
  assert.ok(read("web/app.js").includes("downloadReportJpg"));
  assert.match(read("shared/reportImage.js"), /image\/jpeg/);
  assert.ok(read("server/server.js").includes("/clauselens-extension.zip"));
});

test("extension ZIP package has a manifest at the ZIP root", () => {
  const zipPath = path.join(project, "clauselens-extension.zip");
  assert.ok(fs.existsSync(zipPath), "Run node package-extension.js");
  const zip = fs.readFileSync(zipPath);
  assert.strictEqual(zip.subarray(0, 4).readUInt32LE(0), 0x04034b50);
  assert.ok(zip.toString("utf8").includes("manifest.json"));
  const manifest = JSON.parse(fs.readFileSync(path.join(project, "release", "clauselens-extension", "manifest.json"), "utf8"));
  assert.strictEqual(manifest.version, "0.0.1");
  assert.deepStrictEqual(manifest, JSON.parse(read("extension/manifest.json")));
  assert.ok(!zip.includes("PRIVATE KEY"));
});
