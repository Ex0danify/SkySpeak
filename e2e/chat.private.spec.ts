import type { Page } from "@playwright/test";
import { expect, type Script, test } from "./fixtures";
import { chatTab, composer, idOf, join, message, openChat, openMemberMenu, poll, sendButton, sentBy } from "./support";

// Private conversations: opened from the member menu or by a message from someone, each with a tab of its own. Real gateway,
// fake TeamSpeak server, with scripted members (`script`).

test.describe("private chat", () => {
  test("the member menu opens a private chat, and what you send goes to that person only", async ({ page, gateway, script, isMobile }) => {
    const other = script.member("pm-other");
    await join(page, "pm-self");
    await (await openMemberMenu(page, "pm-other")).getByText("Private message", { exact: true }).click();
    // On a phone the menu also switches to the chat tab. A conversation gets its tab with its first message.
    if (!isMobile) await openChat(page);
    await expect(page.getByText("This is the beginning of the private chat")).toBeVisible();

    await composer(page).fill("just between us");
    await sendButton(page).click();
    await expect(message(page, "You", "just between us")).toBeVisible();
    await expect(chatTab(page, "pm-other")).toBeVisible();
    await expect(page.getByRole("heading", { name: "pm-other" })).toBeVisible();
    const sent = await poll(
      () => sentBy(gateway, "pm-self"),
      (messages) => messages.length > 0,
    );
    expect(sent).toEqual([expect.objectContaining({ scope: "private", message: "just between us", targetId: BigInt(other.id) })]);

    await chatTab(page, "Lobby").click();
    await expect(message(page, "You", "just between us")).toBeHidden();
  });

  test("when the person leaves, the tab keeps their name, the chat says so and cannot be written to", async ({
    page,
    script,
    isMobile,
  }) => {
    const other = script.member("pm-gone-other");
    await join(page, "pm-gone-self");
    await (await openMemberMenu(page, "pm-gone-other")).getByText("Private message", { exact: true }).click();
    if (!isMobile) await openChat(page);
    await composer(page).fill("are you there");
    await sendButton(page).click();
    await expect(message(page, "You", "are you there")).toBeVisible();
    await expect(chatTab(page, "pm-gone-other")).toBeVisible();

    other.leave();
    await expect(page.getByRole("status").filter({ hasText: "pm-gone-other is not on the server" })).toBeVisible();
    await expect(chatTab(page, "pm-gone-other")).toBeVisible();
    await expect(chatTab(page, "pm-gone-self")).toHaveCount(0);
    await expect(composer(page)).toBeDisabled();
  });

  // A private chat that was just opened has no message yet, and the title is taken from the member list.
  async function openEmptyPrivateChat(page: Page, script: Script, isMobile: boolean, nickname: string) {
    script.member(`${nickname}-other`);
    await join(page, nickname);
    await (await openMemberMenu(page, `${nickname}-other`)).getByText("Private message", { exact: true }).click();
    if (!isMobile) await openChat(page);
    await expect(page.getByText("This is the beginning of the private chat")).toBeVisible();
  }

  test("a private chat is titled with the person from the moment it opens, with a tab of its own", async ({ page, script, isMobile }) => {
    await openEmptyPrivateChat(page, script, isMobile, "pm-title-marker");
    await expect(page.getByRole("heading", { name: "pm-title-marker-other" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Private message" })).toBeHidden();
    await expect(chatTab(page, "pm-title-marker-other")).toBeVisible();
  });

  test("a private message from someone opens a tab of its own, apart from the channel", async ({ page, gateway, script }) => {
    const other = script.member("pm-in-other");
    await join(page, "pm-in-self");
    await openChat(page);
    other.say("private", "psst", BigInt(idOf(gateway, "pm-in-self")));

    // The tab says there is something new in it, and stops saying so once it is open.
    await expect(chatTab(page, /^pm-in-other\s+Unread messages$/)).toBeVisible();
    await expect(message(page, "pm-in-other", "psst")).toBeHidden();
    await chatTab(page, /^pm-in-other/).click();
    await expect(message(page, "pm-in-other", "psst")).toBeVisible();
    await expect(chatTab(page, "pm-in-other")).toBeVisible();
    await chatTab(page, "Lobby").click();
    await expect(message(page, "pm-in-other", "psst")).toBeHidden();
  });
});
