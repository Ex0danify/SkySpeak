// Layer rules for the gateway, from docs/architecture.md. SEVERITY "error" fails the run.
const { readdirSync } = require("node:fs");
const { join } = require("node:path");

const SEVERITY = "error";

// The folders the rules are written for. assertListed fails the run for any other.
const SRC_FOLDERS = ["lib", "protocol", "shared", "config", "infra", "modules", "transport"];
const LIBS = ["teamspeak", "opus"];

// Inside modules/ a module may import only modules to its left.
const MODULE_ORDER = ["relay", "teamspeak", "identity", "linkPreview", "join", "screenShare", "voice", "admin"];

const ROOTS = "^src/(index|relay)\\.ts$";

// Inside lib/teamspeak/ each folder imports only folders to its left. discovery/ and fileTransfer/ are
// side leaves: they sit on wire and below and only client/ uses them.
const LIB_TS = "^src/lib/teamspeak/";
const LIB_TS_ORDER = ["errors", "wire", "crypto", "transport", "handshake", "command", "session", "client"];
const LIB_TS_LEAVES = ["discovery", "fileTransfer"];

// A folder missing from the lists would pass every rule unchecked, so the run fails instead. It also fails when a list
// names a folder that is gone.
function assertListed(dir, listed, listName) {
  const present = readdirSync(join(__dirname, dir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const problems = [
    ...present.filter((name) => !listed.includes(name)).map((name) => `${dir}/${name}/ is in no list, add it to ${listName}`),
    ...listed.filter((name) => !present.includes(name)).map((name) => `${listName} lists ${name}, but ${dir}/${name}/ is gone`),
  ];
  if (problems.length) throw new Error(`${__filename}: ${problems.join("; ")}`);
}

assertListed("src", SRC_FOLDERS, "SRC_FOLDERS");
assertListed("src/lib", LIBS, "LIBS");
assertListed("src/lib/teamspeak", [...LIB_TS_ORDER, ...LIB_TS_LEAVES], "LIB_TS_ORDER or LIB_TS_LEAVES");
assertListed("src/modules", MODULE_ORDER, "MODULE_ORDER");

const libOrderRules = LIB_TS_ORDER.map((name, i) => ({
  name: `ts-lib-order-${name}`,
  severity: SEVERITY,
  comment: `lib/teamspeak/${name} imports only ${LIB_TS_ORDER.slice(0, i).join(", ") || "nothing else in the lib"}.`,
  from: { path: `${LIB_TS}${name}/` },
  to: {
    path: `${LIB_TS}(${[...LIB_TS_ORDER.slice(i + 1), ...(name === "client" ? [] : LIB_TS_LEAVES), "index\\.ts$"].join("|")})`,
  },
}));

const libLeafRules = LIB_TS_LEAVES.map((name) => ({
  name: `ts-lib-leaf-${name}`,
  severity: SEVERITY,
  comment: `lib/teamspeak/${name} imports errors and wire only.`,
  from: { path: `${LIB_TS}${name}/` },
  to: {
    path: LIB_TS,
    pathNot: [`${LIB_TS}${name}/`, `${LIB_TS}(errors|wire)/`],
  },
}));

const moduleOrderRules = MODULE_ORDER.map((name, i) => ({
  name: `module-order-${name}`,
  severity: SEVERITY,
  comment: `modules/${name} imports only modules to its left (${MODULE_ORDER.slice(0, i).join(", ") || "none"}).`,
  from: { path: `^src/modules/${name}/` },
  to: { path: `^src/modules/(${[...MODULE_ORDER.slice(i + 1)].join("|") || "$^"})/` },
}));

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: SEVERITY,
      comment: "Import cycles are forbidden. A type-only import counts too.",
      from: {},
      to: { circular: true },
    },
    {
      name: "lib-standalone",
      severity: SEVERITY,
      comment: "A lib/ folder imports nothing else from src/, so it can move into its own package.",
      from: { path: "^src/lib/([^/]+)/" },
      to: { path: "^src/", pathNot: "^src/lib/$1/" },
    },
    {
      name: "lib-teamspeak-npm",
      severity: SEVERITY,
      comment: "The only npm package lib/teamspeak may use is @noble/curves (Ed25519 point arithmetic).",
      from: { path: LIB_TS },
      to: {
        dependencyTypes: ["npm", "npm-dev", "npm-optional", "npm-peer", "npm-no-pkg", "npm-unknown"],
        pathNot: "node_modules/@noble/curves/",
      },
    },
    {
      name: "lib-teamspeak-only-from-adapter",
      severity: SEVERITY,
      comment: "Only modules/teamspeak imports lib/teamspeak, and only through its index.ts.",
      from: { pathNot: [LIB_TS, "^src/modules/teamspeak/"] },
      to: { path: LIB_TS },
    },
    {
      name: "lib-teamspeak-barrel-only",
      severity: SEVERITY,
      comment: "modules/teamspeak imports lib/teamspeak through its index.ts only.",
      from: { path: "^src/modules/teamspeak/" },
      to: { path: LIB_TS, pathNot: `${LIB_TS}index\\.ts$` },
    },
    {
      name: "lib-opus-no-npm",
      severity: SEVERITY,
      comment: "lib/opus is the codec built to WebAssembly. It uses node builtins and its own files only, no npm package.",
      from: { path: "^src/lib/opus/" },
      to: { dependencyTypes: ["npm", "npm-dev", "npm-optional", "npm-peer", "npm-no-pkg", "npm-unknown"] },
    },
    {
      name: "lib-opus-only-from-voice-opus",
      severity: SEVERITY,
      comment: "Only modules/voice/voiceOpus.ts imports lib/opus. The rest of the gateway uses voiceOpus.",
      from: { pathNot: ["^src/lib/opus/", "^src/modules/voice/voiceOpus\\.ts$"] },
      to: { path: "^src/lib/opus/" },
    },
    {
      name: "lib-opus-barrel-only",
      severity: SEVERITY,
      comment: "voiceOpus.ts imports lib/opus through its index.ts only.",
      from: { path: "^src/modules/voice/voiceOpus\\.ts$" },
      to: { path: "^src/lib/opus/", pathNot: "^src/lib/opus/index\\.ts$" },
    },
    ...libOrderRules,
    ...libLeafRules,
    {
      name: "protocol-standalone",
      severity: SEVERITY,
      comment: "protocol/ is compiled by the web app too: it imports nothing outside itself, no npm package and no node builtin.",
      from: { path: "^src/protocol/" },
      to: { pathNot: "^src/protocol/" },
    },
    {
      name: "layers-shared",
      severity: SEVERITY,
      comment: "shared/ sits at the bottom: it imports nothing of the layers above.",
      from: { path: "^src/shared/" },
      to: { path: "^src/(config|infra|modules|transport)/|" + ROOTS },
    },
    {
      name: "layers-config",
      severity: SEVERITY,
      comment: "config/ imports shared/ only.",
      from: { path: "^src/config/" },
      to: { path: "^src/(infra|modules|transport)/|" + ROOTS },
    },
    {
      name: "layers-infra",
      severity: SEVERITY,
      comment: "infra/ imports config/ and shared/ only, never a module.",
      from: { path: "^src/infra/" },
      to: { path: "^src/(modules|transport)/|" + ROOTS },
    },
    {
      name: "layers-modules",
      severity: SEVERITY,
      comment: "modules/ import infra/, config/ and shared/, never transport or a composition root.",
      from: { path: "^src/modules/" },
      to: { path: "^src/transport/|" + ROOTS },
    },
    {
      name: "layers-transport",
      severity: SEVERITY,
      comment: "transport/ imports modules and below, never a composition root.",
      from: { path: "^src/transport/" },
      to: { path: ROOTS },
    },
    {
      name: "transport-only-from-roots",
      severity: SEVERITY,
      comment: "Only index.ts and relay.ts import transport/.",
      from: { pathNot: ["^src/transport/", ROOTS] },
      to: { path: "^src/transport/" },
    },
    ...moduleOrderRules,
    {
      name: "module-barrel-only",
      severity: SEVERITY,
      comment: "Another module's file is imported through its index.ts only.",
      from: { path: "^src/modules/([^/]+)/" },
      to: {
        path: "^src/modules/[^/]+/",
        pathNot: ["^src/modules/$1/", "^src/modules/[^/]+/index\\.ts$"],
      },
    },
    {
      name: "module-barrel-only-outside",
      severity: SEVERITY,
      comment: "transport/, infra/ and the composition roots import a module through its index.ts only.",
      from: { pathNot: "^src/modules/" },
      to: {
        path: "^src/modules/[^/]+/",
        pathNot: "^src/modules/[^/]+/index\\.ts$",
      },
    },
    {
      name: "voice-subfolders-isolated",
      severity: SEVERITY,
      comment: "Files in voice/audio/ and voice/webrtc/ do not import each other.",
      from: { path: "^src/modules/voice/(audio|webrtc)/" },
      to: {
        path: "^src/modules/voice/(audio|webrtc)/",
        pathNot: "^src/modules/voice/$1/",
      },
    },
    {
      name: "voice-session-not-messages",
      severity: SEVERITY,
      comment: "voice/session/ does not import voice/messages/: messages sit on top of the session, not the other way round.",
      from: { path: "^src/modules/voice/session/" },
      to: { path: "^src/modules/voice/messages/" },
    },
    {
      name: "voice-directory-is-leaf",
      severity: SEVERITY,
      comment: "voice/directory/ imports no other voice subfolder.",
      from: { path: "^src/modules/voice/directory/" },
      to: { path: "^src/modules/voice/[^/]+/", pathNot: "^src/modules/voice/directory/" },
    },
    {
      name: "voice-subfolders-not-bridge",
      severity: SEVERITY,
      comment: "No voice subfolder imports voiceBridge.ts; the bridge assembles them, not the reverse.",
      from: { path: "^src/modules/voice/[^/]+/" },
      to: { path: "^src/modules/voice/voiceBridge\\.ts$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // Tests, test/ and e2e/ are exempt: they may import any file by path.
    exclude: { path: ["\\.test\\.ts$", "\\.d\\.ts$"] },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    moduleSystems: ["es6"],
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      extensions: [".ts", ".js", ".json"],
    },
  },
};
