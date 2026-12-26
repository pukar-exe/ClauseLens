// Starts the ClauseLens server. Run it with:  npm start
const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { getShared } = require("./loadShared.js");
const { openDatabase, query } = require("./database.js");
const { makeAnalyzeRoute, sendError } = require("./analyze.js");
const { addAuthRoutes } = require("./auth.js");
const { addRecordRoutes } = require("./records.js");

const AnalyzerError = getShared("AnalyzerError");
const projectFolder = path.join(__dirname, "..");

function extensionOrigin() {
  const { key } = require("../extension/manifest.json");
  const hash = crypto.createHash("sha256").update(Buffer.from(key, "base64")).digest("hex");
  return "chrome-extension://" + hash.slice(0, 32).replace(/./g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
}

// Reads the settings from the .env file. Secrets are only ever read here.
function readSettings(env) {
  const isProduction = env.NODE_ENV === "production";
  if (env.VERCEL && !env.DATABASE_URL) throw new Error("Vercel needs DATABASE_URL; local SQLite storage is not permanent.");
  if (isProduction && (env.SESSION_SECRET || "").length < 32) {
    throw new Error("Set SESSION_SECRET to at least 32 random characters in .env before going online.");
  }
  // Match the bundled manifest key for local development. Explicit allowlists
  // and production deployments retain full control over extension access.
  const localOrigins = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5500,http://127.0.0.1:5500";
  const origins = env.ALLOWED_ORIGINS || (isProduction ? "http://localhost:3000,http://127.0.0.1:3000" : localOrigins + "," + extensionOrigin());
  const deploymentOrigins = [env.VERCEL_URL, env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean).map(host => "https://" + host);
  return {
    port: Number(env.PORT) || 3000,
    isProduction: isProduction,
    // Without a secret we make one up. Then everybody is logged out when the server restarts.
    sessionSecret: env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
    databaseUrl: env.DATABASE_URL || "",
    databaseCertificate: env.DATABASE_CA_CERT || "",
    databasePath: env.DATABASE_PATH || path.join(__dirname, "clauselens.db"),
    allowedOrigins: [...origins.split(",").map((origin) => origin.trim()).filter((origin) => origin && origin !== "null"), ...deploymentOrigins],
    geminiApiKey: env.GEMINI_API_KEY || "",
    geminiModel: env.GEMINI_MODEL || "",
    geminiAddress: "https://generativelanguage.googleapis.com",
    behindProxy: env.BEHIND_PROXY === "true" || Boolean(env.VERCEL),
    analyzeLimit: 20, // requests per minute from one address
    authLimit: 20     // sign-up and login tries per 15 minutes from one address
  };
}

function makeLimiter(minutes, limit, database, scope, secret) {
  // A serverless instance can disappear at any time. Share rate counters in
  // Postgres so restarting an instance cannot reset the limits.
  if (database?.pool) {
    const windowMs = minutes * 60 * 1000;
    return async (request, response, next) => {
      const now = Date.now();
      const expires = Math.floor(now / windowMs) * windowMs + windowMs;
      const key = scope + ":" + crypto.createHmac("sha256", secret).update(request.ip || "unknown").digest("hex");
      const result = await query(database, `INSERT INTO clauselens.rate_limits (key, hits, expires_at) VALUES (?, 1, ?)
        ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN rate_limits.expires_at <= ? THEN 1 ELSE rate_limits.hits + 1 END,
        expires_at = GREATEST(rate_limits.expires_at, excluded.expires_at)
        RETURNING hits`, [key, expires, now]);
      if (Math.random() < 0.01) await query(database, "DELETE FROM clauselens.rate_limits WHERE expires_at < ?", [now]);
      if (Number(result.rows[0].hits) > limit) {
        response.setHeader("Retry-After", String(Math.ceil((expires - now) / 1000)));
        return sendError(response, 429, "TOO_MANY", "Too many requests. Please wait a little.");
      }
      next();
    };
  }
  return rateLimit({
    windowMs: minutes * 60 * 1000,
    limit: limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (request, response) => sendError(response, 429, "TOO_MANY", "Too many requests. Please wait a little.")
  });
}

// CORS: a browser only lets another website use our answers if we name that website.
// CSRF: another website must not be able to change data with the user's login cookie.
// Browsers always say which site a request comes from ("Origin"), so we check that.
function makeOriginCheck(settings) {
  return (request, response, next) => {
    const origin = request.headers.origin;
    const isAllowed = settings.allowedOrigins.includes(origin);
    response.setHeader("Vary", "Origin");
    if (isAllowed) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Credentials", "true");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
    }
    if (request.method === "OPTIONS") return response.sendStatus(isAllowed ? 204 : 403);

    const changesSomething = request.method !== "GET" && request.method !== "HEAD";
    if (changesSomething && origin && !isAllowed) {
      return sendError(response, 403, "ORIGIN", "This website may not use the server.");
    }
    next();
  };
}

