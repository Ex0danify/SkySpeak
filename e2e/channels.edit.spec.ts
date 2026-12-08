import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { channelGroup, channelHeading, join } from "./helpers";
import { channelLog } from "../test/support/fakeTsFiles";
import type { Gateway } from "../test/support/gateway";

// Adding, editing, renaming, moving and deleting channels from the tree, on the real gateway and the fake TeamSpeak
// server. `script.allowChannelEditing()` gives the session the channel rights of a server admin. The gateway is shared by
// a worker's tests, so what a browser creates is named "made-…" and removed after each test.

test.afterEach(({ gateway }) => {
  for (const [id, channel] of gateway.ts.channels) if (channel.name.includes("made-")) gateway.ts.channels.delete(id);
});

/** An entry of the menu: an item of the popup, a button of the sheet. */
function action(menu: Locator, name: string): Locator {
  return menu.getByRole("menuitem", { name, exact: true }).or(menu.getByRole("button", { name, exact: true }));
}

/** The channel's menu the way the viewport opens it, a right click on desktop and the row's options button on a phone. */
async function openChannelMenu(page: Page, channel: string, isMobile: boolean): Promise<Locator> {
  if (isMobile) await page.getByRole("button", { name: `Options for ${channel}`, exact: true }).click();
  else await channelHeading(page, channel).click({ button: "right" });
  const menu = page.getByRole(isMobile ? "dialog" : "menu").last();
  await expect(menu).toBeVisible();
  return menu;
}

const byName = (gateway: Gateway, name: string) => [...gateway.ts.channels.values()].find((channel) => channel.name === name);

/** The title of a toast. The live region for screen readers repeats it inside a longer text. */
const toast = (page: Page, title: string) => page.getByText(title, { exact: true });

/** The names of the server's channels that start with `prefix`, in sibling order. */
const order = (gateway: Gateway, prefix: string) =>
  [...gateway.ts.channels.values()].map((channel) => channel.name).filter((name) => name.startsWith(prefix));

/** What the fake server was asked to do to its channels by this session, in order. */
const asked = (gateway: Gateway, nickname: string) =>
  channelLog(gateway.ts.created.find((client) => client.options.nickname === nickname)!).map((entry) => entry.action);

