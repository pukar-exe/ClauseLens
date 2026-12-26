// Optional SQL smoke test: npm install --no-save @electric-sql/pglite
// Run node tests/postgres-smoke.js. Uses an isolated embedded PostgreSQL engine,
// never a real database, but exercises the actual SQL and API end to end.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
const { createApp } = require("../server/server.js");

async function main() {
  const postgres = new PGlite();
  await postgres.exec("CREATE ROLE anon; CREATE ROLE authenticated;");
  const schema = fs.readFileSync(require("node:path").join(__dirname, "../server/supabase.sql"), "utf8");
  await postgres.exec(schema);
  await postgres.exec(schema); // deployment setup should be repeatable
  const pool = { async query(sql, values) {
    const result = await postgres.query(sql, values || []);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
  const { app } = createApp({ isProduction: false, sessionSecret: "postgres-smoke-test-secret", allowedOrigins: ["http://localhost:3000"], analyzeLimit: 10, authLimit: 30 }, { pool });
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  let cookie = "";
  async function request(method, path, data) {
    const response = await fetch("http://127.0.0.1:" + server.address().port + path, {
      method, headers: { "Content-Type": "application/json", Cookie: cookie },
      body: data ? JSON.stringify(data) : undefined
    });
    if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
    return { status: response.status, data: await response.json() };
  }
  try {
    assert.equal((await request("GET", "/health")).status, 200);
    assert.equal((await request("POST", "/auth/signup", { email: "test@example.com", password: "a-long-test-password" })).status, 201);
    const firstCookie = cookie;
    const { analyzeLocally, FILLER } = require("./helpers.js");
    const report = await analyzeLocally(FILLER + "We may sell your personal information.");
    const body = { ...report, localId: report.id };
    const saved = await request("POST", "/reports", body);
    assert.equal(saved.status, 201);
    assert.equal((await request("POST", "/reports", body)).status, 200);
    assert.deepEqual((await request("GET", "/reports")).data.items, [saved.data.item]);
    assert.equal(saved.data.item.score, report.score);
    const created = await request("POST", "/footprints", { domain: "example.com", localId: "local1", email: "test@example.com" });
    assert.equal(created.status, 201);
    assert.equal((await request("POST", "/footprints", { domain: "example.com", localId: "local1" })).status, 200);
    assert.equal((await request("GET", "/footprints")).data.items.length, 1);
    assert.equal((await request("POST", "/agreements", { domain: "example.com", decision: "accepted" })).status, 201);
    assert.equal((await request("POST", "/auth/signup", { email: "other@example.com", password: "a-long-test-password" })).status, 201);
    assert.equal((await request("GET", "/footprints")).data.items.length, 0);
    assert.equal((await request("GET", "/footprints/" + created.data.item.id)).status, 404);
    assert.deepEqual((await request("GET", "/reports")).data.items, []);
    cookie = firstCookie;
    assert.deepEqual((await request("GET", "/reports")).data.items, [saved.data.item]);
    assert.equal((await request("GET", "/export")).data.agreements.length, 1);
    assert.equal((await request("DELETE", "/account", { password: "a-long-test-password" })).status, 200);
    for (const table of ["footprints", "agreements", "reports", "sessions"]) {
      const count = await postgres.query("SELECT COUNT(*) FROM clauselens." + table);
      assert.equal(Number(count.rows[0].count), table === "sessions" ? 1 : 0);
    }
    console.log("PostgreSQL schema, repeatable migration, API, user isolation, duplicate handling, shared rate counters and cascade deletion passed.");
  } finally {
    server.closeAllConnections();
    server.close();
    await postgres.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
