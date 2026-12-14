import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";

export interface Prompt {
  /** False when nobody can type an answer, as in CI or a piped run. */
  interactive: boolean;
  ask(question: string): Promise<string>;
}

export const terminal: Prompt = {
  interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  async ask(question) {
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await input.question(question);
    } finally {
      input.close();
    }
  },
};

export interface ConsentRequest {
  server: string;
  /** Read only once somebody is there to see it, because it may download the server. */
  license: () => string;
  /** Where the license text is saved for reading. */
  folder: string;
  prompt: Prompt;
}

/** Resolves only when a person typed `accept` after being shown where the server's license is. */
export async function requireConsent({ server, license, folder, prompt }: ConsentRequest): Promise<void> {
  if (!prompt.interactive)
    throw new Error(`Starting a ${server} server needs you to accept its license. Run this in a terminal. Nothing was started.`);
  const file = join(folder, `${server.toLowerCase()}-server-license.txt`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, license());
  const answer = await prompt.ask(
    [
      "",
      `The ${server} server has its own license. Read it before you go on:`,
      `  ${file}`,
      "",
      "Type accept to accept it and start the server, anything else stops: ",
    ].join("\n"),
  );
  if (answer.trim().toLowerCase() !== "accept") throw new Error("License not accepted. Nothing was started.");
}
