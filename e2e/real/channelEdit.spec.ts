import type { Locator, Page } from "@playwright/test";
import { channelGroup, poll } from "../helpers";
import { expect, test } from "./fixtures";
import { GUEST_IDENTITY } from "./identities";
import type { WebQuery } from "./server";
import { channelIdOf, clientIdOf, menuAction } from "./ui";

// Changing the channel tree through the real server: what an administrator (identity 0) creates, edits, moves and deletes
// from the tree is read back over ServerQuery, and a guest gets what the server gives a guest. Every channel of this spec
// carries MADE in its name and is removed after the test, whoever made it.

const MADE = "ce-made";
let made = 0;
const fresh = (label: string) => `${MADE}-${label}-${Date.now() % 100_000}-${++made}`;

test.afterEach(async ({ query }) => {
  for (const row of await query.call("channellist")) {
    // A subchannel is gone with its parent, so a second delete may find nothing.
    if (row.channel_name.includes(MADE)) await query.call("channeldelete", { cid: row.cid, force: 1 }).catch(() => undefined);
  }
});

/** The server's row of a channel by name, `undefined` when there is none. */
const serverRow = async (query: WebQuery, name: string) => (await query.call("channellist")).find((row) => row.channel_name === name);

async function awaitRow(query: WebQuery, name: string): Promise<Record<string, string>> {
  const row = await poll(
    () => serverRow(query, name),
    (found) => found !== undefined,
    { message: `the server to list the channel "${name}"` },
  );
  return row!;
}

const details = async (query: WebQuery, cid: string) => (await query.call("channelinfo", { cid }))[0]!;

/** The server's default channel, where a person lands without a target and whoever loses their channel is sent. */
async function defaultChannel(query: WebQuery): Promise<Record<string, string>> {
  for (const row of await query.call("channellist")) {
    if ((await details(query, row.cid)).channel_flag_default === "1") return row;
  }
  throw new Error("the server lists no default channel");
}

/** The row of a channel in the tree, whatever count or lock it shows. */
const treeRow = (page: Page, name: string): Locator => page.locator("[data-channel-id]").filter({ hasText: name });

async function openMenu(page: Page, name: string): Promise<Locator> {
  await treeRow(page, name).click({ button: "right" });
  const menu = page.getByRole("menu").last();
  await expect(menu).toBeVisible();
  return menu;
}

