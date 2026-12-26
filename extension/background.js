// The part of the extension that keeps working when the small window is closed.
// popup.js and smartguard.js send it messages, and it sends back an answer.
importScripts("shared/config.js", "shared/schema.js", "shared/localEngine.js", "shared/provider.js", "shared/records.js", "storage.js", "library-bridge.js");

const SMART_GUARD_KEY = "clauselens-smartguard";
// Files that Smart Guard adds to a website. The floating shield can be added here later.
const SMART_GUARD_FILES = ["smartguard.js", "guard-ui.js"];

// Websites' own code can never read our storage, and neither can our files inside a page.
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

// Short-lived notes about one tab. Chrome forgets them when the browser closes.
async function getTabNote(name, tabId) {
  const key = name + "-" + tabId;
  return (await chrome.storage.session.get(key))[key] || null;
}

async function setTabNote(name, tabId, value) {
  await chrome.storage.session.set({ [name + "-" + tabId]: value });
}

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(["job-" + tabId, "agreement-" + tabId]);
});

// ---------- Reading a page ----------

// Explains in plain words why Chrome or the page does not let us read.
function checkAddress(url) {
  const isStore = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(url);
  if (isStore || !/^(https?|file):/.test(url)) {
    throw new AnalyzerError("BLOCKED", "Chrome does not let extensions read this page. Open a normal website first.");
  }
  if (/\.pdf($|[?#])/i.test(url)) throwPdfError();
}

function throwPdfError() {
  throw new AnalyzerError("PDF", "We couldn't read this policy fully. It is a PDF: copy its text and paste it into the web app.");
}

// Asks every frame we may read, and keeps the one with the most legal words.
// The longest frame is often an advert or a chat window, so length is not used.
async function readFrames(tabId) {
  const target = { tabId: tabId, allFrames: true };
  try {
    await chrome.scripting.executeScript({ target: target, files: ["content.js"] });
    return await chrome.scripting.executeScript({ target: target, func: () => window.termsGuardPage.getPage() });
  } catch {
    throw new AnalyzerError("BLOCKED", "Chrome does not let extensions read this page. Copy the text and paste it into the web app.");
  }
}

// Returns { text, url, title, frameId, limits, notes }
async function readTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  checkAddress(tab.url || "");
  const frames = (await readFrames(tabId)).filter((frame) => frame.result);
  if (frames.length === 0) throw new AnalyzerError("BLOCKED", "This page could not be read. Reload it and try again.");

  let best = frames[0]; // the page itself comes first
  for (const frame of frames) {
    if (frame.result.legalWords > best.result.legalWords) best = frame;
  }
  const page = best.result;
  if (page.contentType === "application/pdf") throwPdfError();
  if (page.text.length < CONFIG.minCharacters) {
    const reason = page.hasLogin ? "It seems to be behind a login." : "The page is empty, still loading, or a type we do not support.";
    throw new AnalyzerError("EMPTY", "We couldn't read this policy fully. " + reason);
  }

  const limits = [];
  const notes = [];
  const blockedFrames = frames.flatMap((frame) => frame.result.blockedFrames);
  if (blockedFrames.length > 0) {
    limits.push("We couldn't read this policy fully. A part comes from another website: " + blockedFrames.join(", ") + ".");
  }
  if (page.collapsedParts > 0) notes.push(`${page.collapsedParts} closed sections of the page were read too.`);
  if (page.suspiciousText.length > 0) {
    notes.push(`This page has ${page.suspiciousText.length} characters of text that people cannot see. We left them out of the result.`);
  }
  return { text: page.text, url: tab.url, title: tab.title || "", frameId: best.frameId, limits: limits, notes: notes };
}

// ---------- Analyzing a page ----------

// hasConsent is only true when the user ticked the box in the popup just now.
async function analyzeTab(tabId, useServer, hasConsent) {
  const page = await readTab(tabId);
  const text = page.text.slice(0, CONFIG.maxLocalCharacters);
  if (text.length < page.text.length) page.limits.push("We couldn't read this policy fully, because it is extremely long.");

  const isTooLong = text.length > CONFIG.maxCharacters;
  if (useServer && isTooLong) page.notes.push("This text is too long for the server, so the rules on this device read it.");
  const provider = createProvider(useServer && !isTooLong ? "backend" : "local", extensionStorage);
  const report = await runAnalysis(provider, {
    title: page.title, url: page.url, text: text, consent: hasConsent === true, limits: page.limits, notes: page.notes
  });
  return { report: report, frameId: page.frameId, changes: await findChanges(page.url, text) };
}

// If the user archived this policy before, says what is different now.
async function findChanges(url, text) {
  const snapshot = await findLatestSnapshot(url);
  if (!snapshot || snapshot.hash === await makeSha256(text.trim())) return null;
  const changes = comparePolicies(snapshot.text, text);
  return changes.hasMeaningfulChange ? { since: snapshot.capturedAt, summary: changes.summary } : null;
}

// Runs an analysis and writes down how it is going, so a popup that is
// closed and opened again can show the right thing.
async function runJob(tabId, work) {
  const running = await getTabNote("job", tabId);
  if (running && running.isRunning && Date.now() - running.startedAt < 60000) {
    throw new AnalyzerError("BUSY", "This page is being read already. Please wait a moment.");
  }
  await setTabNote("job", tabId, { isRunning: true, startedAt: Date.now() });
  try {
    const result = await work();
    await setTabNote("job", tabId, { isRunning: false, changes: result.changes, reportId: result.report.id });
    return result;
  } catch (error) {
    await setTabNote("job", tabId, { isRunning: false });
    throw error;
  }
}

// Reads the page again and looks for a saved report of exactly this text.
async function findSavedReport(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const provider = createProvider("local", extensionStorage);
  const job = await getTabNote("job", tabId);
  const detection = await getTabNote("agreement", tabId);
  if (job?.reportId && detection) {
    const linked = await provider.findById(job.reportId);
    const link = linked && detection.links.find(item => cleanUrl(item.url) === linked.sourceUrl);
    if (link) return { report: linked, frameId: 0, changes: job.changes, policyUrl: link.url, isOutdated: false };
  }
  const oldReport = await provider.findByUrl(tab.url);
  if (!oldReport) return { report: null, isOutdated: false };
  const page = await readTab(tabId);
  const report = await provider.findCurrent(page.text.slice(0, CONFIG.maxLocalCharacters));
  const changes = report && job && job.reportId === report.id ? job.changes : null;
  return { report: report, frameId: page.frameId, changes: changes, isOutdated: !report };
}

// Saves the full text of the page, but only the text that belongs to the report.
async function archiveTab(tabId, reportId) {
  const provider = createProvider("local", extensionStorage);
  const report = await provider.findById(reportId);
  const page = await readTab(tabId);
  const text = page.text.trim();
  if (!report || report.textHash !== makeTextHash(text)) {
    throw new AnalyzerError("CHANGED", "The page changed since the analysis. Analyze it again first.");
  }
  return saveSnapshot({
    title: report.title, domain: new URL(page.url).hostname, policyUrl: page.url,
    policyType: guessPolicyType(page.title, page.url), text: text, report: report
  });
}

// Opens our own copy of the website. Only an id is in the address, never any text.
async function openReport(reportId) {
  const address = chrome.runtime.getURL("web/index.html") + "#report=" + encodeURIComponent(reportId);
  const tabs = await chrome.tabs.query({ url: address });
  if (tabs[0]) {
    await chrome.tabs.update(tabs[0].id, { active: true });
  } else {
    await chrome.tabs.create({ url: address });
  }
}

// ---------- Smart Guard ----------

async function getGuardSettings() {
  const saved = await extensionStorage.get(SMART_GUARD_KEY);
  return { isPaused: false, sites: [], ...saved };
}

function hasPermission(site) {
  return chrome.permissions.contains({ origins: [site + "/*"] });
}

// Tells Chrome on which websites it should start smartguard.js.
async function updateGuardScripts() {
  const settings = await getGuardSettings();
  const allowedSites = [];
  for (const site of settings.sites) {
    if (await hasPermission(site)) allowedSites.push(site + "/*");
  }
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: ["smartguard"] });
  if (existing.length > 0) await chrome.scripting.unregisterContentScripts({ ids: ["smartguard"] });
  if (allowedSites.length === 0 || settings.isPaused) return;
  await chrome.scripting.registerContentScripts([{
    id: "smartguard", matches: allowedSites, js: SMART_GUARD_FILES, runAt: "document_idle", persistAcrossSessions: true
  }]);
}

