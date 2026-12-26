// Everything that is not the analyzer: menu, theme, language and small animations.

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Phone menu ----------
const menuButton = document.getElementById("menu-button");
const menu = document.getElementById("menu");

function setMenuOpen(isOpen) {
  menu.classList.toggle("is-open", isOpen);
  menuButton.setAttribute("aria-expanded", String(isOpen));
}
menuButton.addEventListener("click", () => setMenuOpen(!menu.classList.contains("is-open")));
menu.addEventListener("click", (event) => {
  if (event.target.closest("a")) setMenuOpen(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setMenuOpen(false);
});

// ---------- Green pill on the current menu item ----------
const menuLinks = document.querySelectorAll("#nav-links a");

function updateActiveLink() {
  // The current section is the last one whose top has passed the upper part of the screen.
  let currentLink = menuLinks[0];
  for (const link of menuLinks) {
    const section = document.querySelector(link.getAttribute("href"));
    if (section.getBoundingClientRect().top < window.innerHeight * 0.4) currentLink = link;
  }
  // The last section is short, so choose it when the page reaches the bottom.
  const isAtBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  if (isAtBottom) currentLink = menuLinks[menuLinks.length - 1];

  for (const link of menuLinks) {
    if (link === currentLink) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", updateActiveLink, { passive: true });
updateActiveLink();

// ---------- Dark / light ----------
document.getElementById("theme-button").addEventListener("click", () => {
  const newTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(newTheme); // from theme.js
  saveSetting("termsguard-theme", newTheme);
});

// ---------- Language ----------
const languageSelect = document.getElementById("language-select");
languageSelect.value = readSetting("termsguard-language") === "ne" ? "ne" : "en";
setLanguage(languageSelect.value); // from translations.js

languageSelect.addEventListener("change", () => {
  setLanguage(languageSelect.value);
  saveSetting("termsguard-language", languageSelect.value);
  document.dispatchEvent(new Event("languagechange")); // app.js listens for this
});

// ---------- Log in / Sign up ----------
// There is no server, so we say so instead of pretending to save a password.
const accountDialog = document.getElementById("account-dialog");
for (const button of document.querySelectorAll("[data-account]")) {
  button.addEventListener("click", () => {
    document.getElementById("account-title").textContent = button.textContent;
    setMenuOpen(false);
    accountDialog.showModal();
  });
}

// ---------- Fade in while scrolling ----------
// IntersectionObserver tells us when something comes into view.
const viewObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      entry.target.classList.add("is-visible");
      viewObserver.unobserve(entry.target);
    }
  }
}, { threshold: 0.15 });
document.querySelectorAll(".fade-in").forEach((element) => viewObserver.observe(element));