function addSafetyHeaders(request, response, next) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  next();
}

// Private answers must not stay in the browser's cache.
function stopCaching(request, response, next) {
  response.setHeader("Cache-Control", "no-store");
  next();
}

// The last stop for every error. The user gets a short message without inside details.
function handleError(error, request, response, next) {
  if (response.headersSent) return next(error);
  if (error instanceof AnalyzerError) return sendError(response, 400, error.code, error.message);
  if (error.type === "entity.too.large") return sendError(response, 413, "TOO_LONG", "The request is too large.");
  if (error.type === "entity.parse.failed") return sendError(response, 400, "INVALID", "The request is not correct JSON.");
  // No request body, no address and no cookies in the log.
  console.error("Unexpected error:", error.name, error.code || "", error.stack ? error.stack.split("\n")[1] : "");
  sendError(response, 500, "SERVER", "Something went wrong on the server.");
}

// Builds the app without starting it, so the tests can use it too.
function createApp(settings, testDatabase, app = express()) {
  const database = testDatabase || openDatabase(settings.databasePath, settings.databaseUrl, settings.databaseCertificate);
  app.disable("x-powered-by");
  if (settings.behindProxy) app.set("trust proxy", 1);

  app.use(addSafetyHeaders);

  // Only these two folders are public. The rest of the project is never sent.
  // They come before the origin check, because they are the same for everybody.
  app.use("/shared", express.static(path.join(projectFolder, "shared")));
  const extensionZip = path.join(projectFolder, "clauselens-extension.zip");
  app.get("/clauselens-extension.zip", (request, response) => {
    response.download(extensionZip, "clauselens-extension.zip", (error) => {
      if (error && !response.headersSent) sendError(response, 404, "NOT_FOUND", "The extension ZIP is not available.");
    });
  });
  app.use("/", express.static(path.join(projectFolder, "web")));

  app.use(makeOriginCheck(settings));
  app.use(stopCaching);
  app.use(makeLimiter(1, 300, database, "general", settings.sessionSecret));
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", async (request, response) => {
    if (database.pool) await database.pool.query("SELECT 1 FROM clauselens.users LIMIT 1");
    response.json({ ok: true });
  });
  app.post("/analyze", makeLimiter(1, settings.analyzeLimit, database, "analyze", settings.sessionSecret), makeAnalyzeRoute(settings));
  const requireLogin = addAuthRoutes(app, database, settings, makeLimiter(15, settings.authLimit, database, "auth", settings.sessionSecret));
  addRecordRoutes(app, database, requireLogin);

  app.use((request, response) => sendError(response, 404, "NOT_FOUND", "There is nothing at this address."));
  app.use(handleError);
  return { app: app, database: database };
}

// This part runs for "node server.js", but not when a test loads the file.
if (require.main === module) {
  const settings = readSettings(process.env);
  const { app } = createApp(settings);
  app.listen(settings.port, () => {
    console.log("ClauseLens is running: http://localhost:" + settings.port);
    console.log(settings.geminiApiKey && settings.geminiModel ? "AI: Gemini, " + settings.geminiModel : "AI: off (the rules are used)");
  });
}

module.exports = { extensionOrigin, createApp, readSettings };
