// The rules for saved records: accounts, agreements and archived policies.
// The extension and the server both use this file, so a record always looks the same.
// The website does not load it today.

const ACCOUNT_STATUSES = ["active", "inactive", "closed", "unknown"];
const DELETION_STATUSES = ["not-requested", "requested", "deleted", "refused"];
const CONFIRMATION_STATUSES = ["confirmed", "unconfirmed"];
const DECISIONS = ["accepted", "declined", "unconfirmed"];
const RECORD_SOURCES = ["manual", "observed", "user-confirmed"];
const POLICY_TYPES = ["terms", "privacy", "cookies", "subscription", "free-trial", "checkout", "other"];

// ---------- Checking single values ----------

// Returns the value when it is in the list, otherwise the fallback.
function chooseFrom(list, value, fallback) {
  return list.includes(value) ? value : fallback;
}

// Accepts "example.com" or a full address, and returns only "example.com".
function cleanDomain(value) {
  const text = cleanText(value, 300).toLowerCase();
  const address = text.includes("://") ? text : "https://" + text;
  try {
    const hostname = new URL(address).hostname;
    return hostname.includes(".") || hostname === "localhost" ? hostname : "";
  } catch {
    return "";
  }
}

// Returns a date in one fixed form, or "" when it is missing or wrong.
// We never fill in today's date, because that would be made-up history.
function cleanDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function requireDomain(raw) {
  const domain = cleanDomain(raw.domain);
  if (!domain) throw new AnalyzerError("INVALID", "Add the website's address, for example example.com.");
  return domain;
}

// ---------- Hiding personal details in lists ----------

// "sita.rai@gmail.com" becomes "s•••@gmail.com"
function maskEmail(email) {
  const at = email.indexOf("@");
  return at < 1 ? "" : email[0] + "•••" + email.slice(at);
}

// "+977 9812345678" becomes "•••78"
function maskPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  return digits.length < 4 ? "" : "•••" + digits.slice(-2);
}

// ---------- The three kinds of records ----------
// Each function copies only the fields we know. Anything else, such as a
// "password" field, is dropped and can never be saved.

function cleanFootprint(raw) {
  const domain = requireDomain(raw);
  const email = cleanText(raw.email, 200);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) {
    throw new AnalyzerError("INVALID", "That email address does not look right.");
  }
  // Lists show hidden values such as "s•••@gmail.com". Saving one would destroy the real value.
  if (email.includes("•") || cleanText(raw.phone, 30).includes("•")) {
    throw new AnalyzerError("INVALID", "Open the record first. A hidden email or phone number cannot be saved.");
  }
  return {
    websiteName: cleanText(raw.websiteName, 100) || domain,
    domain: domain,
    registeredAt: cleanDate(raw.registeredAt),
    email: email,
    phone: cleanText(raw.phone, 30),
    username: cleanText(raw.username, 100),
    accountStatus: chooseFrom(ACCOUNT_STATUSES, raw.accountStatus, "unknown"),
    deletionStatus: chooseFrom(DELETION_STATUSES, raw.deletionStatus, "not-requested"),
    confirmationStatus: chooseFrom(CONFIRMATION_STATUSES, raw.confirmationStatus, "unconfirmed"),
    isOlderAccount: raw.isOlderAccount === true, // made before ClauseLens was installed
    recordSource: "manual", // accounts are always typed in by the user
    notes: cleanText(raw.notes, 1000)
  };
}

function cleanAgreement(raw) {
  const domain = requireDomain(raw);
  const recordSource = chooseFrom(RECORD_SOURCES, raw.recordSource, "manual");
  let decision = chooseFrom(DECISIONS, raw.decision, "unconfirmed");
  // Seeing a ticked box or a closed tab is not proof. Only the user can confirm.
  if (recordSource === "observed") decision = "unconfirmed";

  const findings = Array.isArray(raw.findings) ? raw.findings : [];
  const hasScore = Number.isInteger(raw.score) && raw.score >= 0 && raw.score <= 100;
  return {
    websiteName: cleanText(raw.websiteName, 100) || domain,
    domain: domain,
    agreementType: chooseFrom(POLICY_TYPES, raw.agreementType, "other"),
    policyUrl: cleanUrl(raw.policyUrl),
    snapshotId: cleanText(raw.snapshotId, 60),
    decision: decision,
    decidedAt: decision === "unconfirmed" ? "" : cleanDate(raw.decidedAt),
    score: hasScore ? raw.score : null,
    analysisStatus: STATUS_TEXTS[raw.analysisStatus] ? raw.analysisStatus : "incomplete",
    findings: findings.map(normalizeClause).filter(Boolean).slice(0, 10),
    recordSource: recordSource
  };
}

// SHA-256 is a strong fingerprint: two different texts never share one in practice.
async function makeSha256(text) {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  let result = "";
  for (const byte of new Uint8Array(hash)) result += byte.toString(16).padStart(2, "0");
  return result;
}

