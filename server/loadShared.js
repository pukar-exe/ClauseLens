// The files in shared/ are written for the browser, where one <script> can use
// what an earlier <script> created. Node.js normally keeps files separate, so
// this helper runs them one after another, exactly like the browser does.
// The server, the extension and the website then all use the same code.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// SHARED_FOLDER is only used by the tests, to try an older copy of the files.
const files = [
  path.join(__dirname, "../shared/config.js"),
  path.join(__dirname, "../shared/schema.js"),
  path.join(__dirname, "../shared/localEngine.js"),
  path.join(__dirname, "../shared/provider.js"),
  path.join(__dirname, "../shared/records.js")
];

for (const file of files) {
  const filePath = process.env.SHARED_FOLDER ? path.join(process.env.SHARED_FOLDER, path.basename(file)) : file;
  if (!fs.existsSync(filePath)) continue;
  vm.runInThisContext(fs.readFileSync(filePath, "utf8"), { filename: filePath });
}

// Gives back something created in shared/, for example getShared("createReport").
function getShared(name) {
  return vm.runInThisContext(`typeof ${name} === "undefined" ? undefined : ${name}`);
}

module.exports = { getShared };
