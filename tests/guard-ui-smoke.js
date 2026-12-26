// Browser-only test for the floating reminder with a fake extension interface.
// This is NOT a full Chrome extension/service-worker or permission test.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent('<form><input type="password" value="test-only-password"><label><input type="checkbox">Accept terms</label><button type="button">Register</button></form>');
    await page.evaluate(() => {
      window.guardCalls = [];
      window.chrome = { runtime: { onMessage: { addListener(fn) { window.guardMessage = fn; } } } };
      window.clauseLensSmartGuard = {
        onDetected(fn) { window.detected = fn; },
        async dismiss() { window.guardCalls.push("dismiss"); },
        async pause() { window.guardCalls.push("pause"); }
      };
    });
    await page.addScriptTag({ path: path.join(__dirname, "../extension/guard-ui.js") });
    await page.evaluate(() => window.detected({ types: ["registration"], links: [{label:"Privacy Policy", url:"https://example.test/privacy"}] }));
    const reminder = page.locator("[data-clauselens-reminder]");
    await reminder.waitFor();
    const box = await reminder.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390);
    assert.ok(box.y >= 0 && box.y + box.height <= 844);
    assert.equal(await page.locator("input[type=password]").inputValue(), "test-only-password");
    assert.equal(await page.locator("input[type=checkbox]").isChecked(), false);
    await page.evaluate(() => window.guardMessage({ type: "guard-visibility", enabled: false }));
    assert.equal(await reminder.count(), 0);
    assert.deepEqual(await page.evaluate(() => window.guardCalls), []);
    console.log("Floating reminder rendered within mobile viewport, did not alter form controls, and cleared when guard was disabled.");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
