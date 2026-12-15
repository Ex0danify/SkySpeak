import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { idOf, join, message, openChat } from "./support";

// What the chat panel says about people coming and going: the notices between the messages and the event log popover. Real
// gateway, fake TeamSpeak server, with scripted members (`script`).

test.describe("channel notices", () => {
  const log = (page: Page): Locator => page.getByRole("log");

  test("who joins, leaves or moves in your channel shows up between the messages, other channels stay out", async ({
    page,
    script,
    gateway,
  }) => {
    await join(page, "notice-self");
    await openChat(page);
    const roomA = [...gateway.ts.channels.values()].find((channel) => channel.name === "Room A")!.id;
    const lobby = [...gateway.ts.channels.values()].find((channel) => channel.name === "Lobby")!.id;

    // Somewhere else: nothing here.
    const far = script.member("notice-far", roomA);
    await expect(page.getByRole("tab", { name: "Lobby" })).toBeVisible();
    far.say("channel", "unrelated");
    const visitor = script.member("notice-visitor");
    await expect(log(page)).toContainText("notice-visitor joined the server");
    await expect(log(page)).not.toContainText("notice-far");

    visitor.say("channel", "hello from the lobby");
    await expect(message(page, "notice-visitor", "hello from the lobby")).toBeVisible();

    visitor.moveTo(roomA);
    await expect(log(page)).toContainText("notice-visitor moved to Room A");
    far.moveTo(lobby);
    await expect(log(page)).toContainText("notice-far joined this channel");
  });

  test("your own move is announced in the channel you land in, and the old notices stay behind", async ({ page, script, gateway }) => {
    await join(page, "notice-mover");
    await openChat(page);
    const visitor = script.member("notice-old");
    await expect(log(page)).toContainText("notice-old joined the server");
    visitor.leave();
    await expect(log(page)).toContainText("notice-old left the server");

    const roomB = [...gateway.ts.channels.values()].find((channel) => channel.name === "Room B")!.id;
    gateway.ts.moveMember(idOf(gateway, "notice-mover"), roomB);
    await expect(log(page)).toContainText("You moved to Room B");
    await expect(log(page)).not.toContainText("notice-old");
  });
});

test.describe("event log", () => {
  /** The entries of the log in the popover of the bell in the header. */
  const entries = (page: Page): Locator => page.getByRole("listitem").filter({ has: page.locator("time") });
  const openLog = async (page: Page): Promise<void> => {
    await openChat(page);
    await page.getByRole("button", { name: /^Event log/ }).click();
  };

  test("starts with the connection and lists members coming and going", async ({ page, script }) => {
    await join(page, "evt-self");
    await openLog(page);
    await expect(entries(page)).toHaveCount(1);
    await expect(page.getByText("1 events")).toBeVisible();

    const visitor = script.member("evt-visitor");
    await expect(entries(page).filter({ hasText: "evt-visitor" })).toHaveCount(1);
    visitor.leave();
    await expect(entries(page).filter({ hasText: "evt-visitor" })).toHaveCount(2);
    await expect(entries(page)).toHaveCount(3);
    await expect(page.getByText("3 events")).toBeVisible();
  });

  // The gateway sends the kind and the nickname and the client builds the sentence itself with t() in the page's language.
  test("the entries follow the language of the page", async ({ page, script }) => {
    await join(page, "evt-en-self");
    await openLog(page);
    await expect(entries(page)).toHaveCount(1);
    await expect(entries(page).first()).toContainText("Connected to the server");

    const visitor = script.member("evt-en-visitor");
    await expect(entries(page).filter({ hasText: "evt-en-visitor joined the server" })).toHaveCount(1);
    visitor.leave();
    await expect(entries(page).filter({ hasText: "evt-en-visitor left the server" })).toHaveCount(1);
  });

  test("a member who changes channel is announced too, with a translated sentence", async ({ page, script, gateway }) => {
    const visitor = script.member("evt-en-mover");
    await join(page, "evt-en-mover-self");
    await openLog(page);
    const roomB = [...gateway.ts.channels.values()].find((channel) => channel.name === "Room B")!.id;
    visitor.moveTo(roomB);
    await expect(entries(page).filter({ hasText: "evt-en-mover moved to another channel" })).toHaveCount(1);
  });
});
