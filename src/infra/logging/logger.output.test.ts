import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger, RotatingFileStream } from "./logger.js";

const MAX_LOG_BYTES = 10 * 1024 * 1024;
const dirs: string[] = [];
const streams: RotatingFileStream[] = [];

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const stream of streams.splice(0)) stream.destroy();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function logDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "skyspeak-log-"));
  dirs.push(dir);
  return dir;
}

function open(path: string): RotatingFileStream {
  const stream = new RotatingFileStream(path);
  streams.push(stream);
  return stream;
}

function write(stream: RotatingFileStream, text: string): Promise<Error | null | undefined> {
  return new Promise((resolve) => {
    stream.once("error", () => undefined);
    stream.write(text, (error) => resolve(error));
  });
}

describe("createLogger with a log directory", () => {
  it("writes every level to gateway.log, with and without fields, and keeps bindings on a child", async () => {
    const dir = join(logDir(), "nested");
    const logger = createLogger(dir);
    logger.debug("plain debug");
    logger.info({ room: 1 }, "with fields");
    logger.warn("plain warn");
    logger.child({ session: "abc" }).error({ code: 7 }, "from a child");
    const path = join(dir, "gateway.log");
    await vi.waitFor(() => expect(readFileSync(path, "utf8").split("\n").filter(Boolean)).toHaveLength(4));
    const lines = readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((text) => JSON.parse(text) as Record<string, unknown>);
    expect(lines.map((entry) => entry.msg)).toEqual(["plain debug", "with fields", "plain warn", "from a child"]);
    expect(lines[1]).toMatchObject({ room: 1 });
    expect(lines[3]).toMatchObject({ session: "abc", code: 7 });
  });

  it("writes an error under err with its class and stack, and a plain value as it is", async () => {
    const dir = logDir();
    const logger = createLogger(dir);
    logger.error({ err: new RangeError("out of range") }, "from an error");
    logger.error({ err: "plain text" }, "from a string");
    const path = join(dir, "gateway.log");
    await vi.waitFor(() => expect(readFileSync(path, "utf8").split("\n").filter(Boolean)).toHaveLength(2));
    const [fromError, fromString] = readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((text) => JSON.parse(text) as { err: unknown });
    expect(fromError?.err).toMatchObject({ type: "RangeError", message: "out of range", stack: expect.stringContaining("RangeError") });
    expect(fromString?.err).toBe("plain text");
  });

  it("redacts passwords, tokens and identities", async () => {
    const dir = logDir();
    createLogger(dir).info({ password: "hunter2", user: { token: "t0k3n", identity: "secret" } }, "login");
    const path = join(dir, "gateway.log");
    await vi.waitFor(() => expect(readFileSync(path, "utf8")).toContain("login"));
    const text = readFileSync(path, "utf8");
    expect(text).not.toMatch(/hunter2|t0k3n|secret/);
    expect(text).toContain("[Redacted]");
  });

  it("trims the log after the retention is set", async () => {
    const dir = logDir();
    const old = join(dir, "gateway.log.1");
    writeFileSync(old, "x\n");
    const time = new Date(Date.now() - 20 * 86_400_000);
    utimesSync(old, time, time);
    createLogger(dir).setLogRetentionDays(10);
    expect(existsSync(old)).toBe(false);
  });
});

describe("RotatingFileStream size limit", () => {
  it("rotates an oversized file when it opens and shifts the older ones along", () => {
    const path = join(logDir(), "gateway.log");
    writeFileSync(path, Buffer.alloc(MAX_LOG_BYTES));
    writeFileSync(`${path}.1`, "one");
    writeFileSync(`${path}.2`, "two");
    open(path);
    expect(existsSync(path)).toBe(false);
    expect(readFileSync(`${path}.2`, "utf8")).toBe("one");
    expect(readFileSync(`${path}.3`, "utf8")).toBe("two");
    expect(readFileSync(`${path}.1`).length).toBe(MAX_LOG_BYTES);
  });

  it("rotates when the next line would not fit, then writes it into a fresh file", async () => {
    const path = join(logDir(), "gateway.log");
    writeFileSync(path, Buffer.alloc(MAX_LOG_BYTES - 4));
    const stream = open(path);
    expect(await write(stream, "new line\n")).toBeFalsy();
    expect(readFileSync(path, "utf8")).toBe("new line\n");
    expect(readFileSync(`${path}.1`).length).toBe(MAX_LOG_BYTES - 4);
  });

  it("appends successive lines to the same file", async () => {
    const path = join(logDir(), "gateway.log");
    const stream = open(path);
    expect(await write(stream, "first\n")).toBeFalsy();
    expect(await write(stream, "second\n")).toBeFalsy();
    expect(readFileSync(path, "utf8")).toBe("first\nsecond\n");
  });
});

describe("RotatingFileStream failures", () => {
  it("hands a failed append to the writer", async () => {
    const stream = open(join(logDir(), "missing", "gateway.log"));
    expect(await write(stream, "lost\n")).toBeInstanceOf(Error);
  });

  it("hands a failed rotation to the writer", async () => {
    const dir = logDir();
    const path = join(dir, "gateway.log");
    writeFileSync(path, Buffer.alloc(MAX_LOG_BYTES - 1));
    writeFileSync(`${path}.2`, "two");
    const blocker = `${path}.3`;
    mkdirSync(blocker);
    writeFileSync(join(blocker, "keep"), "x");
    const stream = open(path);
    expect(await write(stream, "two bytes\n")).toBeInstanceOf(Error);
  });

  it("keeps going when a rotated file cannot be removed", () => {
    const path = join(logDir(), "gateway.log");
    const stuck = `${path}.1`;
    mkdirSync(stuck);
    writeFileSync(join(stuck, "keep"), "x");
    const time = new Date(Date.now() - 20 * 86_400_000);
    utimesSync(stuck, time, time);
    expect(() => open(path).setRetentionDays(10)).not.toThrow();
    expect(existsSync(stuck)).toBe(true);
  });

  it("takes a file whose first time cannot be parsed as written when it was last touched", () => {
    const path = join(logDir(), "gateway.log");
    writeFileSync(path, '{"time":"garbage","msg":"x"}\n');
    const time = new Date(Date.now() - 8 * 86_400_000);
    utimesSync(path, time, time);
    open(path).setRetentionDays(10);
    expect(existsSync(path)).toBe(false);
  });
});
