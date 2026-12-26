// The small window that opens when the user clicks the extension icon.
// It only shows things and asks background.js to do the real work, so an
// analysis goes on when this window closes.

// The popup is too small for AI settings, so "byok" uses local rules here.
// The user can open the full report and choose AI there.
const popupMode = CONFIG.mode === "backend" ? "backend" : "local";
const provider = createProvider("local", extensionStorage); // for the saved reports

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

// ---------- Talking to background.js and to the page ----------

async function askBackground(type, values) {
  const answer = await chrome.runtime.sendMessage({ type: type, tabId: tab.id, ...values });
  if (!answer.ok) throw new AnalyzerError(answer.code, answer.message);
  return answer;
}

// Runs one of content.js's functions inside the page and returns its answer.
async function callPage(functionName, value) {
  const target = { tabId: tab.id, frameIds: [frameId] };
  await chrome.scripting.executeScript({ target: target, files: ["content.js"] });
  const results = await chrome.scripting.executeScript({
    target: target,
    func: (name, argument) => window.termsGuardPage[name](argument),
    args: [functionName, value === undefined ? null : value]
  });
  return results[0].result;
}

// ---------- Showing the result ----------

function makeClauseRow(clause) {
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
}

// changes is only there when the user archived an older version of this policy.
function showReport(changes) {
  document.getElementById("result").hidden = false;
  document.getElementById("actions").hidden = false;
  const hasScore = report.score !== null;
  document.getElementById("score").textContent = hasScore ? report.score : "–";
  document.getElementById("level").textContent = hasScore ? `out of 100, ${report.level} risk` : "not rated";
  document.getElementById("clauses").replaceChildren(...report.clauses.map(makeClauseRow));
  analyzeButton.textContent = "Analyze again";

  const lines = [report.summary, ...report.notes];
  if (changes) {
    const date = new Date(changes.since).toLocaleDateString();
    lines.unshift(`This policy changed since you archived it on ${date}. ${changes.summary}`);
  }
  showMessage(lines.join(" "));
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

async function hideHighlights() {
  await callPage("clearHighlights");
  highlightButton.textContent = "Show highlights";
}

analyzeButton.addEventListener("click", () => runTask(analyzeButton, async () => {
  showMessage("Reading the page…");
  const answer = await askBackground("analyze", {
    useServer: popupMode === "backend",
    hasConsent: document.getElementById("consent").checked
  });
  report = answer.report;
  frameId = answer.frameId;
  showReport(answer.changes);
  await hideHighlights();
}));

highlightButton.addEventListener("click", () => runTask(highlightButton, async () => {
  if (await callPage("hasHighlights")) {
    await hideHighlights();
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
  await askBackground("open-report", { reportId: report.id });
}));

document.getElementById("reset").addEventListener("click", (event) => runTask(event.target, async () => {
  await provider.deleteReport(report.id);
  report = null;
  document.getElementById("result").hidden = true;
  document.getElementById("actions").hidden = true;
  analyzeButton.textContent = "Analyze this page";
  showMessage("Cleared. Ready when you are.");
  await hideHighlights();
}));

// ---------- When the popup opens ----------

// Waits for an analysis that was started before this window was closed.
async function waitForRunningJob() {
  let job = await askBackground("get-job");
  while (job.isRunning && Date.now() - job.startedAt < 60000) {
    analyzeButton.disabled = true;
    showMessage("Still reading the page…");
    await new Promise((resolve) => setTimeout(resolve, 500));
    job = await askBackground("get-job");
  }
  analyzeButton.disabled = false;
}

async function showSavedReport() {
  const saved = await askBackground("find-saved");
  if (saved.isOutdated) {
    showMessage("You analyzed this address before, but the text is different now. Analyze it again.");
  }
  if (!saved.report) return;
  report = saved.report;
  frameId = saved.frameId;
  showReport(saved.changes);
  if (await callPage("hasHighlights")) highlightButton.textContent = "Hide highlights";
}

async function start() {
  if (popupMode === "backend") {
    document.getElementById("consent-row").hidden = false;
    showMessage("If you agree below, this page's text goes to the TermsGuard server, which may pass it to its AI provider (Google Gemini).");
  }
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await waitForRunningJob();
  await showSavedReport().catch(() => {}); // the page may not be readable; the button explains why
}
start();
