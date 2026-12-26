// Explicit opt-in only. Creates two isolated QA users. Never deletes existing data.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createApp, readSettings, extensionOrigin } = require("../server/server");
const { analyzeLocally, FILLER } = require("./helpers");
const { chromium } = require("playwright");

async function verify() {
  const settings = readSettings(process.env);
  assert(process.argv.includes("--live") && settings.databaseUrl);
  let server, database, browser, cookie = "";
  const start = async () => {
    const instance = createApp(settings);
    database = instance.database;
    assert(database.pool);
    server = instance.app.listen(0, "127.0.0.1");
    await require("node:events").once(server, "listening");
  };
  const stop = async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await database.close();
  };
  const base = () => "http://127.0.0.1:" + server.address().port;
  async function request(path, data, expected = 200) {
    const response = await fetch(base() + path, {
      method: data ? "POST" : "GET", headers: { Cookie: cookie, Origin: extensionOrigin(), "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (response.status !== expected) throw Error(path + " " + response.status + " " + result.error?.code);
    if (response.headers.has("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
    return result;
  }
  const qa = () => ({email: "clauselens-qa-" + randomUUID() + "@example.com", password: randomUUID()});
  const first = qa();
  try {
    await start();
    await request("/health");
    const { user } = await request("/auth/signup", first, 201);
    const report = await analyzeLocally(FILLER + " We may sell your personal information.", {title:"ClauseLens QA fictional agreement"});
    const body = {...report, localId: report.id, expectedUserId: user.id};
    const { item } = await request("/reports", body, 201);
    assert.equal((await request("/reports", body)).item.id, item.id);
    await stop();
    await start();
    assert.equal((await request("/reports")).items[0].id, item.id);
    await request("/auth/logout", {});
    await request("/auth/login", first);
    assert.equal((await request("/reports")).items.length, 1);
    console.log("Live persistence, restart, re-login and deduplication passed");
    await request("/auth/logout", {});
    await request("/auth/signup", qa(), 201);
    assert.equal((await request("/reports")).items.length, 0);
    await request("/reports/" + item.id, undefined, 404);
    await request("/reports", body, 409);
    await request("/auth/logout", {});
    console.log("Live isolation passed");
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
    const page = await browser.newPage();
    // Permit only this ephemeral test listener in this process.
    settings.allowedOrigins.push(base());
    await page.goto(base());
    await page.evaluate(data => new OnlineAccount().loginUser(data.email, data.password), first);
    await page.goto(base() + "/dashboard.html");
    await page.waitForSelector("#report-list button");
    assert.match(await page.innerText("#report-list"), /ClauseLens QA fictional agreement/);
    for (const name of ["accepted","declined","policy","account"]) assert.equal(await page.textContent("#"+name+"-count"), "0");
    await page.evaluate(() => new OnlineAccount().logoutUser());
    console.log("Live browser dashboard passed");
  } finally {
    await browser?.close();
    if (server?.listening) await stop();
  }
}
verify().catch(error => {console.error(error.name, error.message.split("\n")[0].replace(/postgres\S+/gi,"[hidden]"));process.exitCode=1;});
