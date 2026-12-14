import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scaffold } from "../scripts/scaffold/scaffold.js";

const { assertListed } = createRequire(import.meta.url)("../scripts/architecture.cjs");

const ARCHITECTURE = {
  gateway: { modules: ["relay", "voice", "admin"] },
  web: {
    features: { room: ["room"], feature: ["voice"], base: ["session"] },
    admin: { layers: [{ name: "pages", folders: ["users"] }], unlayered: ["i18n"] },
  },
};

let root: string;

function put(path: string, content = "") {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

const read = (path: string) => readFileSync(join(root, path), "utf8");
const architecture = () => JSON.parse(read("scripts/architecture.json"));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "scaffold-"));
  put("scripts/architecture.json", JSON.stringify(ARCHITECTURE));
  put("src/modules/voice/index.ts");
  put("web/src/features/admin/index.ts");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("scaffold", () => {
  it("creates a module with a barrel and a test, listed after the named one", async () => {
    const result = await scaffold(root, { kind: "module", name: "chatRoom", after: "relay" });

    expect(result).toEqual({
      created: ["src/modules/chatRoom/index.ts", "src/modules/chatRoom/chatRoom.test.ts"],
      list: "gateway.modules",
    });
    expect(architecture().gateway.modules).toEqual(["relay", "chatRoom", "voice", "admin"]);
    expect(read("src/modules/chatRoom/index.ts")).toBe("export {};\n");
    expect(read("src/modules/chatRoom/chatRoom.test.ts")).toContain("it.todo(");
  });

  it("creates a web feature in the chosen layer", async () => {
    await scaffold(root, { kind: "feature", name: "files", layer: "base" });

    expect(architecture().web.features.base).toEqual(["session", "files"]);
    expect(existsSync(join(root, "web/src/features/files/index.ts"))).toBe(true);
  });

  it("creates a sub-folder without a barrel or a list entry", async () => {
    const result = await scaffold(root, { kind: "folder", path: "src/modules/voice/mixer/" });

    expect(result).toEqual({ created: ["src/modules/voice/mixer/mixer.test.ts"], list: undefined });
    expect(architecture()).toEqual(ARCHITECTURE);
  });

  it("lists a folder directly in features/admin in its layer", async () => {
    await scaffold(root, { kind: "folder", path: "web/src/features/admin/bans", layer: "pages" });

    expect(architecture().web.admin.layers[0].folders).toEqual(["users", "bans"]);
  });

  it("lists a folder made by hand and keeps its files", async () => {
    put("src/modules/room/index.ts", "export const kept = 1;\n");
    put("src/modules/room/roomState.test.ts");

    const result = await scaffold(root, { kind: "module", name: "room", after: "voice" });

    expect(result.created).toEqual([]);
    expect(architecture().gateway.modules).toEqual(["relay", "voice", "room", "admin"]);
    expect(read("src/modules/room/index.ts")).toBe("export const kept = 1;\n");
  });

  it.each([
    [{ kind: "module", name: "utils", after: "voice" }, "banned name"],
    [{ kind: "module", name: "Chat-Room", after: "voice" }, "not camelCase"],
    [{ kind: "module", name: "voice", after: "relay" }, "already under"],
    [{ kind: "module", name: "chat", after: "gone" }, "--after must be one of relay, voice, admin"],
    [{ kind: "feature", name: "files", layer: "room" }, "--layer must be one of feature, base"],
    [{ kind: "folder", path: "src/infra/cache" }, "sub-folder of a module or feature"],
    [{ kind: "folder", path: "src/modules/gone/mixer" }, "does not exist"],
    [{ kind: "folder", path: "web/src/features/admin/bans" }, "--layer must be one of pages"],
    [{ kind: "folder", path: "src/modules/voice/mixer", layer: "pages" }, "--layer applies only"],
  ] as const)("refuses %o and writes nothing", async (request, message) => {
    const before = read("scripts/architecture.json");

    await expect(scaffold(root, request)).rejects.toThrow(message);
    expect(read("scripts/architecture.json")).toBe(before);
    expect(existsSync(join(root, "src/modules/chat"))).toBe(false);
  });
});

describe("assertListed", () => {
  const check = (listed: string[], howToAdd?: (name: string) => string) => () =>
    assertListed(join(root, "config.cjs"), "src/modules", listed, "gateway.modules", howToAdd);

  it("names the command for a folder that is in no list", () => {
    expect(check([], (name) => `run npm run new:module -- ${name}`)).toThrow(
      "src/modules/voice/ is in no list, run npm run new:module -- voice",
    );
  });

  it("names the list where there is no command, and reports a folder that is gone", () => {
    expect(check([])).toThrow('add it to "gateway.modules" in scripts/architecture.json');
    expect(check(["voice", "gone"])).toThrow("lists gone, but src/modules/gone/ is gone");
  });
});
