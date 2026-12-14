// The folder lists both dependency-cruiser configs build their rules from, and the check that no folder is missing from them.
const { readdirSync } = require("node:fs");
const { dirname, join } = require("node:path");
const lists = require("./architecture.json");

// A folder missing from the lists would pass every rule unchecked, so the run fails instead. It also fails when a list
// names a folder that is gone. `howToAdd` names the command that lists a folder, where there is one.
function assertListed(config, dir, listed, key, howToAdd) {
  const present = readdirSync(join(dirname(config), dir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const where = `"${key}" in scripts/architecture.json`;
  const add = howToAdd ?? (() => `add it to ${where}`);
  const problems = [
    ...present.filter((name) => !listed.includes(name)).map((name) => `${dir}/${name}/ is in no list, ${add(name)}`),
    ...listed.filter((name) => !present.includes(name)).map((name) => `${where} lists ${name}, but ${dir}/${name}/ is gone`),
  ];
  if (problems.length) throw new Error(`${config}: ${problems.join("; ")}`);
}

module.exports = { lists, assertListed };
