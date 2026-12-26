// The files in shared/ are written for the browser, where one <script> can use
// what an earlier <script> created. Node.js normally keeps files separate, so
// this helper runs them one after another, exactly like the browser does.
// The server, the extension and the website then all use the same code.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// SHARED_FOLDER is only used by the tests, to try an older copy of the files.
const sharedFolder = process.env.SHARED_FOLDER || path.join(__dirname, "..", "shared");
const fileNames = ["config.js", "schema.js", "localEngine.js", "provider.js", "records.js"];

for (const fileName of fileNames) {
  const filePath = path.join(sharedFolder, fileName);
  if (!fs.existsSync(filePath)) continue;
  vm.runInThisContext(fs.readFileSync(filePath, "utf8"), { filename: filePath });
}

// Gives back something created in shared/, for example getShared("createReport").
function getShared(name) {
  return vm.runInThisContext(`typeof ${name} === "undefined" ? undefined : ${name}`);
}

module.exports = { getShared };
