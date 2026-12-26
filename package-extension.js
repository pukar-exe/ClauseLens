const fs = require("node:fs");
const path = require("node:path");

// Publish only the public identity key. The website derives the runtime ID.
fs.writeFileSync(path.join(__dirname, "web", "extension-key.json"), JSON.stringify(require("./extension/manifest.json").key));
require("./sync-extension.js");

const project = __dirname;
const source = path.join(project, "extension");
const target = path.join(project, "release", "clauselens-extension");
const zipPath = path.join(project, "clauselens-extension.zip");

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

const excluded = new Set([".env", ".env.local", "clauselens.db", "prod-ca-2021.crt"]);
function copyFiles(folder, relative = "") {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name.endsWith(".log")) continue;
    if (entry.isSymbolicLink() || entry.name.startsWith(".") || (!entry.isDirectory() && !/\.(html|css|js|png|svg|woff2?|json)$/i.test(entry.name)) || excluded.has(entry.name)) continue;
    const full = path.join(folder, entry.name);
    const rel = path.join(relative, entry.name);
    if (entry.isDirectory()) copyFiles(full, rel);
    else {
      const destination = path.join(target, rel);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(full, destination);
    }
  }
}
copyFiles(source);

fs.writeFileSync(path.join(target, "INSTALL.txt"),
  "ClauseLens Extension\n\n1. Open chrome://extensions or brave://extensions.\n2. Turn on Developer mode.\n3. Click Load unpacked.\n4. Select this extracted folder.\n5. Open a policy page and click the ClauseLens icon.\n");

const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosDate(date) {
  return ((Math.max(date.getFullYear(), 1980) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
}
function dosTime(date) {
  return (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
}
function readFiles(folder, relative = "") {
  const result = [];
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    const rel = path.join(relative, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) result.push(...readFiles(full, rel));
    else result.push({ name: rel, data: fs.readFileSync(full) });
  }
  return result;
}

const localParts = [];
const centralParts = [];
let offset = 0;
for (const file of readFiles(target)) {
  const name = Buffer.from(file.name, "utf8");
  const crc = crc32(file.data);
  const date = new Date();
  const method = 0;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(dosTime(date), 10);
  local.writeUInt16LE(dosDate(date), 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(file.data.length, 18);
  local.writeUInt32LE(file.data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  localParts.push(local, name, file.data);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt16LE(dosTime(date), 12);
  central.writeUInt16LE(dosDate(date), 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(file.data.length, 20);
  central.writeUInt32LE(file.data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, name);
  offset += local.length + name.length + file.data.length;
}

const centralOffset = offset;
const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
const count = readFiles(target).length;
end.writeUInt16LE(count, 8);
end.writeUInt16LE(count, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(centralOffset, 16);
end.writeUInt16LE(0, 20);
fs.writeFileSync(zipPath, Buffer.concat([...localParts, ...centralParts, end]));

console.log("Ready: " + target);
console.log("ZIP: " + zipPath);
