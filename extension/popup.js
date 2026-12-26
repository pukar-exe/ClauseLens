// The small window that opens when the user clicks the extension icon.
// It only shows things and asks background.js to do the real work, so an
// analysis goes on when this window closes.

const provider = createProvider("local", extensionStorage); // for the saved reports
const byId = (id) => document.getElementById(id);

const AGREEMENT_NAMES = {
  "terms-checkbox": "a box to accept terms", "cookie-banner": "a cookie banner", "registration": "a sign-up form",
  "free-trial": "a free trial", "subscription": "a subscription", "checkout": "a payment", "updated-terms": "changed terms"
};

let tab = null;
let report = null;
let linkedPolicyUrl = "";
let frameId = 0; // which part of the page holds the policy (it may be in an iframe)

function showMessage(text, isError) {
  byId("message").textContent = text;
  byId("message").classList.toggle("is-error", Boolean(isError));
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

function setReportVisible(isVisible) {
  for (const id of ["result", "actions", "decision"]) byId(id).hidden = !isVisible;
  byId("analyze").textContent = isVisible ? "Analyze again" : "Analyze this page";
}

function showReport(changes) {
  setReportVisible(true);
  const hasScore = report.score !== null;
  byId("score").textContent = hasScore ? report.score : "–";
  byId("level").textContent = hasScore ? `out of 100, ${report.level} risk` : "not rated";
  byId("status").textContent = "Analysis: " + STATUS_TEXTS[report.analysisStatus];
  byId("clauses").replaceChildren(...report.clauses.map(makeClauseRow));

  byId("changes").hidden = !changes;
  if (changes) {
    const date = new Date(changes.since).toLocaleDateString();
    byId("changes").textContent = `This policy changed since you archived it on ${date}. ${changes.summary}`;
  }
  showMessage([report.summary, ...report.notes].join(" "));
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

function onClick(id, task) {
  byId(id).addEventListener("click", (event) => runTask(event.currentTarget, task));
}

// ---------- Main buttons ----------

async function hideHighlights() {
  await callPage("clearHighlights");
  byId("highlight").textContent = "Show highlights";
}

onClick("analyze", async () => {
  showMessage("Reading the page… You can close this window, the result is saved.");
  // Consume this attempt's permission before any asynchronous work, even if it fails.
  const consent = byId("consent");
  const useServer = consent.checked;
  consent.checked = false;
  const answer = await askBackground("analyze", { useServer, hasConsent: useServer });
  report = answer.report;
  frameId = answer.frameId;
  linkedPolicyUrl = "";
  byId("highlight").hidden = false;
  showReport(answer.changes);
  await hideHighlights();
});

onClick("highlight", async () => {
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
  byId("highlight").textContent = "Hide highlights";
});

onClick("open-web", () => askBackground("open-report", { reportId: report.id }));
onClick("export-jpg", () => downloadReportJpg(report));

onClick("archive", async () => {
  const answer = await askBackground("archive", { reportId: report.id, policyUrl: linkedPolicyUrl });
  showMessage(answer.isNew ? "This version is archived. We will tell you when a later one is different." : "You archived exactly this version before.");
});

onClick("reset", async () => {
  await provider.deleteReport(report.id);
  report = null;
  setReportVisible(false);
  showMessage("Cleared. Ready when you are.");
  if (!linkedPolicyUrl) await hideHighlights();
  linkedPolicyUrl = "";
});

onClick("library", () => openLibrary());
onClick("save-library", async () => {
  await provider.saveReport(report);
  await chrome.tabs.create({ url: chrome.runtime.getURL("records.html#local-reports") });
});
onClick("open-records", () => chrome.tabs.create({ url: chrome.runtime.getURL("records.html") }));

// ---------- Saving a decision ----------

for (const button of document.querySelectorAll("[data-decision]")) {
  button.addEventListener("click", () => runTask(button, async () => {
    // Attach the exact archived version, never an older version of the same URL.
    let snapshot = (await listSnapshots()).find(item => item.policyUrl === report.sourceUrl && makeTextHash(item.text) === report.textHash);
    if (byId("archive-with-decision").checked && !snapshot) {
      const archived = await askBackground("archive", { reportId: report.id, policyUrl: linkedPolicyUrl });
      snapshot = archived.snapshot;
    }
    const site = report.sourceUrl || tab.url;
    await saveAgreement({
      websiteName: new URL(site).hostname, domain: site, policyUrl: site,
      agreementType: guessPolicyType(report.title, site),
      snapshotId: snapshot ? snapshot.id : "",
      decision: button.dataset.decision, decidedAt: new Date().toISOString(),
      score: report.score, analysisStatus: report.analysisStatus,
      findings: report.clauses.filter((clause) => clause.severity !== "good"),
      recordSource: "user-confirmed"
    });
    showMessage("Saved in “My records”.");
  }));
}

// ---------- Smart Guard ----------

const getSite = () => new URL(tab.url).origin;

// Asks Chrome for permission for this one website. Chrome shows its own question.
// The choice is saved first, because that question can close our window.
async function turnGuardOn() {
  const saving = askBackground("smartguard-enable");
  const isAllowed = await chrome.permissions.request({ origins: [getSite() + "/*"] });
  await saving;
  if (!isAllowed) await askBackground("smartguard-disable");
  await showGuard();
}

let guardAction = turnGuardOn; // what the button does now
onClick("guard-button", () => guardAction());

async function showGuard() {
  if (!/^https?:/.test(tab.url || "")) return;
  const state = await askBackground("get-guard");
  byId("guard").hidden = false;
  if (state.isPaused && state.isOn) {
    byId("guard-text").textContent = "Smart Guard is paused everywhere.";
    byId("guard-button").textContent = "Resume";
    guardAction = async () => { await askBackground("smartguard-pause", { isPaused: false }); await showGuard(); };
  } else if (state.isOn) {
    byId("guard-text").textContent = "Smart Guard watches for agreements on this website.";
    byId("guard-button").textContent = "Turn off";
    guardAction = async () => { await askBackground("smartguard-disable"); await showGuard(); };
  } else {
    byId("guard-text").textContent = "Smart Guard is off. It can tell you when this website asks you to agree.";
    byId("guard-button").textContent = "Turn on here";
    guardAction = turnGuardOn;
  }
  showAgreement(state.isOn ? state.agreement : null);
}

async function analyzeAgreement(policyUrl) {
  showMessage("Reading the policy…");
  if (policyUrl) {
    // Only asks when the policy is on a website we have no permission for yet.
    await chrome.permissions.request({ origins: [new URL(policyUrl).origin + "/*"] });
  }
  const answer = await askBackground("analyze-agreement", { policyUrl: policyUrl });
  report = answer.report;
  frameId = answer.frameId;
  showReport(answer.changes);
  linkedPolicyUrl = policyUrl || "";
  // The policy is on another page, so it cannot be highlighted here.
  byId("highlight").hidden = Boolean(policyUrl);
}

function makeAgreementButton(text, policyUrl) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.addEventListener("click", () => runTask(button, () => analyzeAgreement(policyUrl)));
  return button;
}

function showAgreement(agreement) {
  byId("agreement").hidden = !agreement;
  if (!agreement) return;
  const names = agreement.types.map((type) => AGREEMENT_NAMES[type]).filter(Boolean);
  byId("agreement-types").textContent = "We noticed " + names.join(", ") + ". Read the policy before you decide:";
  const buttons = agreement.links.map((link) => makeAgreementButton("Analyze: " + link.label, link.url));
  if (buttons.length === 0) buttons.push(makeAgreementButton("Analyze this page", ""));
  byId("agreement-links").replaceChildren(...buttons);
}

onClick("agreement-dismiss", async () => {
  await askBackground("dismiss-agreement");
  showAgreement(null);
});
onClick("agreement-pause", async () => {
  await askBackground("smartguard-pause", { isPaused: true });
  await showGuard();
});

// ---------- When the popup opens ----------

// Waits for an analysis that was started before this window was closed.
async function waitForRunningJob() {
  let job = await askBackground("get-job");
  while (job.isRunning && Date.now() - job.startedAt < 60000) {
    byId("analyze").disabled = true;
    showMessage("Still reading the page…");
    await new Promise((resolve) => setTimeout(resolve, 500));
    job = await askBackground("get-job");
  }
  byId("analyze").disabled = false;
}

async function showSavedReport() {
  const saved = await askBackground("find-saved");
  if (saved.isOutdated) {
    showMessage("You analyzed this address before, but the text is different now. Analyze it again.");
  }
  if (!saved.report) return;
  report = saved.report;
  frameId = saved.frameId;
  linkedPolicyUrl = saved.policyUrl || "";
  byId("highlight").hidden = Boolean(linkedPolicyUrl);
  showReport(saved.changes);
  if (!linkedPolicyUrl && await callPage("hasHighlights")) byId("highlight").textContent = "Hide highlights";
}

async function start() {
  byId("consent-row").hidden = !CONFIG.apiBaseUrl;
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return showMessage("No active tab.", true);
  await showGuard();
  await waitForRunningJob();
  await showSavedReport().catch(() => {}); // the page may not be readable; the button explains why
}
start();
