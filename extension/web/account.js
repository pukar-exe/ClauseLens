// Connect the existing account buttons to the real API. No password is stored here.
const onlineAccount = new OnlineAccount();
const accountDialog = document.getElementById("account-dialog");
const accountForm = document.getElementById("account-form");
const accountMessage = document.getElementById("account-message");
let accountMode = "login";
let returnSection = "";

function openAccount(mode) {
  accountMode = mode;
  accountForm.reset();
  accountMessage.textContent = "";
  const title = mode === "signup" ? "Create your account" : "Log in";
  document.getElementById("account-title").textContent = title;
  document.getElementById("account-submit").textContent = title;
  accountForm.elements.password.autocomplete = mode === "signup" ? "new-password" : "current-password";
  setMenuOpen(false);
  accountDialog.showModal();
}

for (const button of document.querySelectorAll("[data-account]")) {
  button.addEventListener("click", () => {
    if (isExtensionPage) { chrome.tabs.create({ url: CONFIG.apiBaseUrl }); return; }
    openAccount(button.dataset.account);
  });
}

const downloadExtension = document.getElementById("download-extension");
if (downloadExtension) downloadExtension.href = CONFIG.apiBaseUrl + "/clauselens-extension.zip";
accountDialog.addEventListener("close", () => {
  accountForm.reset();
  returnSection = "";
});

function dashboardAddress() {
  return CONFIG.dashboardUrl;
}
function showAccountState(user) {
  document.getElementById("my-dashboard").hidden = !user;
  for (const button of document.querySelectorAll("[data-account]")) button.hidden = Boolean(user);
}
document.getElementById("my-dashboard").addEventListener("click", () => location.assign(dashboardAddress()));

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = document.getElementById("account-submit");
  submit.disabled = true;
  accountMessage.textContent = "Connecting…";
  try {
    const { email, password } = accountForm.elements;
    const user = accountMode === "signup"
      ? await onlineAccount.registerUser(email.value, password.value)
      : await onlineAccount.loginUser(email.value, password.value);
    showAccountState(user);
    const destination = returnSection;
    accountDialog.close();
    if (destination) location.replace(dashboardAddress() + destination);
  } catch (error) {
    accountMessage.textContent = error.message;
  } finally {
    accountForm.elements.password.value = "";
    submit.disabled = false;
  }
});

document.getElementById("save-online").addEventListener("click", async () => {
  if (!currentReport) return;
  try {
    const user = await onlineAccount.getCurrentUser();
    if (!user) {
      showMessage("Log in to save a report online.", true);
      return;
    }
    if (!confirm("Save this report, including its quoted policy text, to " + user.email + "?")) return;
    await onlineAccount.saveReport({ ...currentReport, expectedUserId: user.id });
    showMessage("Report saved to your account.");
  } catch (error) { showMessage(error.message, true); }
});

// For extension pages, sign in on the actual website, never inside the copied page.
if (isExtensionPage) {
  document.getElementById("save-online").hidden = true;
} else {
  // Consume a one-time library request. Never accept a URL from the address bar.
  const section = new URLSearchParams(location.search).get("library");
  if (section === "reports" || section === "agreements") {
    returnSection = "#" + section;
    history.replaceState(null, "", location.pathname);
    openAccount("login");
  } else {
    onlineAccount.getCurrentUser().then(showAccountState).catch(() => {});
  }
}
