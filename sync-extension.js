// Chrome only lets an extension use files inside its own folder.
// After you edit shared/ or web/, run this to copy them in:  node sync-extension.js
const fs = require("fs");
const path = require("path");

for (const folder of ["shared", "web"]) {
  const target = path.join(__dirname, "extension", folder);
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(path.join(__dirname, folder), target, { recursive: true });
}
console.log("Copied shared/ and web/ into extension/");
