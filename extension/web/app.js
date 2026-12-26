// The analyzer: reads the form, asks a provider for a report, and shows it.

// Lets the shared provider code save things in this browser.
const webStorage = {
  async get(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  async set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
};

const form = document.getElementById("analyzer-form");
const titleInput = document.getElementById("policy-title");
const textInput = document.getElementById("policy-text");
const fileInput = document.getElementById("policy-file");
const formMessage = document.getElementById("form-message");
const analyzeButton = document.getElementById("analyze-button");
const reportBox = document.getElementById("report");
const consentBox = document.getElementById("consent");

const localProvider = createProvider("local", webStorage); // also used for history and export
let currentReport = null;
let currentFilter = "all";

// Creates an element with plain text inside.
// We never use innerHTML with policy text, so code hidden in a policy cannot run (XSS).
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showMessage(text, isError) {
  formMessage.textContent = text;
  formMessage.classList.toggle("is-error", Boolean(isError));
}

function severityName(severity) {
  const names = { high: "High", medium: "Medium", low: "Low", good: "Good" };
  return translate("severity-" + severity, names[severity]);
}

// ---------- Filling the form ----------
function fillForm(title, text) {
  titleInput.value = title;
  textInput.value = text;
  updateCharacterCount();
}

function updateCharacterCount() {
  document.getElementById("character-count").textContent = textInput.value.length.toLocaleString("en");
}
textInput.addEventListener("input", updateCharacterCount);

for (const button of document.querySelectorAll("[data-sample]")) {
  button.addEventListener("click", () => {
    const sample = SAMPLES[button.dataset.sample];
    fillForm(sample.title, sample.text);
    showMessage(translate("sampleReady", "Sample added. Press Analyze."));
  });
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  fileInput.value = ""; // so the same file can be chosen again
  if (!file) return;

  const isHtml = /\.html?$/i.test(file.name);
  if (!isHtml && !/\.(txt|md)$/i.test(file.name)) {
    showMessage("Choose a .txt, .md or .html file. For a PDF, copy its text and paste it.", true);
    return;
  }
  if (file.size > 3000000) {
    showMessage("That file is over 3 MB. Paste the part you need instead.", true);
    return;
  }
  try {
    const content = await file.text();
    fillForm(file.name, isHtml ? getTextFromHtml(content) : content);
    showMessage(translate("fileReady", "File added. Press Analyze."));
  } catch {
    showMessage("That file could not be read.", true);
  }
});

// DOMParser reads HTML without running its scripts.
function getTextFromHtml(html) {
  const page = new DOMParser().parseFromString(html, "text/html");
  page.querySelectorAll("script, style, noscript, template").forEach((element) => element.remove());
  page.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, br, tr, section").forEach((element) => element.after("\n"));
  return page.body.textContent.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

// ---------- Choosing who reads the text ----------
function getMode() {
  return form.elements.mode.value;
}

function updateModeFields() {
  document.getElementById("byok-settings").hidden = getMode() !== "byok";
  document.getElementById("consent-row").hidden = getMode() === "local";
  consentBox.checked = false; // ask again after every change
  updateConsentText();
}

// People must know who gets their text before they agree.
function updateConsentText() {
  const consentText = document.querySelector("[data-i18n='consent']");
  const general = translate("consent", "I agree to send this text off my device");
  const server = translate("consentBackend", "I agree to send this text to the ClauseLens server, which may pass it to its AI provider (Google Gemini)");
  consentText.textContent = getMode() === "backend" ? server : general;
}
document.getElementById("backend-choice").hidden = !CONFIG.apiBaseUrl;
form.elements.mode.value = CONFIG.mode === "backend" && !CONFIG.apiBaseUrl ? "local" : CONFIG.mode;
form.addEventListener("change", (event) => {
  if (event.target.name === "mode") updateModeFields();
});
updateModeFields();

// ---------- Running the analysis ----------
async function analyze(mode, url) {
  const settings = {
    endpoint: document.getElementById("byok-endpoint").value.trim(),
    model: document.getElementById("byok-model").value.trim(),
    apiKey: document.getElementById("byok-key").value.trim()
  };
  const consent = consentBox.checked;
  consentBox.checked = false;
  const provider = createProvider(mode, webStorage, settings);

  analyzeButton.disabled = true;
  showMessage(translate("reading", "Reading the text…"));
  try {
    const report = await runAnalysis(provider, {
      title: titleInput.value, text: textInput.value, url: url, consent
    });
    showMessage("");
    await showReport(report);
    await showHistory();
  } catch (error) {
    const isKnownError = error instanceof AnalyzerError;
    showMessage(isKnownError ? error.message : "Something went wrong. Please try again.", true);
    if (!isKnownError) console.error(error);
  } finally {
    analyzeButton.disabled = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  analyze(getMode(), "");
});

// ---------- Showing the report ----------
async function showReport(report) {
  currentReport = report;
  currentFilter = "all";
  drawReport();
  document.getElementById("report-summary").textContent = await localProvider.summarize(report);
  reportBox.hidden = false;
  reportBox.focus({ preventScroll: true });
  reportBox.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
}

function drawReport() {
  const report = currentReport;
  const score = document.getElementById("score");
  score.dataset.level = report.level;
  // The score is null when we do not know enough. The ring is then empty and grey.
  score.style.setProperty("--score", report.score === null ? 0 : report.score);
  document.getElementById("score-number").textContent = report.score === null ? "–" : report.score;
  document.getElementById("score-level").textContent = translate("level-" + report.level, report.level + " risk");
  document.getElementById("report-title").textContent = report.title;

  const providerNames = { local: "local rules", byok: "your AI service", backend: "server" };
  document.getElementById("report-meta").textContent =
    `${report.wordCount.toLocaleString("en")} words, read by ${providerNames[report.provider] || "unknown"}`;

  const notes = report.notes.map((note) => makeElement("li", "", note));
  document.getElementById("report-notes").replaceChildren(...notes);
  drawFilters();
  drawClauses();
}

function drawFilters() {
  const counts = countBySeverity(currentReport.clauses);
  const filters = document.getElementById("filters");
  filters.replaceChildren();
  for (const filter of ["all", ...SEVERITIES]) {
    const count = filter === "all" ? currentReport.clauses.length : counts[filter];
    const name = filter === "all" ? translate("filterAll", "All") : severityName(filter);
    const button = makeElement("button", "filter", `${name} ${count}`);
    button.type = "button";
    button.dataset.filter = filter;
    button.disabled = count === 0;
    button.setAttribute("aria-pressed", String(filter === currentFilter));
    filters.append(button);
  }
}

document.getElementById("filters").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  currentFilter = button.dataset.filter;
  for (const other of event.currentTarget.children) {
    other.setAttribute("aria-pressed", String(other === button));
  }
  drawClauses();
});

