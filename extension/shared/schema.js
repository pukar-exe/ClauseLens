// The "schema" is the agreed shape of a report.
// Every provider returns this same shape, so the pages never care who made it.

const SEVERITIES = ["high", "medium", "low", "good"];

// How much we could find out. This is separate from the risk level.
const STATUS_TEXTS = {
  "complete": "Complete for submitted text",
  "partial": "Partial",
  "incomplete": "Incomplete",
  "unsupported-language": "Unsupported language",
  "no-known-risks": "No known risks detected"
};

// An error with a short code, so the page can choose a helpful message.
class AnalyzerError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ---------- Cleaning ----------

// Turns any value into a safe, short string.
function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

// Some sites put a private code inside the address path, for example
// /invite/8f3kq92mxz71pd0a. Long pieces with letters and numbers look like that.
function looksLikePrivateCode(pathPart) {
  if (pathPart.includes("@") || pathPart.includes("%40")) return true;
  for (const piece of pathPart.split(/[-_.]/)) {
    const hasLetterAndNumber = /[a-z]/i.test(piece) && /[0-9]/.test(piece);
    if (piece.length >= 12 && hasLetterAndNumber) return true;
  }
  return false;
}

// Keeps only the harmless part of a web address: no "?...", no "#...",
// no user name or password, and no private codes. Blocks "javascript:" links.
function cleanUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";

  const pathParts = url.pathname.split("/");
  const safeParts = pathParts.map((part) => (looksLikePrivateCode(part) ? "hidden" : part));
  return url.origin + safeParts.join("/");
}

// Only the site, for example "https://example.com". This is all a server needs.
function getSiteAddress(value) {
  const cleaned = cleanUrl(value);
  return cleaned ? new URL(cleaned).origin : "";
}

// Makes a short fingerprint of a text. Same text = same fingerprint.
// It is for finding saved reports, not for security.
function makeTextHash(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16) + "-" + text.length;
}

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}

// ---------- Findings ----------

// Returns a clean finding, or null when something important is missing or wrong.
function normalizeClause(rawClause) {
  const clause = rawClause || {};
  const quotes = Array.isArray(clause.quotes) ? clause.quotes : [];
  const title = cleanText(clause.title, 120);
  const plain = cleanText(clause.plain, 600);
  if (!SEVERITIES.includes(clause.severity) || !title || !plain) return null;

  return {
    severity: clause.severity,
    category: cleanText(clause.category, 40) || "Other",
    title: title,
    plain: plain,
    action: cleanText(clause.action, 400),
    quotes: quotes.map((quote) => cleanText(quote, 500)).filter(Boolean).slice(0, 3)
  };
}

function isSameFinding(first, second) {
  if (first.title.toLowerCase() === second.title.toLowerCase()) return true;
  // The AI sometimes gives one sentence two different titles.
  const sameKind = first.severity === second.severity && first.category === second.category;
  return sameKind && first.quotes.length > 0 && first.quotes[0] === second.quotes[0];
}

// The list must be sorted with the worst first, so the worst copy is the one we keep.
function removeDuplicates(clauses) {
  const unique = [];
  for (const clause of clauses) {
    const existing = unique.find((item) => isSameFinding(item, clause));
    if (!existing) {
      unique.push(clause);
      continue;
    }
    for (const quote of clause.quotes) {
      if (existing.quotes.length < 3 && !existing.quotes.includes(quote)) existing.quotes.push(quote);
    }
  }
  return unique;
}

function countBySeverity(clauses) {
  const counts = { high: 0, medium: 0, low: 0, good: 0 };
  for (const clause of clauses) counts[clause.severity]++;
  return counts;
}

// ---------- Score ----------

// Good points are not looked at here, so they can never hide a risk.
function getWorstSeverity(clauses) {
  for (const severity of ["high", "medium", "low"]) {
    if (clauses.some((clause) => clause.severity === severity)) return severity;
  }
  return "";
}