async function updateVisibleGuards() {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.url || !/^https?:/.test(tab.url)) continue;
    const state = await getGuardState(new URL(tab.url).origin);
    const enabled = state.isOn && !state.isPaused;
    if (!enabled) await forgetAgreement(tab.id, false).catch(() => {});
    await chrome.tabs.sendMessage(tab.id, { type: "guard-visibility", enabled }).catch(() => {});
  }
}

async function changeGuardSettings(change) {
  await withLock(async () => {
    const settings = await getGuardSettings();
    change(settings);
    await extensionStorage.set(SMART_GUARD_KEY, settings);
    await updateGuardScripts();
  });
  await updateVisibleGuards();
}

// Starts Smart Guard in the tabs of this website that are open already.
async function startGuardInOpenTabs(site) {
  const tabs = await chrome.tabs.query({ url: site + "/*" });
  for (const tab of tabs) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: SMART_GUARD_FILES }).catch(() => {});
  }
}

async function enableSite(site) {
  await changeGuardSettings((settings) => {
    if (!settings.sites.includes(site)) settings.sites.push(site);
    settings.isPaused = false;
  });
  if (await hasPermission(site)) await startGuardInOpenTabs(site);
}

async function disableSite(site) {
  await changeGuardSettings((settings) => {
    settings.sites = settings.sites.filter((item) => item !== site);
  });
  // Give the permission back to the user as well.
  await chrome.permissions.remove({ origins: [site + "/*"] }).catch(() => {});
}

