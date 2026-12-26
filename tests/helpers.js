// Small tools that several test files use.
const { getShared } = require("../server/loadShared.js");

// A storage that only lives in memory, so tests never touch real data.
function makeMemoryStorage() {
  const saved = {};
  return {
    async get(key) { return saved[key]; },
    async set(key, value) { saved[key] = JSON.parse(JSON.stringify(value)); }
  };
}

// Neutral English legal text, so that short examples pass the 200 character minimum.
const FILLER = "These terms and this privacy policy are an agreement between you and Example. " +
  "Please read the agreement and the policy with care. This page was written in English for the people who use our service. ";

// Runs the local rules on a text, the same way the website does.
async function analyzeLocally(text, extraInput) {
  const LocalHeuristicProvider = getShared("LocalHeuristicProvider");
  const runAnalysis = getShared("runAnalysis");
  const provider = new LocalHeuristicProvider(makeMemoryStorage());
  return runAnalysis(provider, { title: "Test", url: "", text: text, ...extraInput });
}

function makeClause(severity, title, quote) {
  return {
    severity: severity, category: "Your data", title: title || "Title " + severity,
    plain: "An explanation.", action: "", quotes: [quote || "A quote for " + (title || severity)]
  };
}

module.exports = { getShared, makeMemoryStorage, FILLER, analyzeLocally, makeClause };
