// Requires Playwright, tar, an extension-capable browser and free ports 3000/5500.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { createApp, readSettings, extensionOrigin } = require("../server/server");
const express = require("../server/node_modules/express");
const root = path.join(__dirname, "..");

async function verify() {
  const folder = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "clause-package-"));
  const { app, database } = createApp({...readSettings({}), databasePath: ":memory:"});
  // With a running Supabase server, download its actual ZIP and serve its pages.
  // Route only QA account/data operations to a real, ephemeral SQLite API.
  const running = process.argv.includes("--running");
  const api = app.listen(running ? 0 : 3000, "localhost");
  const site = express();
  for (const name of ["web","shared"]) site.use("/ClauseLens/" + name, express.static(path.join(root, name)));
  const live = site.listen(5500, "127.0.0.1");
  const executablePath = process.env.CHROME_PATH;
  let browser;
  try {
    browser = await chromium.launch({ executablePath });
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5500/ClauseLens/web/index.html", {waitUntil:"commit"});
    await page.waitForURL("http://localhost:3000/index.html");
    const [zip] = await Promise.all([page.waitForEvent("download"),page.click("#download-extension")]);
    const file = await zip.path();
    assert.deepEqual(fs.readFileSync(file), fs.readFileSync(path.join(root,"clauselens-extension.zip")));
    execFileSync("tar", ["-xf", file, "-C", folder]);
    const files = fs.readdirSync(folder, {recursive:true,withFileTypes:true}).filter(entry => entry.isFile());
    for (const entry of files) {
      const name = path.relative(folder, path.join(entry.parentPath,entry.name));
      if (name === "INSTALL.txt") continue;
      assert.doesNotMatch(name,/\.env|\.pem|\.crt|\.db|\.log|node_modules|\.git/i);
      assert.deepEqual(fs.readFileSync(path.join(folder,name)),fs.readFileSync(path.join(root,"extension",name)));
    }
    await browser.close();
    browser = await chromium.launchPersistentContext("", {
      executablePath, headless:true, args:["--disable-extensions-except="+folder,"--load-extension="+folder]
    });
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent("serviceworker");
    assert.equal(worker.url(), extensionOrigin()+"/background.js");
    const web = await browser.newPage();
    await web.goto("http://localhost:3000/");
    browser.setDefaultTimeout(12000);
    const connected = page => page.waitForFunction(() => document.getElementById("extension-status")?.textContent.includes("extension connected"));
    console.log("Website status", await web.textContent("#extension-status"));
    await connected(web);
    assert.equal(await worker.evaluate(() => chrome.permissions.contains({origins:["http://localhost/*"]})),false);
    assert.equal(await web.evaluate(() => new OnlineAccount().getCurrentUser()), null);
    if (running) {
      await browser.route(/^http:\/\/localhost:3000\/(auth\/|reports|footprints|agreements|policies)/, async route => {
        const url = new URL(route.request().url());
        url.port = String(api.address().port);
        const response = await route.fetch({url:url.href});
        await route.fulfill({response});
      });
    }
    await web.evaluate(() => new OnlineAccount().registerUser("qa@example.com","qa test password"));
    await web.evaluate(() => new OnlineAccount().logoutUser());
    const popup = await browser.newPage();
    await popup.goto(extensionOrigin()+"/popup.html");
    const open = () => Promise.all([browser.waitForEvent("page"),popup.click("#library")]).then(([tab])=>tab);
    const dashboard = await open();
    await dashboard.waitForURL("http://localhost:3000/dashboard.html#reports");
    await dashboard.click("#signed-out a");
    await dashboard.fill("#account-form [name=email]", "qa@example.com");
    await dashboard.fill("#account-form [name=password]", "qa test password");
    await dashboard.click("#account-submit");
    await dashboard.waitForURL("http://localhost:3000/dashboard.html#reports");
    await dashboard.waitForSelector("#private-dashboard:not([hidden])");
    await connected(dashboard);
    const local = await browser.newPage();
    await local.goto(extensionOrigin()+"/web/index.html");
    await local.click("[data-sample=harsh]");
    await local.click("#analyze-button");
    await local.waitForSelector("#report:not([hidden])");
    await local.goto(extensionOrigin()+"/records.html");
    await local.waitForSelector("#local-reports li");
    const sync = local.locator("#local-reports button").first();
    const cancelled = new Promise(resolve => local.once("dialog", async dialog => { await dialog.dismiss(); resolve(); }));
    await sync.click();
    await cancelled;
    assert.equal(await dashboard.textContent("#report-count"),"0");
    local.on("dialog", dialog => dialog.accept());
    for (let i=0; i<2; i++) {
      await local.evaluate(() => document.getElementById("message").textContent = "");
      await sync.click();
      await local.waitForFunction(() => document.getElementById("message").textContent.includes("saved to your account"));
      assert.equal(await local.locator("#cloud-reports li").count(),1);
    }
    await dashboard.waitForSelector("#report-list button");
    assert.equal(await dashboard.textContent("#report-count"),"1");
    assert.equal(await dashboard.textContent("#accepted-count"),"0");
    assert.equal(await dashboard.textContent("#account-count"),"0");
    assert.equal(await worker.evaluate(() => chrome.permissions.contains({origins:["http://localhost/*"]})),false);
    console.log("Authenticated return, consent cancellation, report sync, retry and dashboard refresh passed with no host grants");
    assert.equal(await dashboard.textContent("#identity"),"qa@example.com");
    await dashboard.close();
    if (!running) {
      api.closeAllConnections();
      await new Promise(resolve => api.close(resolve));
    }
    if (running) await popup.route("**/health", route => route.abort());
    const offline = await open();
    await offline.waitForURL(extensionOrigin()+"/records.html#offline");
    await offline.waitForSelector("#local-reports",{state:"attached"});
    console.log("Live Server redirect, ZIP download/extraction, installed worker, authenticated My Library and offline fallback passed", files.length);
  } finally {
    await browser?.close();
    api.close();
    live.close();
    database.close();
  }
}
verify().catch(error => { console.error(error); process.exitCode=1; });
