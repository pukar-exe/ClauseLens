// The "schema" is the agreed shape of a report.
// Every provider returns this same shape, so the pages never care who made it.

const SEVERITIES = ["high", "medium", "low", "good"];
const SEVERITY_POINTS = { high: 18, medium: 8, low: 3, good: -4 };

// An error with a short code, so the page can choose a helpful message.
class AnalyzerError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Turns any value into a safe, short string.
function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

// Only normal web links are allowed (this blocks "javascript:" links).
function cleanUrl(value) {
  try {
    const url = new URL(value);
    const isWebLink = url.protocol === "https:" || url.protocol === "http:";
    url.hash = "";
    return isWebLink ? url.href : "";
  } catch {
    return "";
  }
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

// Adds up the points, then squeezes the total into 0-100.
// The curve means the first serious problems matter most.
function calculateScore(clauses) {
  let points = 0;
  for (const clause of clauses) {
    points += SEVERITY_POINTS[clause.severity];
  }
  points = Math.max(0, points);
  return Math.round(100 * (1 - Math.exp(-points / 60)));
}

function getLevel(score) {
  if (score >= 67) return "high";
  if (score >= 34) return "medium";
  return "low";
}

function countBySeverity(clauses) {
  const counts = { high: 0, medium: 0, low: 0, good: 0 };
  for (const clause of clauses) counts[clause.severity]++;
  return counts;
}

function writeSummary(clauses) {
  if (clauses.length === 0) {
    return "No known patterns were found. That does not prove the text is safe, so skim it yourself.";
  }
  const counts = countBySeverity(clauses);
  const worst = clauses.filter((clause) => clause.severity === "high").slice(0, 3);
  const riskCount = counts.high + counts.medium + counts.low;
  let summary = `Found ${riskCount} ${riskCount === 1 ? "point" : "points"} to check and ${counts.good} in your favour.`;
  if (worst.length > 0) {
    summary += " Read these first: " + worst.map((clause) => clause.title).join("; ") + ".";
  }
  return summary;
}

function normalizeClause(rawClause) {
  const clause = rawClause || {};
  const quotes = Array.isArray(clause.quotes) ? clause.quotes : [];
  return {
    severity: SEVERITIES.includes(clause.severity) ? clause.severity : "low",
    category: cleanText(clause.category, 40) || "Other",
    title: cleanText(clause.title, 120),
    plain: cleanText(clause.plain, 600),
    action: cleanText(clause.action, 400),
    quotes: quotes.map((quote) => cleanText(quote, 500)).filter(Boolean).slice(0, 3)
  };
}

// Builds a finished AnalysisReport. AI and server answers pass through here too,
// because we should never trust outside data to have the right shape.
function createReport(input, rawClauses, providerName, notes) {
  const list = Array.isArray(rawClauses) ? rawClauses.slice(0, 60) : [];
  const clauses = list
    .map(normalizeClause)
    .filter((clause) => clause.title && clause.plain)
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const score = calculateScore(clauses);

  return {
    schemaVersion: 1,
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    title: cleanText(input.title, 140) || "Untitled policy",
    sourceUrl: cleanUrl(input.url),
    createdAt: new Date().toISOString(),
    provider: providerName,
    textHash: makeTextHash(input.text),
    wordCount: input.text.split(/\s+/).filter(Boolean).length,
    score: score,
    level: getLevel(score),
    summary: writeSummary(clauses),
    clauses: clauses,
    notes: notes || []
  };
}
