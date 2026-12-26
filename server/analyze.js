// POST /analyze: checks the request, asks Gemini (if there is a key), and checks the answer.
const { getShared } = require("./loadShared.js");

const CONFIG = getShared("CONFIG");
const AnalyzerError = getShared("AnalyzerError");
const cleanText = getShared("cleanText");
const findClauses = getShared("findClauses");
const looksEnglish = getShared("looksEnglish");
const looksLegal = getShared("looksLegal");
const analyzeInSections = getShared("analyzeInSections");
const readAiClauses = getShared("readAiClauses");
const wrapPolicy = getShared("wrapPolicy");
const AI_INSTRUCTIONS = getShared("AI_INSTRUCTIONS");

// The browser stops waiting after 30 seconds, so we must be a little faster.
const AI_TIMEOUT_MS = 25000;

// Tells Gemini exactly which JSON we want back.
const ANSWER_SHAPE = {
  type: "object",
  properties: {
    clauses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          severity: { type: "string", enum: ["high", "medium", "low", "good"] },
          category: { type: "string", enum: ["Your data", "Your rights", "Your content", "Your account", "Money", "Changes"] },
          title: { type: "string" },
          plain: { type: "string" },
          action: { type: "string" },
          quotes: { type: "array", items: { type: "string" } }
        },
        required: ["severity", "category", "title", "plain", "action", "quotes"]
      }
    }
  },
  required: ["clauses"]
};

// Returns { status, code, message } when the request is wrong, or null when it is fine.
function findRequestProblem(body) {
  if (!body || typeof body !== "object" || typeof body.text !== "string") {
    return { status: 400, code: "INVALID", message: "Send JSON with the policy in \"text\"." };
  }
  for (const field of ["title", "url"]) {
    if (body[field] !== undefined && typeof body[field] !== "string") {
      return { status: 400, code: "INVALID", message: `"${field}" must be text.` };
    }
  }
  const length = body.text.trim().length;
  if (length < CONFIG.minCharacters) {
    return { status: 400, code: "TOO_SHORT", message: `The text needs at least ${CONFIG.minCharacters} characters.` };
  }
  if (length > CONFIG.maxCharacters) {
    return { status: 413, code: "TOO_LONG", message: `The text can have at most ${CONFIG.maxCharacters} characters.` };
  }
  return null;
}

// Sends one section to Gemini and returns the list of findings.
async function askGemini(section, settings) {
  const address = `${settings.geminiAddress}/v1beta/models/${encodeURIComponent(settings.geminiModel)}:generateContent`;
  let response;
  try {
    response = await fetch(address, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": settings.geminiApiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_INSTRUCTIONS }] },
        contents: [{ role: "user", parts: [{ text: wrapPolicy(section) }] }],
        generationConfig: { responseFormat: { text: { mimeType: "application/json", schema: ANSWER_SHAPE } } }
      }),
      signal: AbortSignal.timeout(settings.aiTimeoutMs || AI_TIMEOUT_MS)
    });
  } catch {
    throw new AnalyzerError("AI_UNREACHABLE", "The AI service did not answer.");
  }
  if (!response.ok) {
    // Only the number goes to the log, never the key or the policy.
    console.error("Gemini answered with status", response.status);
    throw new AnalyzerError("AI_ERROR", "The AI service had a problem.");
  }
  const answer = await response.json().catch(() => null);
  const parts = answer?.candidates?.[0]?.content?.parts || [];
  const answerText = parts.filter((part) => !part.thought).map((part) => part.text || "").join("");
  return readAiClauses(answerText);
}

// The rules also read the text. If the AI missed a clear risk, we add it.
// This also protects us when a policy tricks the AI into saying "all is safe".
function addMissedRisks(aiClauses, ruleClauses) {
  const result = [...aiClauses];
  for (const ruleClause of ruleClauses) {
    const isRisk = ruleClause.severity === "high" || ruleClause.severity === "medium";
    const isCovered = aiClauses.some((clause) => {
      const sameQuote = clause.quotes.some((quote) => ruleClause.quotes.includes(quote));
      return sameQuote || (clause.severity === ruleClause.severity && clause.category === ruleClause.category);
    });
    if (isRisk && !isCovered) result.push(ruleClause);
  }
  return result;
}

function analyzeWithRules(text) {
  const isEnglish = looksEnglish(text);
  return {
    clauses: findClauses(text),
    analysis: {
      engine: "rules",
      notes: ["The server has no AI connected, so it used the same rules as this device."],
      limits: [],
      sections: { total: 1, read: 1 },
      unsupportedLanguage: !isEnglish,
      notEnoughText: !looksLegal(text)
    }
  };
}

async function analyzeWithAi(text, settings) {
  const result = await analyzeInSections(text, (section) => askGemini(section, settings));
  const ruleClauses = looksEnglish(text) ? findClauses(text) : [];
  return {
    clauses: addMissedRisks(result.clauses, ruleClauses).slice(0, 60),
    analysis: {
      engine: "gemini",
      notes: [],
      limits: result.limits,
      sections: result.sections,
      unsupportedLanguage: false,
      notEnoughText: false
    }
  };
}

function hasAi(settings) {
  return Boolean(settings.geminiApiKey && settings.geminiModel);
}

// Makes the function that Express runs for POST /analyze.
function makeAnalyzeRoute(settings) {
  return async (request, response) => {
    const problem = findRequestProblem(request.body);
    if (problem) return sendError(response, problem.status, problem.code, problem.message);

    const text = request.body.text.trim();
    try {
      const result = hasAi(settings) ? await analyzeWithAi(text, settings) : analyzeWithRules(text);
      response.json(result);
    } catch (error) {
      if (!(error instanceof AnalyzerError)) throw error;
      // 503 makes the website and extension switch to the rules on the device.
      sendError(response, 503, error.code, "The analysis service is not available right now.");
    }
  };
}

// Every error of this server has the same shape.
function sendError(response, status, code, message) {
  response.status(status).json({ error: { code: code, message: cleanText(message, 300) } });
}

module.exports = { makeAnalyzeRoute, sendError };