// The user can also take away a permission in Chrome's own settings.
chrome.permissions.onRemoved.addListener(async () => { await updateGuardScripts(); await updateVisibleGuards(); });
chrome.permissions.onAdded.addListener(async () => {
  await updateGuardScripts();
  const settings = await getGuardSettings();
  for (const site of settings.sites) {
    if (await hasPermission(site)) await startGuardInOpenTabs(site);
  }
});
chrome.runtime.onInstalled.addListener(updateGuardScripts);

async function getGuardState(site) {
  const settings = await getGuardSettings();
  const isOn = settings.sites.includes(site) && await hasPermission(site);
  return { isOn: isOn, isPaused: settings.isPaused };
}

// The message comes from inside a website, so we check every value again.
function cleanDetection(raw) {
  const links = Array.isArray(raw?.links) ? raw.links : [];
  const types = Array.isArray(raw?.types) ? raw.types : [];
  return {
    signature: cleanText(raw?.signature, 300),
    types: types.map((type) => cleanText(type, 30)).slice(0, 10),
    links: links
      .filter((link) => link && /^https?:\/\//.test(link.url))
      .map((link) => ({ label: cleanText(link.label, 100), url: String(link.url).slice(0, 2000) }))
      .slice(0, 5)
  };
}

async function rememberAgreement(tab, rawDetection) {
  const site = new URL(tab.url).origin;
  const state = await getGuardState(site);
  if (!state.isOn || state.isPaused) return { shouldShow: false };

  const detection = { ...cleanDetection(rawDetection), site: site };
  const { dismissed = [] } = await chrome.storage.session.get("dismissed");
  if (dismissed.includes(site + detection.signature)) return { shouldShow: false };

  await setTabNote("agreement", tab.id, detection);
  await chrome.action.setBadgeBackgroundColor({ color: "#0a8632", tabId: tab.id });
  await chrome.action.setBadgeText({ text: "!", tabId: tab.id });
  return { shouldShow: true };
}

async function forgetAgreement(tabId, rememberChoice) {
  const detection = await getTabNote("agreement", tabId);
  await chrome.storage.session.remove("agreement-" + tabId);
  await chrome.action.setBadgeText({ text: "", tabId: tabId });
  if (!detection || !rememberChoice) return;
  await chrome.tabs.sendMessage(tabId, { type: "guard-dismissed" }).catch(() => {});
  const { dismissed = [] } = await chrome.storage.session.get("dismissed");
  await chrome.storage.session.set({ dismissed: [...dismissed, detection.site + detection.signature].slice(-200) });
}

// A new page in the tab means the old agreement is gone.
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === "loading") {
    forgetAgreement(tabId, false).catch(() => {});
    chrome.storage.session.remove("job-" + tabId).catch(() => {});
  }
});

