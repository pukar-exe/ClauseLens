// Makes a clean copy of the extension for the Chrome Web Store:  node package-extension.js
// Then zip the folder release/termsguard-extension yourself.
const fs = require("fs");
const path = require("path");

require("./sync-extension.js"); // the copies must be fresh

const target = path.join(__dirname, "release", "termsguard-extension");
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, "extension"), target, { recursive: true });

// "key" gives the extension a fixed id while we develop. The store makes its own id.
const manifestPath = path.join(target, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
delete manifest.key;
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

const config = fs.readFileSync(path.join(target, "shared", "config.js"), "utf8");
if (/apiBaseUrl:\s*"http:\/\/(localhost|127\.0\.0\.1)/.test(config)) {
  console.log("Careful: apiBaseUrl in shared/config.js is still localhost. Other people cannot use that server.");
}
console.log("Ready: " + target);
