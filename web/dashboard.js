// The dashboard uses the same API as the extension; private data stays on the server.
const account = new OnlineAccount();
const byId = (id) => document.getElementById(id);
const footprintForm = byId("footprint-form");
let editedId = "";

function message(text, error = false) {
  byId("dashboard-message").textContent = text;
  byId("dashboard-message").classList.toggle("is-error", error);
}
async function run(task, button) {
  if (button) button.disabled = true;
  try { await task(); } catch (error) { message(error.message, true); }
  finally { if (button) button.disabled = false; }
}
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function button(label, action) {
  const node = element("button", label);
  node.type = "button";
  node.className = "plain-button";
  node.addEventListener("click", () => run(action, node));
  return node;
}
function date(value) { return value ? new Date(value).toLocaleString() : "Unknown"; }
function rating(value) { return Number.isInteger(value) ? value + "/100" : "Not rated"; }
function row(title, details, buttons) {
  const node = element("li", "");
  node.append(element("strong", title));
  for (const line of details.filter(Boolean)) node.append(element("p", line));
  node.append(...buttons);
  return node;
}
function removeButton(action) {
  return button("Delete", async () => {
    if (!confirm("Delete this record from your online account?")) return;
    await action();
    await refresh();
    message("Record deleted.");
  });
}
function drawList(id, items, makeRow) {
  byId(id).replaceChildren(...(items.length ? items.map(makeRow) : [element("li", "Nothing saved yet.")]));
}
function download(data, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function formValues(form) { return Object.fromEntries(new FormData(form)); }
function utc(value) { return value ? new Date(value).toISOString() : ""; }

async function editFootprint(id) {
  const item = await account.getFootprint(id);
  footprintForm.reset();
  editedId = id;
  for (const name of ["domain","websiteName","email","phone","username","accountStatus","deletionStatus","confirmationStatus","notes"]) {
    footprintForm.elements[name].value = item[name] || "";
  }
  if (item.registeredAt) {
    const localDate = new Date(item.registeredAt);
    localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
    footprintForm.elements.registeredAt.value = localDate.toISOString().slice(0,16);
  }
  footprintForm.elements.isOlderAccount.checked = item.isOlderAccount;
  byId("footprint-details").open = true;
  footprintForm.elements.domain.focus();
}
footprintForm.addEventListener("reset", () => { editedId = ""; });
footprintForm.addEventListener("submit", (event) => {
  event.preventDefault();
  run(async () => {
    const values = formValues(footprintForm);
    values.registeredAt = utc(values.registeredAt);
    values.isOlderAccount = footprintForm.elements.isOlderAccount.checked;
    if (editedId) await account.updateFootprint(editedId, values);
    else await account.saveFootprint(values);
    footprintForm.reset();
    byId("footprint-details").open = false;
    await refresh();
    message("Account saved.");
  }, event.submitter);
});
byId("agreement-form").addEventListener("submit", (event) => {
  event.preventDefault();
  run(async () => {
    const values = formValues(event.target);
    values.decidedAt = utc(values.decidedAt);
    values.recordSource = "manual";
    await account.saveAgreement(values);
    event.target.reset();
    await refresh();
    message("Decision saved.");
  }, event.submitter);
});

async function refresh() {
  const [footprints, agreements, policies, reports] = await Promise.all([
    account.getFootprints(), account.getAgreements(), account.getPolicies(), account.getReports()
  ]);
  byId("report-count").textContent = reports.length;
  byId("account-count").textContent = footprints.length;
  byId("accepted-count").textContent = agreements.filter(item => item.decision === "accepted").length;
  byId("declined-count").textContent = agreements.filter(item => item.decision === "declined").length;
  byId("policy-count").textContent = policies.length;
  drawList("footprint-list", footprints, item => row(item.websiteName, [
    item.domain, [item.email,item.phone,item.username].filter(Boolean).join(" · "), "Registered: " + date(item.registeredAt), "Status: " + item.accountStatus
  ], [button("Edit", () => editFootprint(item.id)), removeButton(() => account.deleteFootprint(item.id))]));
  drawList("agreement-list", agreements, item => {
    const actions = [removeButton(() => account.deleteAgreement(item.id))];
    if (item.decision === "unconfirmed") for (const decision of ["accepted", "declined"]) {
      actions.unshift(button("I " + decision, async () => {
        await account.updateAgreement(item.id, { decision, decidedAt: new Date().toISOString(), recordSource: "user-confirmed" });
        await refresh();
      }));
    }
    return row(item.websiteName + " — " + item.decision, [item.agreementType, "Decision: " + date(item.decidedAt), "Risk: " + rating(item.score), item.policyUrl], actions);
  });
  drawList("policy-list", policies, item => row(item.title, [item.domain, "Archived: " + date(item.capturedAt), "Risk: " + rating(item.score)], [
    button("Download policy", async () => download(await account.getPolicy(item.id), "clauselens-policy.json")),
    removeButton(() => account.deletePolicy(item.id))
  ]));
  drawList("report-list", reports, item => row(item.title, ["Risk: " + rating(item.score), item.summary], [
    button("Download JPG", () => downloadReportJpg(item)), removeButton(() => account.deleteReport(item.id))
  ]));
  const compare = byId("compare-form");
  compare.hidden = policies.length < 2;
  for (const field of ["oldId","newId"]) {
    compare.elements[field].replaceChildren(...policies.map(item => new Option(item.title + " — " + date(item.capturedAt), item.id)));
  }
  if (policies.length > 1) compare.elements.oldId.value = policies[1].id;
}
byId("compare-form").addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const { oldId, newId } = formValues(event.target);
    if (oldId === newId) throw new Error("Choose two different versions.");
    const changes = await account.comparePolicies(oldId, newId);
    const result = byId("compare-result");
    result.replaceChildren(element("h3", changes.summary));
    for (const text of changes.added.slice(0,50)) result.append(element("p", "Added: " + text));
    for (const text of changes.removed.slice(0,50)) result.append(element("p", "Removed: " + text));
    for (const pair of changes.modified.slice(0,50)) result.append(element("p", "Changed: " + pair.before + " → " + pair.after));
  }, event.submitter);
});
byId("export-data").addEventListener("click", event => run(async () => {
  download(await account.exportData(), "clauselens-account.json");
}, event.currentTarget));
byId("logout").addEventListener("click", event => run(async () => {
  await account.logoutUser();
  location.assign("index.html");
}, event.currentTarget));
byId("delete-account").addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    if (!confirm("Permanently delete this account and all its online records?")) return;
    try { await account.deleteAccount(event.target.elements.password.value); location.assign("index.html"); }
    finally { event.target.reset(); }
  }, event.submitter);
});
let dashboardUser;
let revision = 0;
function loadDashboard() {
  const current = ++revision;
  run(async () => {
    const user = await account.getCurrentUser();
    if (current !== revision) return;
    if (dashboardUser && dashboardUser !== user?.id) return location.reload();
    dashboardUser = user?.id;
    byId("identity").textContent = user ? user.email : "Log in to view your private records.";
    byId("signed-out").hidden = Boolean(user);
    if (!user && ["#reports", "#agreements"].includes(location.hash)) {
      byId("signed-out").querySelector("a").href = "index.html?library=" + location.hash.slice(1);
    }
    byId("logout").hidden = !user;
    if (user) {
      await refresh();
      if (current !== revision) return;
      byId("private-dashboard").hidden = false;
      if (location.hash === "#reports") byId("reports").scrollIntoView();
      if (location.hash === "#agreements") byId("agreement-list").scrollIntoView();
    }
  });
}
window.addEventListener("pageshow", loadDashboard);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) byId("private-dashboard").hidden = true;
  else loadDashboard();
});

window.addEventListener("clauselens-saved", loadDashboard);
const reportUpdates = new BroadcastChannel("clauselens-refresh");
reportUpdates.onmessage = loadDashboard;
