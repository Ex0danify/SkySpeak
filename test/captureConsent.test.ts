import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireConsent, type Prompt } from "../scripts/captures/licenseConsent.js";

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "consent-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const answering = (answer: string, interactive = true): Prompt => ({ interactive, ask: () => Promise.resolve(answer) });
const request = (prompt: Prompt, license = () => "the license text") => ({ server: "TS6", license, folder, prompt });

describe("server license consent", () => {
  it("goes on once a person types accept, with the license saved to read", async () => {
    await expect(requireConsent(request(answering(" Accept ")))).resolves.toBeUndefined();

    expect(readFileSync(join(folder, "ts6-server-license.txt"), "utf8")).toBe("the license text");
  });

  it.each(["", "y", "yes", "accepted"])("stops on the answer %j", async (answer) => {
    await expect(requireConsent(request(answering(answer)))).rejects.toThrow("License not accepted");
  });

  it("stops without fetching anything when nobody can answer", async () => {
    const license = vi.fn(() => "the license text");

    await expect(requireConsent(request(answering("accept", false), license))).rejects.toThrow("Run this in a terminal");
    expect(license).not.toHaveBeenCalled();
  });
});
