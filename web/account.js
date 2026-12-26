// Connect the existing account buttons to the real API. No password is stored here.
const onlineAccount = new OnlineAccount();
const accountDialog = document.getElementById("account-dialog");
const accountForm = document.getElementById("account-form");
const accountMessage = document.getElementById("account-message");
let accountMode = "login";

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
accountDialog.addEventListener("close", () => accountForm.reset());

function dashboardAddress() {
  return CONFIG.apiBaseUrl + "/dashboard.html";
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
    accountDialog.close();
    location.assign(dashboardAddress());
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
    if (!await onlineAccount.getCurrentUser()) {
      showMessage("Log in to save a report online.", true);
      return;
    }
    if (!confirm("Save this report, including its quoted policy text, to your online account?")) return;
    await onlineAccount.saveReport(currentReport);
    showMessage("Report saved to your account.");
  } catch (error) { showMessage(error.message, true); }
});

// For extension pages, sign in on the actual website, never inside the copied page.
if (isExtensionPage) {
  document.getElementById("save-online").hidden = true;
} else {
  onlineAccount.getCurrentUser().then(showAccountState).catch(() => {});
}
