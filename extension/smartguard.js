// Smart Guard: notices when a page is about to ask you to agree to something.
// It runs only on websites where the user switched it on.
//
// It looks at labels, links and buttons. It never reads what is typed into a
// field, never ticks a box, never presses a button and never blocks the page.
//
// For the floating shield: a second file can use window.clauseLensSmartGuard.
// See FRONTEND_INTEGRATION.md.
(function () {
  if (window.clauseLensSmartGuard) return;

  const POLICY_WORDS = /\b(terms|conditions|privacy|cookie|polic(y|ies)|user agreement|legal)\b/i;
  const MAX_SCANS = 15; // then we stop, so a busy page never becomes slow
  const listeners = [];
  let lastSignature = "";
  let lastDetection = null;
  let scanCount = 0;
  let timer = null;

  // innerText puts a space between two boxes. textContent would glue their words together.
  function getWords(element) {
    return (element ? element.innerText || element.textContent : "").replace(/\s+/g, " ").trim();
  }

  function isVisible(element) {
    return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
  }

  function findVisible(selector) {
    return [...document.querySelectorAll(selector)].filter(isVisible);
  }

  function getButtons(place) {
    return [...place.querySelectorAll("button, [role='button'], a[class*='button' i], a[class*='btn' i], input[type='submit']")].filter(isVisible);
  }

  // The text on a submit button is a label written by the website, not user input.
  function getButtonWords(button) {
    return button.tagName === "INPUT" ? button.getAttribute("value") || "" : getWords(button);
  }

  function hasButton(place, pattern) {
    return getButtons(place).some((button) => pattern.test(getButtonWords(button)));
  }

  // ---------- One small function for each kind of agreement ----------

  function getCheckboxLabel(checkbox) {
    const label = checkbox.labels && checkbox.labels[0];
    return getWords(label || checkbox.parentElement).slice(0, 500);
  }

  function hasTermsCheckbox() {
    return [...document.querySelectorAll("input[type='checkbox'], [role='checkbox']")].some((checkbox) => {
      const label = getCheckboxLabel(checkbox);
      return /\b(agree|accept|consent|have read)\b/i.test(label) && POLICY_WORDS.test(label);
    });
  }

  function hasCookieBanner() {
    const places = findVisible("[role='dialog'], dialog, [id*='cookie' i], [class*='cookie' i], [id*='consent' i], [class*='consent' i]");
    return places.some((place) => /\bcookies?\b/i.test(getWords(place)) && hasButton(place, /\b(accept|allow|agree|ok|got it)\b/i));
  }

  function hasRegistrationForm() {
    return findVisible("form").some((form) => {
      const hasPassword = form.querySelector("input[type='password']") !== null;
      return hasPassword && hasButton(form, /\b(sign up|register|create (an |my |your )?account|join)\b/i);
    });
  }

  function hasFreeTrial() {
    return hasButton(document, /\b(free trial|start (my |your )?trial|try (it )?(for )?free)\b/i);
  }

  function hasSubscription() {
    const hasPrice = /\b(per|a|\/) ?(month|year|week)\b|\b(monthly|yearly|annual) (plan|billing|subscription)\b/i.test(getWords(document.body).slice(0, 50000));
    return hasPrice && hasButton(document, /\b(subscribe|start (my |your )?(plan|membership|subscription)|choose (this )?plan|upgrade)\b/i);
  }

  function hasCheckout() {
    return hasButton(document, /\b(place (my |your )?order|pay now|complete (my |your )?(purchase|order)|confirm and pay|buy now)\b/i);
  }

  function hasUpdatedTerms() {
    return findVisible("[role='dialog'], dialog, [role='alert'], [role='status'], [class*='banner' i], [class*='notice' i], [class*='modal' i]").some((place) => {
      const words = getWords(place);
      return words.length < 1500 && /\b(updat(ed|ing)|chang(ed|ing|es to)|new|revised)\b.{0,40}\b(terms|privacy policy|conditions|user agreement)\b/i.test(words);
    });
  }

  function findPolicyLinks() {
    const links = [];
    for (const link of document.querySelectorAll("a[href]")) {
      const label = getWords(link).slice(0, 100);
      const isWebLink = link.protocol === "https:" || link.protocol === "http:";
      const isKnown = links.some((item) => item.url === link.href);
      if (isWebLink && label && POLICY_WORDS.test(label) && !isKnown) links.push({ label: label, url: link.href });
    }
    return links.slice(0, 5);
  }

  // Returns { types, links }. Links alone are not an agreement: most pages have some.
  function detectAgreement() {
    const checks = {
      "terms-checkbox": hasTermsCheckbox,
      "cookie-banner": hasCookieBanner,
      "registration": hasRegistrationForm,
      "free-trial": hasFreeTrial,
      "subscription": hasSubscription,
      "checkout": hasCheckout,
      "updated-terms": hasUpdatedTerms
    };
    const types = [];
    for (const type of Object.keys(checks)) {
      if (checks[type]()) types.push(type);
    }
    return { types: types, links: findPolicyLinks() };
  }

  // ---------- Watching the page ----------

  // Sends a message to background.js. If the extension was just reloaded, this
  // old copy cannot talk to it any more, so it stops quietly.
  async function tellExtension(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      observer.disconnect();
      return null;
    }
  }

  async function scan() {
    scanCount++;
    if (scanCount >= MAX_SCANS) observer.disconnect();
    const detection = detectAgreement();
    const signature = location.pathname + "|" + detection.types.join(",");
    if (detection.types.length === 0 || signature === lastSignature) return;
    lastSignature = signature;

    // background.js answers "false" when Smart Guard is paused or this was dismissed.
    const answer = await tellExtension({ type: "agreement-detected", detection: { ...detection, signature: signature } });
    if (!answer || !answer.shouldShow) return;
    lastDetection = detection;
    for (const listener of listeners) listener(detection);
  }

  // Waits until the page is calm for one second, so many small changes cause one scan.
  function scanSoon() {
    clearTimeout(timer);
    timer = setTimeout(scan, 1000);
  }

  const observer = new MutationObserver(scanSoon);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scanSoon();

  chrome.runtime.onMessage.addListener(message => {
    if (message.type !== "guard-visibility") return;
    if (!message.enabled) {
      observer.disconnect();
      clearTimeout(timer);
      lastDetection = null;
    } else {
      lastSignature = "";
      scanCount = 0;
      observer.observe(document.documentElement, { childList: true, subtree: true });
      scanSoon();
    }
  });

  // ---------- For the floating shield ----------
  window.clauseLensSmartGuard = {
    // Calls your function with { types, links } when an agreement appears.
    onDetected(listener) {
      listeners.push(listener);
      if (lastDetection) listener(lastDetection);
    },
    // Reads the policy behind a link, or this page when there is no link.
    analyze: (policyUrl) => tellExtension({ type: "analyze-agreement", policyUrl: policyUrl || "" }),
    viewReport: (reportId) => tellExtension({ type: "open-report", reportId: reportId }),
    dismiss: () => tellExtension({ type: "dismiss-agreement" }),
    pause: () => tellExtension({ type: "smartguard-pause", isPaused: true }),
    resume: () => tellExtension({ type: "smartguard-pause", isPaused: false }),
    disableSite: () => tellExtension({ type: "smartguard-disable" })
  };
})();