async function cleanSnapshot(raw) {
  const domain = requireDomain(raw);
  const text = typeof raw.text === "string" ? raw.text.trim() : "";
  if (text.length < CONFIG.minCharacters) throw new AnalyzerError("INVALID", "The policy text is missing or too short.");
  if (text.length > CONFIG.maxCharacters) throw new AnalyzerError("INVALID", "The policy text is too long to archive.");

  const report = raw.report && Array.isArray(raw.report.clauses) ? raw.report : { clauses: [] };
  const hasScore = Number.isInteger(report.score) && report.score >= 0 && report.score <= 100;
  return {
    title: cleanText(raw.title, 140) || domain,
    domain: domain,
    policyUrl: cleanUrl(raw.policyUrl),
    policyType: chooseFrom(POLICY_TYPES, raw.policyType, "other"),
    capturedAt: cleanDate(raw.capturedAt) || new Date().toISOString(),
    version: cleanText(raw.version, 60),
    text: text,
    hash: await makeSha256(text), // always worked out here, never taken from outside
    score: hasScore ? report.score : null,
    analysisStatus: STATUS_TEXTS[report.analysisStatus] ? report.analysisStatus : "incomplete",
    findings: report.clauses.map(normalizeClause).filter(Boolean).slice(0, 60)
  };
}

// ---------- Comparing two versions of a policy ----------

// Small differences such as capital letters or commas are not a real change.
function simplifySentence(sentence) {
  return simplifyForMatching(sentence).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function isDateLine(sentence) {
  return sentence.length < 120 && /\b(last (updated|modified|revised)|effective (date|as of|from)|version)\b/i.test(sentence);
}

// Gives the sentences of the first list that are not in the second list.
function findMissingSentences(firstList, secondList) {
  const known = new Set(secondList.map(simplifySentence));
  return firstList.filter((sentence) => !known.has(simplifySentence(sentence)) && !isDateLine(sentence));
}

// 1 means the same words, 0 means no word in common.
function getSimilarity(first, second) {
  const firstWords = new Set(simplifySentence(first).split(" "));
  const secondWords = new Set(simplifySentence(second).split(" "));
  let shared = 0;
  for (const word of firstWords) {
    if (secondWords.has(word)) shared++;
  }
  return shared / Math.max(firstWords.size, secondWords.size);
}

// A removed sentence and an added one that share most words are one changed sentence.
function pairChangedSentences(removed, added) {
  const modified = [];
  const onlyRemoved = [];
  const stillAdded = [...added];
  const canCompare = removed.length * added.length <= 250000; // keeps huge texts fast

  for (const oldSentence of removed) {
    let bestIndex = -1;
    let bestSimilarity = 0.5;
    for (let i = 0; canCompare && i < stillAdded.length; i++) {
      const similarity = getSimilarity(oldSentence, stillAdded[i]);
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestIndex = i;
      }
    }
    if (bestIndex === -1) {
      onlyRemoved.push(oldSentence);
    } else {
      modified.push({ before: oldSentence, after: stillAdded[bestIndex] });
      stillAdded.splice(bestIndex, 1);
    }
  }
  return { modified: modified, removed: onlyRemoved, added: stillAdded };
}

// Findings that are in the first list but have no finding with the same title in the second.
function findNewTitles(firstList, secondList) {
  const known = secondList.map((clause) => clause.title);
  return firstList.filter((clause) => !known.includes(clause.title));
}

function writeChangeSummary(changes) {
  if (!changes.hasMeaningfulChange) return "Nothing important changed between these two versions.";
  let summary = `Sentences added: ${changes.added.length}, removed: ${changes.removed.length}, changed: ${changes.modified.length}.`;
  if (changes.newRisks.length > 0) {
    summary += " New points to check: " + changes.newRisks.map((clause) => clause.title).join("; ") + ".";
  } else {
    summary += " Our rules found no new risk, but read the changed sentences yourself.";
  }
  if (changes.lostProtections.length > 0) {
    summary += " No longer promised: " + changes.lostProtections.map((clause) => clause.title).join("; ") + ".";
  }
  return summary;
}

function comparePolicies(oldText, newText) {
  const oldSentences = splitIntoSentences(oldText);
  const newSentences = splitIntoSentences(newText);
  const changes = pairChangedSentences(
    findMissingSentences(oldSentences, newSentences),
    findMissingSentences(newSentences, oldSentences)
  );
  const oldFindings = findClauses(oldText);
  const newFindings = findClauses(newText);

  changes.isSameText = oldText.trim() === newText.trim();
  changes.hasMeaningfulChange = changes.added.length + changes.removed.length + changes.modified.length > 0;
  changes.newRisks = findNewTitles(newFindings, oldFindings).filter((clause) => clause.severity !== "good");
  changes.lostProtections = findNewTitles(oldFindings, newFindings).filter((clause) => clause.severity === "good");
  changes.summary = writeChangeSummary(changes);
  return changes;
}

// ---------- Guessing what kind of policy a page is ----------

function guessPolicyType(title, url) {
  const words = (title + " " + url).toLowerCase();
  if (words.includes("privacy")) return "privacy";
  if (words.includes("cookie")) return "cookies";
  if (/\b(terms|conditions|tos|agreement)\b/.test(words)) return "terms";
  return "other";
}
