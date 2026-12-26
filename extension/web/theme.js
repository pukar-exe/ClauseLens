// Runs in the <head>, before the page is drawn, so the wrong theme never flashes.

// Storage can be blocked by the browser, so every read and write is protected.
function readSetting(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function saveSetting(key, value) {
  try { localStorage.setItem(key, value); } catch { /* the page still works */ }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

const deviceTheme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
setTheme(readSetting("termsguard-theme") === "dark" ? "dark" : readSetting("termsguard-theme") === "light" ? "light" : deviceTheme);
