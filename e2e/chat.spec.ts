import { expect, test } from "./fixtures";
import {
  chatTab,
  composer,
  expectComposerText,
  join,
  message,
  openChat,
  overflowScan,
  pasteIntoComposer,
  poll,
  sendButton,
  sentBy,
} from "./support";

// The channel and server tabs of the chat panel. Real gateway, fake TeamSpeak server. A message another person sends comes from
// a scripted member (`script`); what the browser sends is read from the fake client's record of it.

test.describe("channel chat", () => {
  test("a message you send shows as yours, empties the box and reaches the channel", async ({ page, gateway }) => {
    await join(page, "chat-send-self");
    await openChat(page);
    await expect(page.getByText("This is the beginning of the chat")).toBeVisible();

    await composer(page).fill("hello channel");
    await composer(page).press("Enter");
    await expect(message(page, "You", "hello channel")).toBeVisible();
    await expectComposerText(composer(page), "");
    await expect(page.getByText("This is the beginning of the chat")).toBeHidden();
    const sent = await poll(
      () => sentBy(gateway, "chat-send-self"),
      (messages) => messages.length > 0,
    );
    expect(sent).toEqual([expect.objectContaining({ scope: "channel", message: "hello channel" })]);
  });

  test("Send waits for text, ignores spaces around it, and the box stops at 8192 characters", async ({ page, gateway }) => {
    await join(page, "chat-limit-self");
    await openChat(page);
    await expect(sendButton(page)).toBeDisabled();
    await composer(page).fill("   ");
    await expect(sendButton(page)).toBeDisabled();

    await composer(page).fill("  padded  ");
    await expect(sendButton(page)).toBeEnabled();
    await sendButton(page).click();
    await expect(message(page, "You", "padded")).toBeVisible();
    const sent = await poll(
      () => sentBy(gateway, "chat-limit-self"),
      (messages) => messages.length > 0,
    );
    expect(sent[0].message).toBe("padded");

    await composer(page).fill("x".repeat(9000));
    await expectComposerText(composer(page), "x".repeat(8192));
  });

  test("a message from someone in your channel shows with their name", async ({ page, script }) => {
    const other = script.member("chat-in-other");
    await join(page, "chat-in-self");
    await openChat(page);
    other.say("channel", "hi from the channel");
    await expect(message(page, "chat-in-other", "hi from the channel")).toBeVisible();
    await expect(page.getByText("This is the beginning of the chat")).toBeHidden();
  });

  test("a long link without spaces stays inside the panel", async ({ page, script }) => {
    const other = script.member("chat-link-other");
    await join(page, "chat-link-self");
    await openChat(page);
    const link = `https://example.com/${"a".repeat(300)}`;
    other.say("channel", link);
    const shown = message(page, "chat-link-other", "https://example.com/");
    await expect(shown).toBeVisible();
    expect(await overflowScan(page)).toEqual({ clipped: [], pageScrolls: false });
    // The bubble holds the whole link, it wraps and is not cut.
    const box = await shown.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });

  test("your own long text that cannot break stays inside the panel, in its bubble", async ({ page }) => {
    await join(page, "chat-own-wide");
    await openChat(page);
    const cases = {
      word: "a".repeat(400),
      link: `https://example.com/${"path/segment/".repeat(30)}`,
      inlineCode: `\`${"x".repeat(200)}\``,
      codeBlock: `\`\`\`\n${"const veryLongName = someFunction(argumentOne, argumentTwo, argumentThree);\n".repeat(3)}\`\`\``,
      table: `| Name | Role | Description | Notes |\n| --- | --- | --- | --- |\n${"| Alice Anderson | Administrator | Manages the whole server | long cell |\n".repeat(3)}`,
    };
    for (const text of Object.values(cases)) {
      await pasteIntoComposer(composer(page), text);
      await composer(page).press("Enter");
    }
    await expect(page.getByRole("article").locator("div.rounded-lg")).toHaveCount(Object.keys(cases).length);

    // Right-aligned bubbles take the width of their text, which a word that cannot break once stretched far past the screen.
    const width = page.viewportSize()!.width;
    const bubbles = await page
      .getByRole("article")
      .locator("div.rounded-lg")
      .evaluateAll((all) =>
        all.map((bubble) => {
          const { left, right } = bubble.getBoundingClientRect();
          return { left: Math.round(left), right: Math.round(right) };
        }),
      );
    for (const bubble of bubbles) {
      expect(bubble.left).toBeGreaterThanOrEqual(0);
      expect(bubble.right).toBeLessThanOrEqual(width);
    }
    expect(await overflowScan(page)).toEqual({ clipped: [], pageScrolls: false });
  });

  test("the list scrolls to the newest message", async ({ page, script }) => {
    const other = script.member("chat-scroll-other");
    await join(page, "chat-scroll-self");
    await openChat(page);
    for (let i = 1; i <= 30; i++) other.say("channel", `scroll line ${i}`);
    await expect(page.getByText("scroll line 30", { exact: true })).toBeInViewport();
    await expect(page.getByText("scroll line 1", { exact: true })).not.toBeInViewport();
    // The page itself never scrolls, only the list does.
    expect(await overflowScan(page)).toEqual({ clipped: [], pageScrolls: false });
  });

  test("a reader who scrolled up stays there and gets a way back to the latest message", async ({ page, script }) => {
    const other = script.member("chat-up-other");
    await join(page, "chat-up-self");
    await openChat(page);
    for (let i = 1; i <= 30; i++) other.say("channel", `up line ${i}`);
    await expect(page.getByText("up line 30", { exact: true })).toBeInViewport();
    const jump = page.getByRole("button", { name: "Jump to latest" });
    await expect(jump).toHaveCount(0);

    await page.getByText("up line 1", { exact: true }).scrollIntoViewIfNeeded();
    await expect(jump).toBeVisible();
    other.say("channel", "up line 31");
    await expect(page.getByText("up line 31", { exact: true })).not.toBeInViewport();

    await jump.click();
    await expect(page.getByText("up line 31", { exact: true })).toBeInViewport();
    await expect(jump).toHaveCount(0);
  });

  test("consecutive messages from one person share one header, and the list is a live log", async ({ page, script }) => {
    const other = script.member("chat-group-other");
    await join(page, "chat-group-self");
    await openChat(page);
    other.say("channel", "first of two");
    other.say("channel", "second of two");
    const group = message(page, "chat-group-other", "second of two");
    await expect(group).toContainText("first of two");
    await expect(page.getByRole("article")).toHaveCount(1);
    await expect(group.getByText("chat-group-other", { exact: true })).toHaveCount(1);
    await expect(page.getByRole("log")).toHaveAttribute("aria-live", "polite");
  });
});

test.describe("server chat", () => {
  test("has its own tab: what you send goes to the server, what arrives there stays out of the channel", async ({
    page,
    gateway,
    script,
  }) => {
    const other = script.member("srv-other");
    await join(page, "srv-self");
    await openChat(page);
    await chatTab(page, "Server").click();
    await expect(page.getByText("This is the beginning of the chat")).toBeVisible();

    await composer(page).fill("to the whole server");
    await sendButton(page).click();
    await expect(message(page, "You", "to the whole server")).toBeVisible();
    other.say("server", "server announcement");
    await expect(message(page, "srv-other", "server announcement")).toBeVisible();
    const sent = await poll(
      () => sentBy(gateway, "srv-self"),
      (messages) => messages.length > 0,
    );
    expect(sent).toEqual([expect.objectContaining({ scope: "server", message: "to the whole server" })]);

    await chatTab(page, "Lobby").click();
    await expect(message(page, "You", "to the whole server")).toBeHidden();
    await expect(message(page, "srv-other", "server announcement")).toBeHidden();
  });
});