async function choose(page: Page, dialog: Locator, label: string, option: string): Promise<void> {
  await dialog.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Waits for a dialog to close after its save, and fails with what the server refused when it stays open. */
async function closed(dialog: Locator): Promise<void> {
  await expect(async () => {
    expect(await dialog.getByRole("alert").allInnerTexts(), "the refusal shown in the dialog").toEqual([]);
    await expect(dialog).toBeHidden({ timeout: 250 });
  }).toPass({ timeout: 8000 });
}

/**
 * A permanent channel made by the person in `page` from the short form, below `parent` when one is named. A channel
 * takes the powers its permissions and its deletion need from whoever made it, and ServerQuery's are above an
 * administrator's, so what a test changes or deletes is made by its own administrator. Returns the channel's id.
 */
async function make(page: Page, query: WebQuery, name: string, parent?: string): Promise<string> {
  if (parent) await menuAction(await openMenu(page, parent), "Add subchannel").click();
  else await page.getByRole("button", { name: "Add channel", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: parent ? `Add a subchannel to ${parent}` : "Add a channel" });
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Create channel" }).click();
  await closed(dialog);
  return (await awaitRow(query, name)).cid;
}

test("an administrator adds a channel on the short form and a subchannel with every option, and a guest sees both", async ({
  person,
  query,
}) => {
  const admin = await person(0, "ce-add-admin");
  const guest = await person(GUEST_IDENTITY, "ce-add-guest");
  await admin.join();
  await guest.join();

  const name = fresh("add");
  await admin.page.getByRole("button", { name: "Add channel", exact: true }).click();
  const dialog = admin.page.getByRole("dialog", { name: "Add a channel" });
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByLabel("Password", { exact: true }).fill("secret");
  await expect(dialog.getByRole("switch", { name: "Permanent" })).toBeChecked();
  await dialog.getByText("Top", { exact: true }).click();
  await dialog.getByRole("button", { name: "Create channel" }).click();
  await closed(dialog);

  const row = await awaitRow(query, name);
  expect(row.pid).toBe("0");
  // Ahead of every other channel of the top level.
  expect(row.channel_order).toBe("0");
  expect(await details(query, row.cid)).toMatchObject({ channel_flag_permanent: "1", channel_flag_password: "1" });
  await expect(treeRow(guest.page, name)).toBeVisible();

  const below = fresh("sub");
  await menuAction(await openMenu(admin.page, name), "Add subchannel").click();
  const sub = admin.page.getByRole("dialog", { name: `Add a subchannel to ${name}` });
  await sub.getByLabel("Name", { exact: true }).fill(below);
  await sub.getByRole("button", { name: "More options" }).click();
  await expect(sub.getByLabel("Name", { exact: true })).toHaveValue(below);
  await choose(admin.page, sub, "Lifetime", "Permanent");
  await sub.getByRole("switch", { name: "Limit members" }).click();
  await sub.getByLabel("Most members at once").fill("5");
  await sub.getByLabel("Needed talk power").fill("30");
  await sub.getByRole("button", { name: "Create channel" }).click();
  await closed(sub);
  const subRow = await awaitRow(query, below);
  expect(subRow.pid).toBe(row.cid);
  expect(await details(query, subRow.cid)).toMatchObject({
    channel_flag_permanent: "1",
    channel_maxclients: "5",
    channel_needed_talk_power: "30",
  });
  await expect(treeRow(guest.page, below)).toBeVisible();
});

test("a rename and an edit reach the server, and the editor reads the settings back", async ({ person, query }) => {
  const before = fresh("old");
  const admin = await person(0, "ce-edit-admin");
  await admin.join();
  const cid = await make(admin.page, query, before);

  const name = fresh("new");
  await menuAction(await openMenu(admin.page, before), "Rename").click();
  const rename = admin.page.getByRole("dialog", { name: `Rename ${before}` });
  await rename.getByLabel("Name", { exact: true }).fill(name);
  await rename.getByRole("button", { name: "Save changes" }).click();
  await closed(rename);
  expect((await awaitRow(query, name)).cid).toBe(cid);

  await menuAction(await openMenu(admin.page, name), "Edit channel").click();
  const edit = admin.page.getByRole("dialog", { name: `Edit ${name}` });
  await expect(edit.getByLabel("Name", { exact: true })).toHaveValue(name);
  await edit.getByRole("switch", { name: "Limit members" }).click();
  await edit.getByLabel("Most members at once").fill("3");
  await edit.getByLabel("Needed talk power").fill("25");
  await edit.getByLabel("Needed join power").fill("15");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await closed(edit);
  await poll(
    () => details(query, cid),
    (info) => info.channel_maxclients === "3" && info.channel_needed_talk_power === "25",
    { message: "the server to hold the limit and the talk power" },
  );

  // The join power is a channel permission, read back by the gateway when the editor opens.
  await menuAction(await openMenu(admin.page, name), "Edit channel").click();
  await expect(edit.getByLabel("Needed join power")).toHaveValue("15");
  await expect(edit.getByLabel("Needed talk power")).toHaveValue("25");
  await expect(edit.getByLabel("Most members at once")).toHaveValue("3");
});

test("a channel moves below another with the dialog and changes its place by dragging", async ({ person, query }) => {
  const first = fresh("first");
  const second = fresh("second");
  const third = fresh("third");
  const firstId = await query.createChannel(first);
  const secondId = await query.createChannel(second);
  const thirdId = await query.createChannel(third);
  const admin = await person(0, "ce-move-admin");
  await admin.join();
  const { page } = admin;

  // Dragged to the upper edge of the second, the third goes ahead of it.
  const from = (await treeRow(page, third).boundingBox())!;
  const to = (await treeRow(page, second).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 8 });
  await page.mouse.up();
  await poll(
    () => serverRow(query, second),
    (row) => row?.channel_order === thirdId,
    { message: "the server to put the second channel behind the third" },
  );
  expect((await serverRow(query, third))?.channel_order).toBe(firstId);

  await menuAction(await openMenu(page, first), "Move").click();
  const dialog = page.getByRole("dialog", { name: `Move ${first}` });
  await choose(page, dialog, "Below", second);
  await dialog.getByRole("button", { name: "Move channel" }).click();
  await expect(dialog).toBeHidden();
  await poll(
    () => serverRow(query, first),
    (row) => row?.pid === secondId,
    { message: "the server to have the first channel below the second" },
  );
});

