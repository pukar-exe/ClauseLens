// Saves the user's private records on this computer:
//   accounts ("footprints"), agreements, and archived policies.
// Only the extension's own pages use this file. Websites cannot reach these records.
//
// Small records are in chrome.storage.local. Policy texts are big, so they are
// in IndexedDB, a small database that every browser has.
// Neither is encrypted: someone who can use this computer account can read them.

const FOOTPRINTS_KEY = "clauselens-footprints";
const AGREEMENTS_KEY = "clauselens-agreements";
const MAX_LOCAL_RECORDS = 1000;

// Two windows could save at the same moment and lose one record.
// With a lock, the second one waits until the first is finished.
function withLock(work) {
  return navigator.locks.request("clauselens-records", work);
}

async function readList(key) {
  const list = await extensionStorage.get(key);
  return Array.isArray(list) ? list : [];
}

// Adds a record, or replaces the one with the same id.
function putRecord(key, data, id, findDouble) {
  return withLock(async () => {
    const list = await readList(key);
    const now = new Date().toISOString();
    const position = list.findIndex((item) => item.id === id);
    if (id && position === -1) throw new AnalyzerError("NOT_FOUND", "This record does not exist any more.");

    const double = list.find((item) => item.id !== id && findDouble(item, data));
    if (double) throw new AnalyzerError("DOUBLE", "You already saved this one.");

    const old = list[position];
    const record = { ...data, id: id || makeId(), createdAt: old ? old.createdAt : now, updatedAt: now };
    if (old) list[position] = record;
    else list.unshift(record);
    if (list.length > MAX_LOCAL_RECORDS) throw new AnalyzerError("FULL", "The list is full. Delete records you do not need.");
    await extensionStorage.set(key, list);
    return record;
  });
}

function removeRecord(key, id) {
  return withLock(async () => {
    const list = await readList(key);
    await extensionStorage.set(key, list.filter((item) => item.id !== id));
  });
}

// ---------- Accounts ----------

const listFootprints = () => readList(FOOTPRINTS_KEY);
const deleteFootprint = (id) => removeRecord(FOOTPRINTS_KEY, id);

// raw.userConfirmed must be true: personal details are only saved after a clear "yes".
async function saveFootprint(raw, id) {
  if (raw.userConfirmed !== true) {
    throw new AnalyzerError("CONSENT", "Tick the box to allow saving these details on this computer.");
  }
  const isDouble = (a, b) => a.domain === b.domain && a.email === b.email && a.username === b.username;
  return putRecord(FOOTPRINTS_KEY, cleanFootprint(raw), id, isDouble);
}

// ---------- Agreements ----------

const listAgreements = () => readList(AGREEMENTS_KEY);
const deleteAgreement = (id) => removeRecord(AGREEMENTS_KEY, id);

async function saveAgreement(raw, id) {
  const isDouble = (a, b) => a.domain === b.domain && a.policyUrl === b.policyUrl && a.decision === b.decision &&
    a.agreementType === b.agreementType && a.decidedAt.slice(0, 10) === b.decidedAt.slice(0, 10);
  return putRecord(AGREEMENTS_KEY, cleanAgreement(raw), id, isDouble);
}

// ---------- Archived policies (IndexedDB) ----------

// IndexedDB answers with events. This turns one request into a promise for "await".
function waitForRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openArchive(mode) {
  const request = indexedDB.open("clauselens-archive", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("snapshots", { keyPath: "id" });
  const database = await waitForRequest(request);
  return database.transaction("snapshots", mode).objectStore("snapshots");
}

async function listSnapshots() {
  const store = await openArchive("readonly");
  const snapshots = await waitForRequest(store.getAll());
  return snapshots.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)); // newest first
}

async function getSnapshot(id) {
  const store = await openArchive("readonly");
  return (await waitForRequest(store.get(id))) || null;
}

async function deleteSnapshot(id) {
  const store = await openArchive("readwrite");
  await waitForRequest(store.delete(id));
}

// Saves a policy only because the user asked for it.
// add() fails when an id exists, so an old version can never be overwritten.
function saveSnapshot(raw) {
  return withLock(async () => {
    const snapshot = await cleanSnapshot(raw);
    const existing = (await listSnapshots()).find((item) => item.hash === snapshot.hash && item.domain === snapshot.domain);
    if (existing) return { snapshot: existing, isNew: false };
    snapshot.id = makeId();
    const store = await openArchive("readwrite");
    await waitForRequest(store.add(snapshot));
    return { snapshot: snapshot, isNew: true };
  });
}

// The newest archived version of the same policy page, or null.
async function findLatestSnapshot(policyUrl) {
  const address = cleanUrl(policyUrl);
  const snapshots = await listSnapshots();
  return snapshots.find((item) => address && item.policyUrl === address) || null;
}

// ---------- All data ----------

async function exportEverything() {
  return {
    exportedAt: new Date().toISOString(),
    footprints: await listFootprints(),
    agreements: await listAgreements(),
    policies: await listSnapshots(),
    reports: (await extensionStorage.get(HISTORY_KEY)) || []
  };
}

async function deleteEverything() {
  await withLock(async () => {
    await chrome.storage.local.remove([FOOTPRINTS_KEY, AGREEMENTS_KEY, HISTORY_KEY]);
    const store = await openArchive("readwrite");
    await waitForRequest(store.clear());
  });
}

// ---------- Copying to a ClauseLens account (only when the user asks) ----------

// Returns how many records were sent. Copying twice does not make doubles.
async function copyToAccount(authorize) {
  const account = new OnlineAccount();
  const user = await account.getCurrentUser();
  if (!user) {
    throw new AnalyzerError("LOGIN", "Log in on the ClauseLens website first, then try again.");
  }
  if (authorize && !authorize(user)) return null;
  const data = await exportEverything();
  let count = 0;
  const onlinePolicyIds = new Map();
  // A rejected archive or account must not prevent saving independent reports.
  // Keep policies before agreements so their snapshot references can be mapped.
  for (const kind of ["reports", "footprints", "policies", "agreements"]) {
    for (const record of data[kind]) {
      const body = { ...record, localId: record.id, expectedUserId: user.id };
      if (kind === "policies") {
        body.report = { clauses: record.findings, score: record.score, analysisStatus: record.analysisStatus };
      }
      if (kind === "agreements" && record.snapshotId) body.snapshotId = onlinePolicyIds.get(record.snapshotId) || "";
      const answer = await account.send("POST", "/" + kind, body);
      if (kind === "policies") onlinePolicyIds.set(record.id, answer.item.id);
      count++;
    }
  }
  return count;
}

function accountPermission() {
  const api = new URL(CONFIG.apiBaseUrl);
  return { origins: [api.protocol + "//" + api.hostname + "/*"] };
}

async function openLibrary(section = "reports") {
  try {
    const response = await fetch(CONFIG.apiBaseUrl + "/health", { signal: AbortSignal.timeout(5000) });
    if (!response.ok || !(await response.json()).ok) throw new Error("Offline");
  } catch {
    if (location.pathname.endsWith("/records.html")) {
      throw new AnalyzerError("OFFLINE", "Website unavailable. Your local library is still available.");
    }
    return chrome.tabs.create({ url: chrome.runtime.getURL("records.html#offline") });
  }
  const url = CONFIG.dashboardUrl + "#" + section;
  const [tab] = await chrome.tabs.query({ url: CONFIG.dashboardUrl + "*" });
  if (!tab) return chrome.tabs.create({ url });
  await chrome.tabs.update(tab.id, { active: true, url });
  await chrome.windows.update(tab.windowId, { focused: true });
}
