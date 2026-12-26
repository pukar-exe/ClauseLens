// ClauseLens accounts: sign up, log in, log out, delete.
//
// How a login works:
// 1. We check the password against its saved hash. The real password is never saved.
// 2. We make a long random token and put it in an HttpOnly cookie.
//    JavaScript on the page cannot read such a cookie, so it is hard to steal.
// 3. The database only keeps a hash of the token, so a stolen database has no usable logins.
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const { sendError } = require("./analyze.js");

const COOKIE_NAME = "clauselens_session";
const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const HASH_ROUNDS = 12; // higher is slower to guess, but also slower to log in

// Used when an email is unknown, so that both cases take the same time.
// Otherwise a stranger could find out who has an account.
const FAKE_HASH = bcrypt.hashSync("no account has this password", HASH_ROUNDS);

function hashToken(token, secret) {
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

function readCookie(request, name) {
  const cookies = (request.headers.cookie || "").split(";");
  for (const cookie of cookies) {
    const [key, value] = cookie.trim().split("=");
    if (key === name) return value || "";
  }
  return "";
}

function cookieOptions(settings) {
  return { httpOnly: true, sameSite: "lax", secure: settings.isProduction, path: "/", maxAge: SESSION_MS };
}

function startSession(database, settings, response, userId) {
  database.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now()); // tidy up old ones
  const token = crypto.randomBytes(32).toString("hex");
  database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(hashToken(token, settings.sessionSecret), userId, Date.now() + SESSION_MS);
  response.cookie(COOKIE_NAME, token, cookieOptions(settings));
}

// Runs before the private routes. It puts the logged-in user in request.user.
function makeRequireLogin(database, settings) {
  return (request, response, next) => {
    const token = readCookie(request, COOKIE_NAME);
    const user = token && database.prepare(`
      SELECT users.id, users.email, users.created_at FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(hashToken(token, settings.sessionSecret), Date.now());
    if (!user) return sendError(response, 401, "LOGIN_NEEDED", "Please log in first.");
    request.user = user;
    next();
  };
}

function cleanEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 200 && /^\S+@\S+\.\S+$/.test(email) ? email : "";
}

// bcrypt only looks at the first 72 bytes, so longer passwords are refused.
function findPasswordProblem(password) {
  if (typeof password !== "string" || password.length < 10) return "Use a password with at least 10 characters.";
  if (Buffer.byteLength(password) > 72) return "That password is too long. Use at most 72 characters.";
  return "";
}

function addAuthRoutes(app, database, settings, authLimiter) {
  const requireLogin = makeRequireLogin(database, settings);
  const showUser = (user) => ({ user: { id: user.id, email: user.email, createdAt: user.created_at } });
  const findUser = (email) => database.prepare("SELECT * FROM users WHERE email = ?").get(email);

  app.post("/auth/signup", authLimiter, async (request, response) => {
    const email = cleanEmail(request.body?.email);
    if (!email) return sendError(response, 400, "INVALID_EMAIL", "Enter a real email address.");
    const problem = findPasswordProblem(request.body.password);
    if (problem) return sendError(response, 400, "INVALID_PASSWORD", problem);

    const passwordHash = await bcrypt.hash(request.body.password, HASH_ROUNDS);
    if (findUser(email)) return sendError(response, 409, "EMAIL_TAKEN", "There is already an account with this email.");
    database.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
      .run(crypto.randomUUID(), email, passwordHash, new Date().toISOString());
    const user = findUser(email);
    startSession(database, settings, response, user.id);
    response.status(201).json(showUser(user));
  });

  app.post("/auth/login", authLimiter, async (request, response) => {
    const user = findUser(cleanEmail(request.body?.email));
    const password = typeof request.body?.password === "string" ? request.body.password : "";
    const isCorrect = await bcrypt.compare(password, user ? user.password_hash : FAKE_HASH);
    if (!user || !isCorrect) return sendError(response, 401, "WRONG_LOGIN", "The email or password is wrong.");
    startSession(database, settings, response, user.id);
    response.json(showUser(user));
  });

  app.post("/auth/logout", (request, response) => {
    const token = readCookie(request, COOKIE_NAME);
    if (token) {
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token, settings.sessionSecret));
    }
    const { maxAge, ...options } = cookieOptions(settings);
    response.clearCookie(COOKIE_NAME, options);
    response.json({ ok: true });
  });

  app.get("/auth/me", requireLogin, (request, response) => response.json(showUser(request.user)));

  // Deletes the account and, through the database, every record and login of this user.
  app.delete("/account", authLimiter, requireLogin, async (request, response) => {
    const user = findUser(request.user.email);
    const password = typeof request.body?.password === "string" ? request.body.password : "";
    if (!(await bcrypt.compare(password, user.password_hash))) {
      return sendError(response, 403, "WRONG_PASSWORD", "The password is wrong, so nothing was deleted.");
    }
    database.prepare("DELETE FROM users WHERE id = ?").run(user.id);
    response.clearCookie(COOKIE_NAME, { path: "/" });
    response.json({ ok: true });
  });

  return requireLogin;
}

module.exports = { addAuthRoutes };