function waitUntilLoaded(tabId) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(check);
      resolve();
    };
    const check = (changedId, change) => {
      if (changedId === tabId && change.status === "complete") finish();
    };
    const timer = setTimeout(finish, 15000);
    chrome.tabs.onUpdated.addListener(check);
    chrome.tabs.get(tabId).then((tab) => { if (tab.status === "complete") finish(); });
  });
}

// Opens the policy behind a link in a quiet tab, reads it, and closes the tab.
// Without a link, the page itself is analyzed.
async function analyzeAgreement(tabId, policyUrl) {
  if (!policyUrl) return analyzeTab(tabId, false);
  return withPolicyTab(tabId, policyUrl, policyTabId => analyzeTab(policyTabId, false));
}

async function withPolicyTab(tabId, policyUrl, task) {
  const detection = await getTabNote("agreement", tabId);
  if (!detection || !detection.links.some((link) => link.url === policyUrl)) {
    throw new AnalyzerError("UNKNOWN_LINK", "This link was not found on the page.");
  }
  checkAddress(policyUrl);
  if (!(await hasPermission(new URL(policyUrl).origin))) {
    throw new AnalyzerError("NEEDS_PERMISSION", "This policy is on another website. Open it and click the ClauseLens icon there.");
  }
  const policyTab = await chrome.tabs.create({ url: policyUrl, active: false, openerTabId: tabId });
  try {
    await waitUntilLoaded(policyTab.id);
    return await task(policyTab.id);
  } finally {
    await chrome.tabs.remove(policyTab.id).catch(() => {});
  }
}

// ---------- Messages ----------

// Messages that smartguard.js may send from inside a website. Everything else
// is only answered when it comes from our own popup.
const PAGE_MESSAGES = ["agreement-detected", "analyze-agreement", "open-report", "dismiss-agreement", "smartguard-pause", "smartguard-disable"];

async function handleMessage(message, tabId, tab) {
  const site = tab && tab.url ? new URL(tab.url).origin : "";
  switch (message.type) {
    case "analyze": return runJob(tabId, () => analyzeTab(tabId, message.useServer === true, message.hasConsent === true));
    case "find-saved": return findSavedReport(tabId);
    case "get-job": return getTabNote("job", tabId);
    case "archive": {
      if (!message.policyUrl) return archiveTab(tabId, message.reportId);
      return withPolicyTab(tabId, message.policyUrl, (policyTabId) => archiveTab(policyTabId, message.reportId));
    }
    case "open-report": return openReport(String(message.reportId));
    case "get-guard": {
      const state = await getGuardState(site);
      return { ...state, agreement: state.isPaused ? null : await getTabNote("agreement", tabId) };
    }
    case "smartguard-enable": return enableSite(site);
    case "smartguard-disable": return disableSite(site);
    case "smartguard-pause": return changeGuardSettings((settings) => { settings.isPaused = message.isPaused === true; });
    case "agreement-detected": return rememberAgreement(tab, message.detection);
    case "analyze-agreement": return runJob(tabId, () => analyzeAgreement(tabId, message.policyUrl));
    case "dismiss-agreement": return forgetAgreement(tabId, true);
    default: throw new AnalyzerError("UNKNOWN", "Unknown message.");
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "library-request") return false;
  const isFromPage = Boolean(sender.tab) && !sender.url.startsWith(chrome.runtime.getURL(""));
  if (isFromPage && !PAGE_MESSAGES.includes(message.type)) return false;
  const tabId = isFromPage ? sender.tab.id : message.tabId;

  chrome.tabs.get(tabId)
    .then((tab) => handleMessage(message, tabId, tab))
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => {
      const isKnownError = error instanceof AnalyzerError;
      if (!isKnownError) console.error(error.name, error.message);
      sendResponse({
        ok: false,
        code: isKnownError ? error.code : "UNKNOWN",
        message: isKnownError ? error.message : "Something went wrong. Reload the page and try again."
      });
    });
  return true; // the answer comes later
});