// The worst finding decides the row in CONFIG.scoreRows, and so the risk level.
// Other findings add a few points but can never leave that row.
// Returns null when we do not know enough to give a number.
function calculateScore(clauses, status) {
  const worst = getWorstSeverity(clauses);
  if (!worst) return null;
  if (worst === "low" && status !== "complete") return null; // never "low risk" after half a reading

  const counts = countBySeverity(clauses);
  counts[worst]--; // the worst finding itself is already in "start"
  const row = CONFIG.scoreRows[worst];
  const extra = CONFIG.extraPoints;
  const score = row.start + counts.high * extra.high + counts.medium * extra.medium + counts.low * extra.low;
  return Math.min(score, row.max);
}

function getLevel(score) {
  if (score === null) return "unknown";
  if (score >= 67) return "high";
  if (score >= 34) return "medium";
  return "low";
}

// details can say: { unsupportedLanguage, notEnoughText, limits }
function decideStatus(clauses, details) {
  if (details.unsupportedLanguage) return "unsupported-language";
  if (details.notEnoughText) return "incomplete";
  if (details.limits.length > 0) return "partial";
  if (!getWorstSeverity(clauses)) return "no-known-risks";
  return "complete";
}

function writeSummary(clauses, status) {
  const counts = countBySeverity(clauses);
  const worst = clauses.filter((clause) => clause.severity === "high").slice(0, 3);
  const riskCount = counts.high + counts.medium + counts.low;

  if (status === "unsupported-language") {
    return "This text does not seem to be in English, so our rules cannot judge it. That does not mean it is safe.";
  }
  if (riskCount === 0) {
    const goodText = counts.good > 0 ? ` ${counts.good} in your favour.` : "";
    return "No known risks were found in the text we read." + goodText + " That does not prove the text is safe, so skim it yourself.";
  }

  let summary = `Found ${riskCount} ${riskCount === 1 ? "point" : "points"} to check and ${counts.good} in your favour.`;
  if (worst.length > 0) {
    summary += " Read these first: " + worst.map((clause) => clause.title).join("; ") + ".";
  }
  if (status !== "complete") summary += " We could not read or judge everything, so there may be more.";
  return summary;
}

// ---------- The finished report ----------

// Builds a finished report. AI and server answers pass through here too,
// because we should never trust outside data to have the right shape.
//
// details is optional:
//   limits:              sentences that explain what we could not read or check
//   unsupportedLanguage: true when the rules cannot understand the text
//   notEnoughText:       true when this does not look like a policy
//   sections:            { total, read } when a long text was cut into pieces
function createReport(input, rawClauses, providerName, notes, details) {
  const info = { limits: [], ...details };
  info.limits = [...info.limits, ...(input.limits || [])];

  const list = Array.isArray(rawClauses) ? rawClauses : [];
  const cleaned = list.map(normalizeClause).filter(Boolean);
  if (cleaned.length < list.length) {
    info.limits.push("Some findings were left out because they were damaged or had an unknown severity.");
  }
  cleaned.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const clauses = removeDuplicates(cleaned).slice(0, 60);

  const status = decideStatus(clauses, info);
  const score = calculateScore(clauses, status);
  return {
    schemaVersion: 2,
    id: makeId(),
    title: cleanText(input.title, 140) || "Untitled policy",
    sourceUrl: cleanUrl(input.url),
    createdAt: new Date().toISOString(),
    provider: providerName,
    textHash: makeTextHash(input.text),
    wordCount: input.text.split(/\s+/).filter(Boolean).length,
    score: score,
    level: getLevel(score),
    analysisStatus: status,
    sections: info.sections || { total: 1, read: 1 },
    summary: writeSummary(clauses, status),
    clauses: clauses,
    notes: [...(input.notes || []), ...(notes || []), ...info.limits]
  };
}

// Reports saved before version 2 have a wrong score. This works it out again.
function upgradeReport(report) {
  if (report.schemaVersion !== 1) return report;
  const notes = Array.isArray(report.notes) ? report.notes : [];
  const wasCut = notes.some((note) => note.includes("only the first"));
  const status = decideStatus(report.clauses, { limits: wasCut ? ["cut"] : [] });
  const score = calculateScore(report.clauses, status);
  return {
    ...report,
    schemaVersion: 2,
    score: score,
    level: getLevel(score),
    analysisStatus: status,
    sections: { total: 1, read: 1 },
    summary: writeSummary(report.clauses, status),
    notes: notes
  };
}
