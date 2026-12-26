// Optional live website test. Install playwright and its browser first.
// CHROME_PATH may point to an installed Chromium executable.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { createApp } = require("../server/server.js");
const base = "http://127.0.0.1:4301";

async function main() {
  const { app, database } = createApp({ isProduction: false, sessionSecret: "website-smoke-test", databasePath: ":memory:", allowedOrigins: [base], analyzeLimit: 1000, authLimit: 1000 });
  const server = app.listen(4301);
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true, args: ["--no-sandbox"] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => dialog.accept());
    await page.goto(base);
    await page.click("[data-account=signup]");
    await page.fill("#account-form [name=email]", "dashboard@example.com");
    await page.fill("#account-form [name=password]", "a-long-test-password");
    await page.click("#account-submit");
    await page.waitForURL("**/dashboard.html");
    await page.waitForSelector("#private-dashboard:not([hidden])");
    await page.click("#footprint-details summary");
    await page.fill("#footprint-form [name=domain]", "example.com");
    await page.fill("#footprint-form [name=email]", "personal@example.com");
    await page.fill("#footprint-form [name=registeredAt]", "2025-05-03T12:30");
    await page.check("#footprint-form [name=userConfirmed]");
    await page.click("#footprint-form button[type=submit]");
    await page.waitForFunction(() => document.getElementById("account-count").textContent === "1");
    assert.match(await page.textContent("#footprint-list"), /p•••@example.com/);
    await page.click("#footprint-list button:text('Edit')");
    assert.equal(await page.inputValue("#footprint-form [name=email]"), "personal@example.com");
    await page.fill("#footprint-form [name=websiteName]", "Example Website");
    await page.check("#footprint-form [name=userConfirmed]");
    await page.click("#footprint-form button[type=submit]");
    await page.waitForFunction(() => document.getElementById("footprint-list").textContent.includes("Example Website"));
    await page.click("summary:text('Record an earlier decision')");
    await page.fill("#agreement-form [name=domain]", "example.com");
    await page.check("#agreement-form input[type=checkbox]");
    await page.click("#agreement-form button[type=submit]");
    await page.waitForFunction(() => document.getElementById("accepted-count").textContent === "1");
    await page.reload();
    await page.waitForFunction(() => document.getElementById("accepted-count").textContent === "1");
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1280, height: 900 });
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: process.env.SCREENSHOT_DIR + "/dashboard.png", fullPage: true });
    await page.goto(base);
    await page.click("[data-sample=harsh]");
    await page.click("#analyze-button");
    await page.waitForSelector("#report:not([hidden])");
    await page.click("#save-online");
    await page.waitForFunction(() => document.getElementById("form-message").textContent.includes("saved to your account"));
    await page.goto(base + "/dashboard.html");
    await page.waitForFunction(() => document.getElementById("report-list").querySelector("button"));
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-data")]);
    assert.equal(download.suggestedFilename(), "clauselens-account.json");
    await page.click("#logout");
    await page.waitForURL("**/index.html");
    await page.goto(base + "/dashboard.html");
    await page.waitForSelector("#signed-out:not([hidden])");
    await page.goto(base);
    await page.click("[data-account=login]");
    await page.fill("#account-form [name=email]", "dashboard@example.com");
    await page.fill("#account-form [name=password]", "a-long-test-password");
    await page.click("#account-submit");
    await page.waitForURL("**/dashboard.html");
    await page.waitForFunction(() => document.getElementById("account-count").textContent === "1");
    await page.click("summary:text('Delete online account')");
    await page.fill("#delete-account [name=password]", "a-long-test-password");
    await page.click("#delete-account button");
    await page.waitForURL("**/index.html");
    await page.goto(base + "/dashboard.html");
    await page.waitForSelector("#signed-out:not([hidden])");
    assert.deepEqual(errors, []);
    console.log("Website browser smoke passed: signup, record creation/edit, history, report saving, export, logout, login, deletion and no JavaScript errors.");
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();
    server.close();
    database.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