test.describe("changing the channel tree", () => {
  test("offers nothing to change without the right", async ({ page, script, isMobile }) => {
    script.channel("ce-plain");
    await join(page, "ce-plain-self");
    await expect(page.getByRole("button", { name: "Add channel", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Options for ce-plain", exact: true })).toHaveCount(0);

    const heading = channelHeading(page, "ce-plain");
    if (isMobile) await heading.dispatchEvent("contextmenu");
    else await heading.click({ button: "right" });
    const menu = page.getByRole(isMobile ? "dialog" : "menu").last();
    await expect(action(menu, "Copy channel name")).toBeVisible();
    for (const name of ["Edit channel", "Rename", "Move", "Add subchannel", "Delete channel"]) {
      await expect(action(menu, name)).toHaveCount(0);
    }
  });

  test("adds a channel from the panel and a subchannel from the menu", async ({ page, gateway, script, isMobile }) => {
    script.allowChannelEditing();
    await join(page, "ce-add-self");

    await page.getByRole("button", { name: "Add channel", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add a channel" });
    // An empty name is asked for, not sent.
    await dialog.getByRole("button", { name: "Create channel" }).click();
    await expect(dialog.getByText("Enter a name")).toBeVisible();
    await dialog.getByLabel("Name", { exact: true }).fill("made-add");
    await dialog.getByRole("button", { name: "Create channel" }).click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Channel created")).toBeVisible();
    await expect(channelHeading(page, "made-add")).toBeVisible();

    const menu = await openChannelMenu(page, "made-add", isMobile);
    await action(menu, "Add subchannel").click();
    const sub = page.getByRole("dialog", { name: "Add a subchannel to made-add" });
    await sub.getByLabel("Name", { exact: true }).fill("made-add-below");
    await sub.getByRole("button", { name: "Create channel" }).click();
    await expect(channelHeading(page, "made-add-below")).toBeVisible();
    expect(byName(gateway, "made-add-below")?.parentId).toBe(byName(gateway, "made-add")?.id);
  });

  test("a new channel takes a name, a password and a place on a short form", async ({ page, gateway, script }) => {
    script.allowChannelEditing();
    await join(page, "ce-short-self");
    const add = page.getByRole("button", { name: "Add channel", exact: true });
    const dialog = page.getByRole("dialog", { name: "Add a channel" });

    await add.click();
    // The rest of the editor is one button away.
    await expect(dialog.getByRole("button", { name: "More options" })).toBeVisible();
    await expect(dialog.getByText("Audio", { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("switch", { name: "Permanent" })).toBeChecked();
    await dialog.getByLabel("Name", { exact: true }).fill("made-short-last");
    await dialog.getByLabel("Password", { exact: true }).fill("secret");
    await dialog.getByLabel("Name", { exact: true }).press("Enter");
    await expect(dialog).toBeHidden();
    await expect.poll(() => [...gateway.ts.channels.values()].at(-1)?.name).toBe("made-short-last");
    expect(byName(gateway, "made-short-last")?.password).toBe("secret");

    await add.click();
    await dialog.getByLabel("Name", { exact: true }).fill("made-short-first");
    await dialog.getByText("Top", { exact: true }).click();
    await dialog.getByRole("button", { name: "Create channel" }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => [...gateway.ts.channels.values()][0]?.name).toBe("made-short-first");
    await expect(page.locator("[data-channel-id]").first()).toContainText("made-short-first");
    await expect(page.locator("[data-channel-id]").last()).toContainText("made-short-last");
  });

  test("More options keeps what was typed and opens the whole editor", async ({ page, gateway, script }) => {
    script.allowChannelEditing();
    await join(page, "ce-more-self");
    await page.getByRole("button", { name: "Add channel", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add a channel" });
    await dialog.getByLabel("Name", { exact: true }).fill("made-more");
    await dialog.getByLabel("Password", { exact: true }).fill("secret");
    await dialog.getByRole("button", { name: "More options" }).click();

    const name = dialog.getByLabel("Name", { exact: true });
    await expect(name).toHaveValue("made-more");
    await expect(name).toBeFocused();
    await expect(dialog.getByRole("switch", { name: "Password" })).toBeChecked();
    await expect(dialog.getByLabel("Channel password")).toHaveValue("secret");
    await expect(dialog.getByText("Audio", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Create channel" }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => byName(gateway, "made-more")?.password).toBe("secret");
  });

  test("adds a spacer, which shows its text and takes no one in", async ({ page, gateway, script }) => {
    script.allowChannelEditing();
    await join(page, "ce-spacer-self");
    await page.getByRole("button", { name: "Add channel", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add a channel" });
    await dialog.getByRole("button", { name: "More options" }).click();
    await dialog.getByText("Spacer", { exact: true }).click();
    await dialog.getByLabel("Text", { exact: true }).fill("made-divider");
    await dialog.getByRole("button", { name: "Create channel" }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => order(gateway, "[").some((name) => /^\[cspacer\d+\]made-divider$/.test(name))).toBe(true);
    await expect(page.getByRole("separator", { name: "made-divider" })).toBeVisible();
    await expect(channelHeading(page, "made-divider")).toHaveCount(0);
  });

  test("renames a channel, and holds back a name a sibling has", async ({ page, gateway, script, isMobile }) => {
    script.channel("ce-ren-taken");
    const id = script.channel("ce-ren");
    script.allowChannelEditing();
    await join(page, "ce-ren-self");

    await action(await openChannelMenu(page, "ce-ren", isMobile), "Rename").click();
    const dialog = page.getByRole("dialog", { name: "Rename ce-ren" });
    const name = dialog.getByLabel("Name", { exact: true });
    await expect(name).toHaveValue("ce-ren");
    await name.fill("ce-ren-taken");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog.getByText("A channel with this name already exists here")).toBeVisible();
    expect(asked(gateway, "ce-ren-self")).toEqual([]);

    await name.fill("ce-ren-new");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expect(channelHeading(page, "ce-ren-new")).toBeVisible();
    expect(gateway.ts.channels.get(id)?.name).toBe("ce-ren-new");
  });

  test("edits a channel with its current settings loaded, here a password", async ({ page, gateway, script, isMobile }) => {
    const id = script.channel("ce-edit");
    script.allowChannelEditing();
    await join(page, "ce-edit-self");

    await action(await openChannelMenu(page, "ce-edit", isMobile), "Edit channel").click();
    const dialog = page.getByRole("dialog", { name: "Edit ce-edit" });
    await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("ce-edit");
    await dialog.getByRole("switch", { name: "Password" }).click();
    await dialog.getByLabel("Channel password").fill("secret");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Channel saved")).toBeVisible();
    expect(gateway.ts.channels.get(id)?.password).toBe("secret");
    expect(gateway.ts.channels.get(id)?.name).toBe("ce-edit");
  });

  test("moves a channel below another one with the dialog", async ({ page, gateway, script, isMobile }) => {
    const moved = script.channel("ce-move");
    const target = script.channel("ce-move-target");
    script.member("ce-move-inside", moved);
    script.allowChannelEditing();
    await join(page, "ce-move-self");

    await action(await openChannelMenu(page, "ce-move", isMobile), "Move").click();
    const dialog = page.getByRole("dialog", { name: "Move ce-move" });
    await expect(dialog.getByRole("combobox", { name: "Below" })).toHaveText("Top level");
    await dialog.getByRole("combobox", { name: "Below" }).click();
    // It cannot go below itself.
    await expect(page.getByRole("option", { name: "ce-move", exact: true })).toHaveCount(0);
    await page.getByRole("option", { name: "ce-move-target", exact: true }).click();
    await expect(dialog.getByRole("combobox", { name: "Position" })).toHaveText("First");
    await dialog.getByRole("button", { name: "Move channel" }).click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Channel moved")).toBeVisible();
    expect(gateway.ts.channels.get(moved)?.parentId).toBe(target);
    // Whoever was inside went along.
    await expect(channelGroup(page, "ce-move").getByText("ce-move-inside")).toBeVisible();
  });

  test("changes the place among siblings with the dialog", async ({ page, gateway, script, isMobile }) => {
    script.channel("ce-sort-a");
    script.channel("ce-sort-b");
    script.channel("ce-sort-c");
    script.allowChannelEditing();
    await join(page, "ce-sort-self");

    await action(await openChannelMenu(page, "ce-sort-a", isMobile), "Move").click();
    const dialog = page.getByRole("dialog", { name: "Move ce-sort-a" });
    await dialog.getByRole("combobox", { name: "Position" }).click();
    await page.getByRole("option", { name: "After ce-sort-c", exact: true }).click();
    await dialog.getByRole("button", { name: "Move channel" }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => order(gateway, "ce-sort-")).toEqual(["ce-sort-b", "ce-sort-c", "ce-sort-a"]);
    expect(asked(gateway, "ce-sort-self")).toEqual(["reorder"]);
    await expect(page.locator("[data-channel-id]").filter({ hasText: /^ce-sort-/ })).toHaveText(["ce-sort-b", "ce-sort-c", "ce-sort-a"]);
  });

  test("drags a channel onto another to put it below, without joining either", async ({ page, gateway, script, isMobile }) => {
    test.skip(isMobile, "a finger scrolls the list, the phone has the move dialog");
    const dragged = script.channel("ce-drag");
    const target = script.channel("ce-drag-target");
    script.allowChannelEditing();
    await join(page, "ce-drag-self");

    const from = (await channelHeading(page, "ce-drag").boundingBox())!;
    const to = (await channelHeading(page, "ce-drag-target").boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();

    await expect.poll(() => gateway.ts.channels.get(dragged)?.parentId).toBe(target);
    await expect(toast(page, "Channel moved")).toBeVisible();
    await expect(channelGroup(page, "Lobby").getByText("ce-drag-self (You)")).toBeVisible();
  });

  test("drags a channel to the edge of another to change the order, and Escape lets go", async ({ page, gateway, script, isMobile }) => {
    test.skip(isMobile, "a finger scrolls the list, the phone has the move dialog");
    script.channel("ce-edge-a");
    script.channel("ce-edge-b");
    script.channel("ce-edge-c");
    script.allowChannelEditing();
    await join(page, "ce-edge-self");

    const dragToTopOf = async (channel: string, onto: string, letGo: () => Promise<void>) => {
      const from = (await channelHeading(page, channel).boundingBox())!;
      const to = (await channelHeading(page, onto).boundingBox())!;
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 8 });
      await letGo();
    };

    await dragToTopOf("ce-edge-c", "ce-edge-a", async () => {
      await page.keyboard.press("Escape");
      await page.mouse.up();
    });
    expect(asked(gateway, "ce-edge-self")).toEqual([]);

    await dragToTopOf("ce-edge-c", "ce-edge-a", () => page.mouse.up());
    await expect.poll(() => order(gateway, "ce-edge-")).toEqual(["ce-edge-c", "ce-edge-a", "ce-edge-b"]);
    expect(asked(gateway, "ce-edge-self")).toEqual(["reorder"]);
    await expect(channelGroup(page, "Lobby").getByText("ce-edge-self (You)")).toBeVisible();
  });

  test("deletes a channel only after a confirmation that says what goes with it", async ({ page, gateway, script, isMobile }) => {
    const id = script.channel("ce-del");
    const below = script.channel("ce-del-below");
    gateway.ts.channels.get(below)!.parentId = id;
    script.member("ce-del-inside", below);
    script.allowChannelEditing();
    await join(page, "ce-del-self");

    await action(await openChannelMenu(page, "ce-del", isMobile), "Delete channel").click();
    const confirm = page.getByRole("dialog", { name: "Delete ce-del?" }).or(page.getByRole("alertdialog", { name: "Delete ce-del?" }));
    await expect(confirm).toContainText(
      "This cannot be undone. Its subchannel is deleted with it. The person inside is moved to the default channel.",
    );
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toBeHidden();
    expect(gateway.ts.channels.has(id)).toBe(true);

    await action(await openChannelMenu(page, "ce-del", isMobile), "Delete channel").click();
    await confirm.getByRole("button", { name: "Delete channel" }).click();
    await expect(toast(page, "Channel deleted")).toBeVisible();
    await expect(channelHeading(page, "ce-del")).toHaveCount(0);
    await expect(channelHeading(page, "ce-del-below")).toHaveCount(0);
    await expect(channelGroup(page, "Lobby").getByText("ce-del-inside")).toBeVisible();
    expect(gateway.ts.channels.has(id) || gateway.ts.channels.has(below)).toBe(false);
  });

  test("keeps the default channel from being deleted", async ({ page, script, isMobile }) => {
    script.allowChannelEditing();
    await join(page, "ce-default-self");
    const menu = await openChannelMenu(page, "Lobby", isMobile);
    await expect(action(menu, "Rename")).toBeVisible();
    await expect(action(menu, "Delete channel")).toHaveCount(0);
  });
});
