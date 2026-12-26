// The "My records" page: accounts, agreements and archived policies.
// The saving itself is in storage.js, the rules are in shared/records.js.

const byId = (id) => document.getElementById(id);
const footprintForm = byId("footprint-form");
let editedId = ""; // the account we are changing, or "" for a new one

function showMessage(text, isError) {
  byId("message").textContent = text;
  byId("message").classList.toggle("is-error", Boolean(isError));
}

// Creates an element with plain text. We never use innerHTML with saved text.
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function makeButton(text, action) {
  const button = makeElement("button", "", text);
  button.type = "button";
  button.addEventListener("click", () => runTask(action));
  return button;
}

async function runTask(task) {
  try {
    await task();
  } catch (error) {
    const isKnownError = error instanceof AnalyzerError;
    showMessage(isKnownError ? error.message : "Something went wrong. Please try again.", true);
    if (!isKnownError) console.error(error);
  }
}

function showDate(date) {
  return date ? new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "unknown date";
}

// One line in a list: a title, some details, and buttons.
function makeRow(title, details, buttons) {
  const row = document.createElement("li");
  const text = makeElement("div", "text", "");
  text.append(makeElement("b", "", title));
  for (const detail of details.filter(Boolean)) text.append(makeElement("p", "", detail));
  row.append(text, ...buttons);
  return row;
}

function makeDeleteButton(name, deleteRecord) {
  return makeButton("Delete", async () => {
    if (!confirm(`Delete “${name}”? This cannot be undone.`)) return;
    await deleteRecord();
    await showAll();
    showMessage("Deleted.");
  });
}

// ---------- Accounts ----------

function makeFootprintRow(item) {
  const contact = [maskEmail(item.email), maskPhone(item.phone), item.username].filter(Boolean).join(", ");
  const age = item.isOlderAccount ? ", older account" : "";
  return makeRow(item.websiteName, [
    `${item.domain}${contact ? " with " + contact : ""}`,
    `Registered: ${showDate(item.registeredAt)} (${item.confirmationStatus}, typed in by you${age})`,
    `Account: ${item.accountStatus}. Deletion: ${item.deletionStatus.replace("-", " ")}.`,
    item.notes
  ], [
    makeButton("Edit", () => editFootprint(item)),
    makeDeleteButton(item.websiteName, () => deleteFootprint(item.id))
  ]);
}

function editFootprint(item) {
  footprintForm.reset();
  editedId = item.id;
  for (const name of ["domain", "websiteName", "email", "phone", "username", "accountStatus", "deletionStatus", "confirmationStatus", "notes"]) {
    footprintForm.elements[name].value = item[name];
  }
  if (item.registeredAt) {
    // This field wants the local time, but we save the world time (UTC).
    const date = new Date(item.registeredAt);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    footprintForm.elements.registeredAt.value = date.toISOString().slice(0, 16);
  }
  footprintForm.elements.isOlderAccount.checked = item.isOlderAccount;
  byId("footprint-details").open = true;
  footprintForm.elements.domain.focus();
}

footprintForm.addEventListener("reset", () => { editedId = ""; });
footprintForm.addEventListener("submit", (event) => {
  event.preventDefault();
  runTask(async () => {
    const values = Object.fromEntries(new FormData(footprintForm));
    values.isOlderAccount = footprintForm.elements.isOlderAccount.checked;
    values.userConfirmed = footprintForm.elements.userConfirmed.checked;
    await saveFootprint(values, editedId);
    footprintForm.reset();
    byId("footprint-details").open = false;
    await showAll();
    showMessage("Account saved.");
  });
});

// ---------- Agreements ----------

function makeAgreementRow(item) {
  const buttons = [];
  if (item.decision === "unconfirmed") {
    for (const decision of ["accepted", "declined"]) {
      buttons.push(makeButton("I " + decision, async () => {
        const answer = { ...item, decision: decision, decidedAt: new Date().toISOString(), recordSource: "user-confirmed" };
        await saveAgreement(answer, item.id);
        await showAll();
      }));
    }
  }
  buttons.push(makeDeleteButton(item.websiteName, () => deleteAgreement(item.id)));
  const score = item.score === null ? "not rated" : item.score + "/100";
  return makeRow(`${item.websiteName}: ${item.decision}`, [
    `${item.agreementType}, ${item.decidedAt ? showDate(item.decidedAt) : "saved " + showDate(item.createdAt)} (${item.recordSource.replace("-", " ")})`,
    `Risk score then: ${score}. ${STATUS_TEXTS[item.analysisStatus]}.`,
    item.findings.map((clause) => clause.title).join("; ")
  ], buttons);
}

// ---------- Archived policies ----------

function makeSnapshotRow(item) {
  const score = item.score === null ? "not rated" : item.score + "/100";
  return makeRow(item.title, [
    `${item.domain}, ${item.policyType}, archived ${showDate(item.capturedAt)}`,
    `Risk score: ${score}. ${item.text.length.toLocaleString("en")} characters. Fingerprint: ${item.hash.slice(0, 12)}…`
  ], [makeDeleteButton(item.title, () => deleteSnapshot(item.id))]);
}

