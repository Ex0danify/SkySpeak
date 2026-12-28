// Copies each lib in src/lib into a temporary folder with its own package.json and tsconfig and only the npm
// packages it may use, then type-checks and tests it there. A pass means the folder could become a package as it is.
//
//   npm run test:lib-extraction              every lib in scripts/architecture.json
//   npm run test:lib-extraction -- <lib>...  these libs
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The npm packages each lib may import, as its rules in .dependency-cruiser.cjs allow.
const LIB_DEPENDENCIES: Record<string, string[]> = { teamspeak: ["@noble/curves"], opus: [] };
// What type-checking and testing a lib takes.
const DEV_DEPENDENCIES = ["@types/node", "typescript", "vitest"];

const NAME = "test:lib-extraction";
const SCRIPT = "scripts/test-lib-extraction.ts";

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ci = process.env.CI === "true" || process.env.CI === "1";

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(root, path), "utf8")) as T;
}

const rootPackage = readJson<PackageJson>("package.json");

function versions(names: string[]): Record<string, string> {
  const known = { ...rootPackage.dependencies, ...rootPackage.devDependencies };
  return Object.fromEntries(
    names.map((name) => {
      if (!known[name]) throw new Error(`${name} is not in the root package.json`);
      return [name, known[name]];
    }),
  );
}

// The build's compiler options without the output settings, for the lib's code and its tests alike.
function packageTsconfig(): object {
  const options = { ...readJson<{ compilerOptions: Record<string, unknown> }>("tsconfig.build.json").compilerOptions };
  delete options.outDir;
  delete options.rootDir;
  delete options.sourceMap;
  return { compilerOptions: { ...options, noEmit: true, types: ["node"] } };
}

// Each package is a link into the root node_modules. Node follows a link to its real path, so the packages find
// their own dependencies there, while the lib's files can reach only what is linked.
function linkPackages(folder: string, names: string[]): void {
  for (const name of names) {
    const link = join(folder, "node_modules", name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(join(root, "node_modules", name), link, "junction");
  }
}

function writePackage(lib: string, folder: string): void {
  cpSync(join(root, "src", "lib", lib), folder, { recursive: true });
  const manifest = {
    name: lib,
    private: true,
    type: "module",
    dependencies: versions(LIB_DEPENDENCIES[lib]),
    devDependencies: versions(DEV_DEPENDENCIES),
  };
  writeFileSync(join(folder, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(folder, "tsconfig.json"), `${JSON.stringify(packageTsconfig(), null, 2)}\n`);
  linkPackages(folder, [...LIB_DEPENDENCIES[lib], ...DEV_DEPENDENCIES]);
}

function runIn(folder: string, script: string, args: string[]): void {
  execFileSync(process.execPath, [join(folder, "node_modules", script), ...args], { cwd: folder, stdio: "inherit" });
}

function testLib(lib: string): boolean {
  const folder = mkdtempSync(join(tmpdir(), `lib-${lib}-`));
  try {
    writePackage(lib, folder);
    console.log(`${NAME}: ${lib}, type check`);
    runIn(folder, "typescript/bin/tsc", ["-p", "tsconfig.json"]);
    console.log(`${NAME}: ${lib}, tests`);
    // The same timeout as the gateway tests get.
    runIn(folder, "vitest/vitest.mjs", ["run", `--testTimeout=${ci ? 15_000 : 5_000}`]);
    return true;
  } catch (error) {
    console.error(`FAIL: ${lib} does not build or pass its tests on its own. ${(error as Error).message}`);
    return false;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const listed = readJson<{ gateway: { lib: string[] } }>("scripts/architecture.json").gateway.lib;
const unknown = listed.filter((lib) => !LIB_DEPENDENCIES[lib]);
if (unknown.length) {
  console.error(`FAIL: no allowed packages for ${unknown.join(", ")}, add them to LIB_DEPENDENCIES in ${SCRIPT}`);
  process.exit(1);
}
const asked = process.argv.slice(2);
const notLibs = asked.filter((lib) => !listed.includes(lib));
if (notLibs.length) {
  console.error(`FAIL: ${notLibs.join(", ")} is not a lib in scripts/architecture.json (${listed.join(", ")})`);
  process.exit(1);
}

const failed = (asked.length ? asked : listed).filter((lib) => !testLib(lib));
const outcome = failed.length ? "failed for " + failed.join(", ") : "every lib builds and passes its tests on its own";
console.log(`${NAME}: ${outcome}`);
process.exit(failed.length ? 1 : 0);