function drawClauses() {
  const visible = currentReport.clauses.filter((clause) => currentFilter === "all" || clause.severity === currentFilter);
  document.getElementById("clause-list").replaceChildren(...visible.map(makeClauseCard));
}

function makeClauseCard(clause) {
  const card = makeElement("section", "clause");
  const label = makeElement("p", "clause-label");
  label.append(makeElement("span", "severity severity-" + clause.severity, severityName(clause.severity)), " " + clause.category);

  const meaning = makeElement("div", "clause-meaning");
  meaning.append(label, makeElement("h4", "", clause.title), makeElement("p", "", clause.plain));
  if (clause.action) {
    const action = makeElement("p", "clause-action");
    action.append(makeElement("strong", "", translate("youCan", "What you can do: ")), clause.action);
    meaning.append(action);
  }

  const original = makeElement("div", "clause-original");
  original.append(makeElement("p", "original-label", translate("original", "Original text")));
  for (const quote of clause.quotes) original.append(makeElement("blockquote", "", quote));

  card.append(meaning, original);
  return card;
}

// ---------- Downloads ----------
async function downloadReport(format) {
  if (!currentReport) return;
  const content = await localProvider.exportReport(currentReport, format);
  const file = new Blob([content], { type: format === "json" ? "application/json" : "text/markdown" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = (currentReport.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report") + "." + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
document.getElementById("export-json").addEventListener("click", () => downloadReport("json"));
document.getElementById("export-md").addEventListener("click", () => downloadReport("md"));
document.getElementById("export-jpg").addEventListener("click", async () => {
  if (!currentReport) return;
  await downloadReportJpg(currentReport);
});

// ---------- Saved reports ----------
async function showHistory() {
  const history = await localProvider.getHistory();
  document.getElementById("history").hidden = history.length === 0;
  const rows = history.map((report) => {
    const row = makeElement("li");
    const openButton = makeElement("button", "history-open");
    openButton.type = "button";
    openButton.append(makeElement("span", "", report.title), makeElement("span", "history-score", report.score === null ? "–" : report.score + "/100"));
    openButton.addEventListener("click", () => showReport(report));
    const deleteButton = makeElement("button", "plain-button", translate("delete", "Delete"));
    deleteButton.type = "button";
    deleteButton.setAttribute("aria-label", "Delete " + report.title);
    deleteButton.addEventListener("click", async () => {
      await localProvider.deleteReport(report.id);
      showHistory();
    });
    row.append(openButton, deleteButton);
    return row;
  });
  document.getElementById("history-list").replaceChildren(...rows);
}

document.getElementById("clear-history").addEventListener("click", async () => {
  await localProvider.clearHistory();
  showHistory();
});

document.addEventListener("languagechange", () => {
  updateConsentText();
  if (currentReport) drawReport();
  showHistory();
});

// ---------- Full report from the Chrome extension ----------
// The address only holds the id of a saved report after the #, never any policy text.
// The report comes from storage, so it is exactly the one the extension showed.
async function openHandoff() {
  if (!location.hash.startsWith("#report=")) return;
  const reportId = location.hash.slice("#report=".length);
  history.replaceState(null, "", location.pathname + location.search);
  const report = await localProvider.findById(reportId);
  if (report) showReport(report);
  else showMessage("This report was deleted. Analyze the page again.", true);
}

showHistory();
openHandoff();
