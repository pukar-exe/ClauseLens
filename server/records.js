// The private records of a logged-in user: reports, accounts, agreements and policies.
const db = require("./database.js");
const { getShared } = require("./loadShared.js");
const { sendError } = require("./analyze.js");

const AnalyzerError = getShared("AnalyzerError");
const cleanText = getShared("cleanText");
const cleanUrl = getShared("cleanUrl");
const createReport = getShared("createReport");
const cleanFootprint = getShared("cleanFootprint");
const cleanAgreement = getShared("cleanAgreement");
const cleanSnapshot = getShared("cleanSnapshot");
const maskEmail = getShared("maskEmail");
const maskPhone = getShared("maskPhone");
const comparePolicies = getShared("comparePolicies");
const isUsableReport = getShared("isUsableReport");
const upgradeReport = getShared("upgradeReport");

const MAX_RECORDS = 500; // of each kind, for each user

// Reports are rebuilt from their findings, so a changed score cannot be saved.
function cleanReport(raw) {
  if (!isUsableReport(raw)) throw new AnalyzerError("INVALID", "That is not a report we know.");
  const old = upgradeReport(raw);
  const textHash = cleanText(old.textHash, 40);
  const notes = Array.isArray(old.notes) ? old.notes.map((note) => cleanText(note, 300)).slice(0, 20) : [];
  const report = createReport({ title: old.title, url: old.sourceUrl, text: "" }, old.clauses, "backend", notes, {
    unsupportedLanguage: old.analysisStatus === "unsupported-language",
    notEnoughText: old.analysisStatus === "incomplete",
    limits: old.analysisStatus === "partial" ? ["This report is partial."] : []
  });
  report.provider = ["local", "byok", "backend"].includes(old.provider) ? old.provider : "backend";
  report.textHash = textHash;
  report.wordCount = Number.isInteger(old.wordCount) ? old.wordCount : 0;
  report.notes = notes;
  const analyzedAt = new Date(old.analyzedAt || old.createdAt);
  report.analyzedAt = Number.isNaN(analyzedAt.getTime()) ? "" : analyzedAt.toISOString();
  return report;
}

// What a list shows. Personal details are hidden, and long texts are left out.
function shortFootprint(record) {
  return { ...record, email: maskEmail(record.email), phone: maskPhone(record.phone) };
}

function shortSnapshot(record) {
  const { text, findings, ...rest } = record;
  return rest;
}

const same = (record) => record;

// path: address, table: where it is saved, clean: checks the data, short: shape in a list
const RECORD_KINDS = [
  { path: "/reports", table: "reports", clean: cleanReport, short: same, canEdit: false },
  { path: "/footprints", table: "footprints", clean: cleanFootprint, short: shortFootprint, canEdit: true },
  { path: "/agreements", table: "agreements", clean: cleanAgreement, short: same, canEdit: true },
  { path: "/policies", table: "policy_snapshots", clean: cleanSnapshot, short: shortSnapshot, canEdit: false }
];

function sendNotFound(response) {
  // The same answer for "does not exist" and "belongs to somebody else".
  sendError(response, 404, "NOT_FOUND", "This record was not found.");
}

// Adds GET, POST, PUT and DELETE for one kind of record.
function addRoutesForKind(app, database, requireLogin, kind) {
  app.get(kind.path, requireLogin, (request, response) => {
    const records = db.listRecords(database, kind.table, request.user.id);
    response.json({ items: records.map(kind.short) });
  });

  app.get(kind.path + "/:id", requireLogin, (request, response) => {
    const record = db.getRecord(database, kind.table, request.user.id, request.params.id);
    if (!record) return sendNotFound(response);
    response.json({ item: record });
  });

  app.post(kind.path, requireLogin, async (request, response) => {
    const data = await kind.clean(request.body || {});
    const localId = cleanText(request.body.localId, 60);
    const existing = db.findByLocalId(database, kind.table, request.user.id, localId);
    if (existing) {
      // Copied before. Editable records are refreshed, archives are never overwritten.
      const item = kind.canEdit ? db.updateRecord(database, kind.table, request.user.id, existing.id, data) : existing;
      return response.json({ item: item });
    }
    if (db.countRecords(database, kind.table, request.user.id) >= MAX_RECORDS) {
      return sendError(response, 400, "FULL", `You can save at most ${MAX_RECORDS} records of this kind.`);
    }
    response.status(201).json({ item: db.addRecord(database, kind.table, request.user.id, data, localId) });
  });

  if (kind.canEdit) {
    app.put(kind.path + "/:id", requireLogin, async (request, response) => {
      const existing = db.getRecord(database, kind.table, request.user.id, request.params.id);
      if (!existing) return sendNotFound(response);
      const data = await kind.clean({ ...existing, ...request.body }); // fields you leave out stay the same
      response.json({ item: db.updateRecord(database, kind.table, request.user.id, existing.id, data) });
    });
  }

  app.delete(kind.path + "/:id", requireLogin, (request, response) => {
    if (!db.deleteRecord(database, kind.table, request.user.id, request.params.id)) return sendNotFound(response);
    response.json({ ok: true });
  });
}

function addRecordRoutes(app, database, requireLogin) {
  // Compares a saved policy with another saved one (newId) or with a new text (newText).
  app.post("/policies/compare", requireLogin, (request, response) => {
    const { oldId, newId, newText } = request.body || {};
    const oldPolicy = db.getRecord(database, "policy_snapshots", request.user.id, String(oldId));
    if (!oldPolicy) return sendNotFound(response);
    let text = typeof newText === "string" ? newText : "";
    if (newId) {
      const newPolicy = db.getRecord(database, "policy_snapshots", request.user.id, String(newId));
      if (!newPolicy) return sendNotFound(response);
      text = newPolicy.text;
    }
    if (text.trim().length < 200 || text.length > 300000) {
      return sendError(response, 400, "INVALID", "Send newId, or newText with 200 to 300000 characters.");
    }
    response.json({ changes: comparePolicies(oldPolicy.text, text) });
  });

  app.delete("/reports", requireLogin, (request, response) => {
    db.deleteAllRecords(database, "reports", request.user.id);
    response.json({ ok: true });
  });

  for (const kind of RECORD_KINDS) addRoutesForKind(app, database, requireLogin, kind);

  // Everything we keep about this user, as one JSON file.
  app.get("/export", requireLogin, (request, response) => {
    const result = { exportedAt: new Date().toISOString(), email: request.user.email };
    for (const kind of RECORD_KINDS) {
      result[kind.path.slice(1)] = db.listRecords(database, kind.table, request.user.id);
    }
    response.setHeader("Content-Disposition", "attachment; filename=\"clauselens-export.json\"");
    response.json(result);
  });
}

module.exports = { addRecordRoutes };
