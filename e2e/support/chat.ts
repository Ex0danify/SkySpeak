import type { Locator, Page } from "@playwright/test";
import type { Gateway } from "../../test/support/gateway";

// Finders for the chat panel of the connected view, shared by the chat specs.

/** The chat is the whole right side on desktop and one of four tabs on a phone. */
export async function openChat(page: Page): Promise<void> {
  const tab = page.getByRole("tab", { name: "Chat" });
  if (await tab.isVisible()) await tab.click();
}

/** One tab of the chat panel (channel, server or a private conversation). */
export const chatTab = (page: Page, name: string | RegExp): Locator => page.getByRole("tab", { name, exact: typeof name === "string" });

/** One message: its sender, and the text. Nothing else in the page is an article with both. */
export const message = (page: Page, sender: string, text: string | RegExp): Locator =>
  page
    .getByRole("article")
    .filter({ has: page.getByText(sender, { exact: true }) })
    .filter({ hasText: text });

export const composer = (page: Page): Locator => page.getByRole("textbox", { name: "Send" });
export const sendButton = (page: Page): Locator => page.getByRole("button", { name: "Send", exact: true });

/** What the browser has sent to TeamSpeak so far. */
export function sentBy(gateway: Gateway, nickname: string) {
  return gateway.ts.created.find((client) => client.options.nickname === nickname)!.sentMessages;
}

export function idOf(gateway: Gateway, nickname: string): number {
  return [...gateway.ts.members.values()].find((member) => member.nickname === nickname)!.id;
}
