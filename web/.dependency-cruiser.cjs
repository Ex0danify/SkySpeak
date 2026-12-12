// Layer rules from docs/architecture.md. Every rule is an error.
const { readdirSync } = require("node:fs");
const { join } = require("node:path");

const SEVERITY = "error";

// The folders the rules are written for. assertListed fails the run for any other.
const SRC_FOLDERS = ["features", "shared", "views", "testSupport"];

// Code that composes the whole app and may reach into any feature: the entry point, the Vitest
// setup file and the shared test helpers (testSupport/ builds the full room session).
const COMPOSITION_ROOTS = "^src/(main\\.ts|testSetup\\.ts|testSupport/)";

// The feature layers below room/. A layer never imports its own peers, only the layers under it.
const SCREEN_OR_ENGINE = "voice|screenShare|join|admin|demo";
const BASE = "session|identity";

// The admin console's folders, bottom up. A folder imports only lower layers, never a peer of its own layer. Tests may
// cross them, since they drive a page through the stores the shell wires.
const ADMIN = "^src/features/admin/";
const ADMIN_LAYERS = [
  { name: "core", folders: ["core"] },
  { name: "ui", folders: ["ui"] },
  { name: "shared", folders: ["settings", "events"] },
  { name: "pages", folders: ["dashboard", "gateway", "web", "users", "diagnostics"] },
  { name: "shell", folders: ["shell"] },
];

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
assertListed("src/features", ["room", ...SCREEN_OR_ENGINE.split("|"), ...BASE.split("|")], "SCREEN_OR_ENGINE or BASE");
assertListed("src/features/admin", [...ADMIN_LAYERS.flatMap((layer) => layer.folders), "i18n"], "ADMIN_LAYERS");

const adminLayerRules = ADMIN_LAYERS.slice(0, -1).map((layer, i) => {
  const lower = ADMIN_LAYERS.slice(0, i).flatMap((l) => l.folders);
  const ownAndAbove = ADMIN_LAYERS.slice(i).flatMap((l) => l.folders);
  return {
    name: `admin-layer-${layer.name}`,
    severity: SEVERITY,
    comment: `In admin/, ${layer.folders.join(", ")} may import ${lower.join(", ") || "no other admin folder"}, never a peer or a layer above.`,
    from: { path: `${ADMIN}(${layer.folders.join("|")})/`, pathNot: "\\.test\\.ts$" },
    to: {
      path: `${ADMIN}(${ownAndAbove.join("|")})/`,
      pathNot: `${ADMIN}$1/`,
    },
  };
});

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: SEVERITY,
      comment: "Import cycles are forbidden. The admin stores reach each other through adminSiblings.ts.",
      from: {},
      to: { circular: true },
    },
    {
      name: "shared-imports-no-features",
      severity: SEVERITY,
      comment: "shared/ sits at the bottom: it imports nothing from features or views.",
      from: { path: "^src/shared/" },
      to: { path: "^src/(features|views)/" },
    },
    {
      name: "protocol-only-in-socket-owners",
      severity: SEVERITY,
      comment:
        "Only session/ and screenShare/ own a socket and import the wire protocol (@protocol). The rest gets wire types and " +
        "limits through the session barrel.",
      from: { pathNot: ["^src/features/(session|screenShare)/", "^\\.\\./src/protocol/"] },
      to: { path: "^\\.\\./src/protocol/(?!http/)" },
    },
    {
      name: "http-protocol-in-features",
      severity: SEVERITY,
      comment: "The HTTP bodies (@protocol/http) belong to the feature that calls the route. shared/ and views call none.",
      from: { pathNot: ["^src/features/", "^\\.\\./src/protocol/"] },
      to: { path: "^\\.\\./src/protocol/http/" },
    },
    {
      name: "base-imports-no-feature",
      severity: SEVERITY,
      comment: "session/ and identity/ are the base layer: they import shared/ only, not each other.",
      from: { path: `^src/features/(${BASE})/` },
      to: { path: "^src/features/", pathNot: "^src/features/$1/" },
    },
    {
      name: "features-not-up",
      severity: SEVERITY,
      comment: "Features never import views.",
      from: { path: "^src/features/" },
      to: { path: "^src/views/" },
    },
    {
      name: "same-layer-no-imports",
      severity: SEVERITY,
      comment: "voice, screenShare, join, admin and demo are one layer and never import each other.",
      from: { path: `^src/features/(${SCREEN_OR_ENGINE})/` },
      to: {
        path: `^src/features/(${SCREEN_OR_ENGINE})/`,
        pathNot: "^src/features/$1/",
      },
    },
    {
      name: "below-room-no-room",
      severity: SEVERITY,
      comment: "Nothing below features/room imports room.",
      from: { path: "^src/features/", pathNot: "^src/features/room/" },
      to: { path: "^src/features/room/" },
    },
    {
      name: "room-not-join",
      severity: SEVERITY,
      comment: "room/ and join/ never import each other. What they share comes through session/ or shared/, or is wired in views/.",
      from: { path: "^src/features/room/" },
      to: { path: "^src/features/join/" },
    },
    {
      name: "room-siblings-isolated",
      severity: SEVERITY,
      comment: "Sub-features of room/ do not import each other. Only room/shell and the room root compose them.",
      from: {
        path: "^src/features/room/([^/]+)/",
        pathNot: "^src/features/room/shell/",
      },
      to: {
        path: "^src/features/room/[^/]+/",
        pathNot: ["^src/features/room/$1/", "^src/features/room/shell/"],
      },
    },
    ...adminLayerRules,
    {
      name: "feature-barrel-only",
      severity: SEVERITY,
      comment: "Other folders import a feature through its index.ts only.",
      from: { path: "^src/features/([^/]+)/" },
      to: {
        path: "^src/features/[^/]+/",
        pathNot: ["^src/features/$1/", "^src/features/[^/]+/index\\.ts$"],
      },
    },
    {
      name: "feature-barrel-only-outside",
      severity: SEVERITY,
      comment:
        "App, views and shared import a feature through its index.ts only. A module's i18n/index.ts is " +
        "its message registration entry point, imported by main.ts and testSetup.ts (the room barrel pulls in a wasm file).",
      from: { pathNot: ["^src/features/", COMPOSITION_ROOTS] },
      to: {
        path: "^src/features/[^/]+/",
        pathNot: ["^src/features/[^/]+/index\\.ts$"],
      },
    },
    {
      name: "ui-barrel-only",
      severity: SEVERITY,
      comment: "shared/ui components are imported through their folder's index.ts.",
      from: { pathNot: "^src/shared/ui/" },
      to: {
        path: "^src/shared/ui/[^/]+/",
        // ui/shared/ holds helpers used by several ui folders and has no barrel by design.
        pathNot: ["^src/shared/ui/[^/]+/index\\.ts$", "^src/shared/ui/shared/"],
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    moduleSystems: ["es6"],
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      extensions: [".ts", ".vue", ".js", ".json"],
    },
    exclude: { path: "\\.d\\.ts$" },
  },
};