function fillCompareForm(snapshots) {
  const form = byId("compare-form");
  form.hidden = snapshots.length < 2;
  for (const name of ["oldId", "newId"]) {
    const options = snapshots.map((item) => new Option(`${item.title}, ${showDate(item.capturedAt)}`, item.id));
    form.elements[name].replaceChildren(...options);
  }
  if (snapshots.length >= 2) form.elements.oldId.value = snapshots[1].id; // the list starts with the newest
}

function showSentences(title, className, sentences) {
  if (sentences.length === 0) return;
  const shown = sentences.slice(0, 50).map((sentence) => makeElement("p", className, sentence));
  byId("compare-result").append(makeElement("h3", "", `${title} (${sentences.length})`), ...shown);
}

byId("compare-form").addEventListener("submit", (event) => {
  event.preventDefault();
  runTask(async () => {
    const form = event.target;
    const oldPolicy = await getSnapshot(form.elements.oldId.value);
    const newPolicy = await getSnapshot(form.elements.newId.value);
    const changes = comparePolicies(oldPolicy.text, newPolicy.text);
    byId("compare-result").replaceChildren(makeElement("h3", "", changes.summary));
    showSentences("Added", "added", changes.added);
    showSentences("Removed", "removed", changes.removed);
    showSentences("Changed", "added", changes.modified.map((pair) => `Before: ${pair.before} → Now: ${pair.after}`));
  });
});

// ---------- Your data ----------

byId("export").addEventListener("click", () => runTask(async () => {
  const content = JSON.stringify(await exportEverything(), null, 2);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  link.download = "termsguard-records.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}));

byId("delete-all").addEventListener("click", () => runTask(async () => {
  if (!confirm("Delete all accounts, agreements, archived policies and reports on this computer? This cannot be undone.")) return;
  await deleteEverything();
  await showAll();
  showMessage("Everything on this computer was deleted. Copies in your online account are not changed.");
}));

async function requestAccess() {
  if (!await chrome.permissions.request(accountPermission())) {
    throw new AnalyzerError("PERMISSION", "Without your permission nothing was sent.");
  }
}

let generation = 0;
function clearCloud() {
  generation++;
  byId("cloud-reports").replaceChildren();
  byId("cloud-status").textContent = "";
}

function reportRow(report, local) {
  const actions = [makeButton("Download JPG", () => downloadReportJpg(report))];
  if (local) actions.unshift(makeButton("Sync report", async () => {
    let account = await libraryAccount();
    if (!account) {
      if (!await chrome.permissions.contains(accountPermission())) {
        await openLibrary();
        showMessage("Sign in on the website, leave it open, then choose Sync report again.");
        return;
      }
      account = new OnlineAccount();
    }
    const user = await account.getCurrentUser();
    if (!user) throw new AnalyzerError("LOGIN", "Log in on the ClauseLens website first.");
    if (!confirm("Copy this report including quoted policy text to " + user.email + "?")) return;
    await account.saveReport({ ...report, expectedUserId: user.id });
    await refreshCloud();
    showMessage("Report saved to your account.");
  }));
  return makeRow(report.title, [showDate(report.analyzedAt || report.createdAt), report.summary], actions);
}

async function refreshCloud() {
  clearCloud();
  const current = generation;
  try {
    let account = await libraryAccount();
    if (!account) {
      if (!await chrome.permissions.contains(accountPermission())) {
        byId("cloud-status").textContent = "Open the website and sign in to connect.";
        return;
      }
      account = new OnlineAccount();
    }
    const user = await account.getCurrentUser();
    const reports = user ? await account.getReports() : [];
    if (current !== generation) return;
    byId("cloud-status").textContent = user ? user.email + " - " + reports.length + " reports" : "Log in on the ClauseLens website.";
    byId("cloud-reports").replaceChildren(...reports.map(item => reportRow(item, false)));
  } catch (error) {
    if (current === generation) byId("cloud-status").textContent = error.message;
  }
}

byId("refresh-cloud").addEventListener("click", () => runTask(async () => {
  if (!await libraryAccount() && !await chrome.permissions.contains(accountPermission())) return openLibrary();
  await refreshCloud();
}));
byId("copy-to-account").addEventListener("click", () => runTask(async () => {
  await requestAccess();
  const count = await copyToAccount(user => confirm("Copy ALL local records, including reports, quotations, emails, phone numbers and full archived policies to " + user.email + " at " + CONFIG.apiBaseUrl + "?"));
  if (count === null) return;
  await refreshCloud();
  showMessage(count + " records are now in your account.");
}));

byId("open-online").addEventListener("click", () => runTask(() => openLibrary()));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearCloud();
  else runTask(showAll);
});
if (location.hash === "#offline") showMessage("Website unavailable. Showing local records.", true);

// ---------- Start ----------

async function showAll() {
  const footprints = await listFootprints();
  const agreements = await listAgreements();
  const snapshots = await listSnapshots();
  byId("footprint-list").replaceChildren(...footprints.map(makeFootprintRow));
  byId("agreement-list").replaceChildren(...agreements.map(makeAgreementRow));
  byId("snapshot-list").replaceChildren(...snapshots.map(makeSnapshotRow));
  fillCompareForm(snapshots);
  const reports = await readList(HISTORY_KEY);
  byId("local-reports").replaceChildren(...reports.map(item => reportRow(item, true)));
  await refreshCloud();
}
runTask(showAll);
