// Vercel serves these public files over its CDN. Never copy server secrets here.
const fs = require("node:fs");
const path = require("node:path");
const target = path.join(__dirname, "public");
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, "web"), target, { recursive: true });
fs.cpSync(path.join(__dirname, "shared"), path.join(target, "shared"), { recursive: true });
const zip = path.join(__dirname, "clauselens-extension.zip");
if (fs.existsSync(zip)) fs.copyFileSync(zip, path.join(target, "clauselens-extension.zip"));
console.log("Website built in public/");
