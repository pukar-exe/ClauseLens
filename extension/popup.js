// The small window that opens when the user clicks the extension icon.

const extensionStorage = {
  async get(key) {
    const saved = await chrome.storage.local.get(key);
    return saved[key];
  },
  async set(key, value) {
    await chrome.storage.local.set({ [key]: value });
  }
};

// The popup is too small for AI settings, so "byok" uses local rules here.
// The user can open the full report and choose AI there.
const popupMode = CONFIG.mode === "backend" ? "backend" : "local";
const provider = createProvider(popupMode, extensionStorage);

const message = document.getElementById("message");
const analyzeButton = document.getElementById("analyze");
const highlightButton = document.getElementById("highlight");
let tab = null;
let report = null;
let frameId = 0; // which part of the page holds the policy (it may be in an iframe)

function showMessage(text, isError) {
  message.textContent = text;
  message.classList.toggle("is-error", Boolean(isError));
}

// ---------- Talking to the page ----------
async function addContentScript() {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: ["content.js"]
    });
  } catch {
    throw new AnalyzerError("BLOCKED", "Chrome does not let extensions read this page. Copy the text and paste it into the web app.");
  }
}

// Runs one of content.js's functions inside the page and returns its answer.
async function callPage(functionName, value) {
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [frameId] },
    func: (name, argument) => window.termsGuardPage[name](argument),
    args: [functionName, value === undefined ? null : value]
  });
  return results[0].result;
}

// Reads every frame we are allowed to read and keeps the one with the most text.
async function readPageText() {
  await addContentScript();
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    func: () => (window.termsGuardPage ? window.termsGuardPage.getText() : "")
  });
  let longest = "";
  for (const item of results) {
    if (item.result && item.result.length > longest.length) {
      longest = item.result;
      frameId = item.frameId;
    }
  }
  if (longest.length < CONFIG.minCharacters) {
    throw new AnalyzerError("EMPTY", "There is almost no text here. The policy may be behind a login or paywall, in a PDF, or still loading.");
  }
  return longest;
}

// ---------- Showing the result ----------
function showReport() {
  document.getElementById("result").hidden = false;
  document.getElementById("actions").hidden = false;
  document.getElementById("score").textContent = report.score;
  document.getElementById("level").textContent = `out of 100, ${report.level} risk`;
  analyzeButton.textContent = "Analyze again";

  const rows = report.clauses.map((clause) => {
    const row = document.createElement("li");
    const label = document.createElement("span");
    label.className = "severity " + clause.severity;
    label.textContent = clause.severity;
    const title = document.createElement("b");
    title.textContent = clause.title;
    const plain = document.createElement("p");
    plain.textContent = clause.plain;
    row.append(label, title, plain);
    return row;
  });
  document.getElementById("clauses").replaceChildren(...rows);
}

// Runs a button's work, blocks double clicks, and shows errors in plain words.
async function runTask(button, task) {
  button.disabled = true;
  try {
    await task();
  } catch (error) {
    const isKnownError = error instanceof AnalyzerError;
    showMessage(isKnownError ? error.message : "Something went wrong. Reload the page and try again.", true);
    if (!isKnownError) console.error(error);
  } finally {
    button.disabled = false;
  }
}

// ---------- Buttons ----------
analyzeButton.addEventListener("click", () => runTask(analyzeButton, async () => {
  showMessage("Reading the page…");
  const text = await readPageText();
  await callPage("clearHighlights");
  highlightButton.textContent = "Show highlights";
  report = await runAnalysis(provider, {
    title: tab.title, url: tab.url,
    text: text.slice(0, CONFIG.maxCharacters),
    consent: document.getElementById("consent").checked
  });
  if (text.length > CONFIG.maxCharacters) report.notes.push("The page is very long, so only the first part was read.");
  showReport();
  showMessage([report.summary, ...report.notes].join(" "));
}));

highlightButton.addEventListener("click", () => runTask(highlightButton, async () => {
  await readPageText(); // finds the right frame again
  if (await callPage("hasHighlights")) {
    await callPage("clearHighlights");
    highlightButton.textContent = "Show highlights";
    return;
  }
  const found = await callPage("highlight", report.clauses);
  if (found === 0) {
    showMessage("Those sentences are not on the page any more. Try “Analyze again”.");
    return;
  }
  await callPage("scrollToFirst");
  highlightButton.textContent = "Hide highlights";
}));

document.getElementById("open-web").addEventListener("click", (event) => runTask(event.target, async () => {
  const text = await readPageText();
  const data = JSON.stringify({
    title: tab.title, url: tab.url, text: text.slice(0, CONFIG.maxHandoffCharacters)
  });
  const webApp = CONFIG.webAppUrl || chrome.runtime.getURL("web/index.html");
  await chrome.tabs.create({ url: webApp + "#handoff=" + encodeURIComponent(data) });
}));

document.getElementById("reset").addEventListener("click", (event) => runTask(event.target, async () => {
  await provider.deleteReport(report.id);
  report = null;
  document.getElementById("result").hidden = true;
  document.getElementById("actions").hidden = true;
  analyzeButton.textContent = "Analyze this page";
  showMessage("Cleared. Ready when you are.");
  await readPageText();
  await callPage("clearHighlights");
}));

// ---------- When the popup opens ----------
async function start() {
  document.getElementById("consent-row").hidden = popupMode === "local";
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  report = await provider.findByUrl(tab.url);
  if (!report) return;
  showReport();
  showMessage("Saved result for this page. " + report.summary);
  try {
    await readPageText();
    if (await callPage("hasHighlights")) highlightButton.textContent = "Hide highlights";
  } catch { /* the saved result is still useful */ }
}
start();