test("a channel with people inside is deleted only after the confirmation, and they land in the default channel", async ({
  person,
  query,
}) => {
  const name = fresh("del");
  const below = fresh("delsub");
  const admin = await person(0, "ce-del-admin");
  const guest = await person(GUEST_IDENTITY, "ce-del-guest");
  await admin.join();
  await make(admin.page, query, name);
  const belowId = await make(admin.page, query, below, name);
  await guest.join();
  // The form's target channel is a path, so the guest is put into the subchannel from outside.
  await query.call("clientmove", { clid: await clientIdOf(query, guest.nickname), cid: belowId });
  await expect(channelGroup(admin.page, below).getByText(guest.nickname, { exact: true })).toBeVisible();

  await menuAction(await openMenu(admin.page, name), "Delete channel").click();
  const confirm = admin.page.getByRole("dialog", { name: `Delete ${name}?` });
  await expect(confirm).toContainText("Its subchannel is deleted with it. The person inside is moved to the default channel.");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  expect(await serverRow(query, name)).toBeDefined();

  await menuAction(await openMenu(admin.page, name), "Delete channel").click();
  await confirm.getByRole("button", { name: "Delete channel" }).click();
  await poll(
    async () => [await serverRow(query, name), await serverRow(query, below)],
    (rows) => rows.every((row) => row === undefined),
    { message: "the server to delete the channel and its subchannel" },
  );
  const home = await defaultChannel(query);
  await poll(
    () => channelIdOf(query, guest.nickname),
    (channel) => channel === home.cid,
    { message: "the guest to land in the default channel" },
  );
  await expect(channelGroup(guest.page, home.channel_name).getByText(`${guest.nickname} (You)`, { exact: true })).toBeVisible();
  await expect(treeRow(admin.page, name)).toHaveCount(0);
});

test("a guest adds a temporary channel and is moved into it, in the view of everyone else too", async ({ person, query }) => {
  const admin = await person(0, "ce-temp-admin");
  const guest = await person(GUEST_IDENTITY, "ce-temp-guest");
  await admin.join();
  await guest.join();

  const name = fresh("temp");
  await guest.page.getByRole("button", { name: "Add channel", exact: true }).click();
  const dialog = guest.page.getByRole("dialog", { name: "Add a channel" });
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Create channel" }).click();
  await expect(dialog).toBeHidden();

  const row = await awaitRow(query, name);
  expect((await details(query, row.cid)).channel_flag_permanent).toBe("0");
  await poll(
    () => channelIdOf(query, guest.nickname),
    (channel) => channel === row.cid,
    { message: "the server to move the guest into the channel it made" },
  );
  await expect(channelGroup(guest.page, name).getByText(`${guest.nickname} (You)`, { exact: true })).toBeVisible();
  // The channel is newer than the administrator's connection, and whoever is inside stays in view all the same.
  await expect(channelGroup(admin.page, name).getByText(guest.nickname, { exact: true })).toBeVisible();
});

test("a channel becomes permanent and the default in one edit", async ({ person, query }) => {
  const name = fresh("default");
  const cid = await query.createChannel(name, { channel_flag_permanent: 0, channel_flag_semi_permanent: 1 });
  const home = await defaultChannel(query);
  const admin = await person(0, "ce-default-admin");
  await admin.join();

  try {
    await menuAction(await openMenu(admin.page, name), "Edit channel").click();
    const dialog = admin.page.getByRole("dialog", { name: `Edit ${name}` });
    await choose(admin.page, dialog, "Lifetime", "Permanent");
    await dialog.getByRole("switch", { name: "Default channel" }).click();
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await closed(dialog);
    await poll(
      () => details(query, cid),
      (info) => info.channel_flag_default === "1" && info.channel_flag_permanent === "1",
      { message: "the server to make the channel permanent and the default" },
    );
    // The default channel is not offered for deletion.
    await expect(menuAction(await openMenu(admin.page, name), "Delete channel")).toHaveCount(0);
  } finally {
    // The server never has no default, so the one before takes it back before the channel can go.
    await query.call("channeledit", { cid: home.cid, channel_flag_default: 1 });
  }
});
