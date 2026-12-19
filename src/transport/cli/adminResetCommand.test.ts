import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GatewayDatabase } from "../../infra/persistence/database.js";
import { hashAdminPassword, verifyAdminPassword } from "../../infra/security/adminPassword.js";
import { runAdminResetCommand } from "./adminResetCommand.js";

let dir = "";

const openDatabase = (file: string) => new GatewayDatabase(file);

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "skyspeak-reset-"));
  const database = new GatewayDatabase(join(dir, "gateway.db"), { synchronous: "off" });
  database.initializeAdmin(await hashAdminPassword("the password nobody remembers", { username: "ops" }), {
    siteName: "",
    welcomeTexts: {},
    accessMode: "open",
    webRtcEnabled: false,
    webRtcUdpStart: 40000,
    webRtcUdpEnd: 40099,
  });
  database.close();
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function run(args: string[], stdinText: string) {
  const out: string[] = [];
  const err: string[] = [];
  const stdin = new PassThrough();
  stdin.end(stdinText);
  const streams = {
    stdin,
    stdout: { write: (text: string) => out.push(text) },
    stderr: { write: (text: string) => err.push(text) },
  } as never;
  return runAdminResetCommand(args, dir, openDatabase, streams).then((code) => ({ code, out: out.join(""), err: err.join("") }));
}

/** A terminal session: each prompt is answered as soon as it is written, the way someone typing would. */
function runInTerminal(answers: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const stdin = Object.assign(new PassThrough(), { isTTY: true });
  const remaining = [...answers];
  const streams = {
    stdin,
    stdout: {
      write: (text: string) => {
        out.push(text);
        if (text.endsWith(": ")) stdin.write(`${remaining.shift() ?? ""}\n`);
      },
    },
    stderr: { write: (text: string) => err.push(text) },
  } as never;
  return runAdminResetCommand([], dir, openDatabase, streams).then((code) => ({ code, out: out.join(""), err: err.join("") }));
}

async function credential() {
  const database = new GatewayDatabase(join(dir, "gateway.db"));
  try {
    return database.getAdminCredential()!;
  } finally {
    database.close();
  }
}

describe("runAdminResetCommand", () => {
  it("reads the new password from piped stdin and resets the account", async () => {
    const result = await run([], "a fresh recovery password\nignored second line\n");
    expect(result.code).toBe(0);
    expect(result.out).toContain('Administrator "ops" reset');
    expect(result.out).not.toContain("a fresh recovery password");
    const stored = await credential();
    expect(await verifyAdminPassword("a fresh recovery password", stored)).toBe(true);
    expect(stored).toMatchObject({ username: "ops", mustChangePassword: true });
  });

  it("changes the username with --username", async () => {
    const result = await run(["--username", "root"], "a fresh recovery password\n");
    expect(result.code).toBe(0);
    expect((await credential()).username).toBe("root");
  });

  it("rejects a weak password with a message and leaves the account alone", async () => {
    const result = await run([], "short\n");
    expect(result.code).toBe(1);
    expect(result.err).toMatch(/at least 12 characters/);
    expect(await verifyAdminPassword("the password nobody remembers", await credential())).toBe(true);
  });

  it("rejects empty input", async () => {
    expect((await run([], "")).code).toBe(1);
  });

  it("explains itself on unknown arguments and on --help", async () => {
    expect(await run(["--password", "x"], "")).toMatchObject({ code: 2, err: expect.stringContaining("Usage:") });
    expect(await run(["--help"], "")).toMatchObject({ code: 0, out: expect.stringContaining("Usage:") });
  });

  it("asks for the password twice on a terminal and never echoes it", async () => {
    const result = await runInTerminal(["a fresh recovery password", "a fresh recovery password"]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("New administrator password: ");
    expect(result.out).toContain("Repeat the password: ");
    expect(result.out).not.toContain("a fresh recovery password");
    expect(await verifyAdminPassword("a fresh recovery password", await credential())).toBe(true);
  });

  it("stops when the two answers on a terminal differ and leaves the account alone", async () => {
    const result = await runInTerminal(["a fresh recovery password", "another fresh password"]);
    expect(result.code).toBe(1);
    expect(result.err).toContain("The passwords do not match.");
    expect(await verifyAdminPassword("the password nobody remembers", await credential())).toBe(true);
  });

  it("says only that the reset failed when something unexpected breaks, and logs the cause", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    writeFileSync(join(dir, "gateway.db"), "this is not a database");
    const result = await run([], "a fresh recovery password\n");
    expect(result.code).toBe(1);
    expect(result.err).toBe("Reset failed.\n");
    expect(log).toHaveBeenCalledOnce();
  });

  it("names the data directory when there is no database", async () => {
    rmSync(join(dir, "gateway.db"));
    const result = await run([], "a fresh recovery password\n");
    expect(result.code).toBe(1);
    expect(result.err).toContain("SKYSPEAK_DATA_DIR");
  });
});
