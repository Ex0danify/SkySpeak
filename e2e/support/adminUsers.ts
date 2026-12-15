import { expect, type Page } from "@playwright/test";
import { TEST_ADMIN_PASSWORD, type Gateway } from "../../test/support/gateway";

// Steps shared by the specs of the admin console's Users page.

/** Signs in and opens the given admin page. */
export async function openAdmin(page: Page, gateway: Gateway, path: "" | "/gateway" | "/users" | "/diagnostics"): Promise<void> {
  await page.goto(`${gateway.url}/admin/login`);
  await page.getByLabel("Admin username").fill("admin");
  await page.getByLabel("Admin password").fill(TEST_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  if (path) await page.goto(`${gateway.url}/admin${path}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** A guest in another tab of the same browser, on the gateway's own guest page. */
export async function guestJoins(page: Page, gateway: Gateway, nickname: string, link = ""): Promise<Page> {
  const guest = await page.context().newPage();
  await guest.goto(link || gateway.url);
  await guest.getByLabel("Your nickname").fill(nickname);
  await guest.getByRole("button", { name: "Enter voice space" }).click();
  return guest;
}

/** Fills the create dialog and submits it, which leaves the dialog on the created link. */
export async function createInvite(page: Page, fields: { channel?: string; server?: string } = {}) {
  await page.getByRole("button", { name: "Create invite link" }).click();
  const dialog = page.getByRole("dialog", { name: "Create invite link" });
  if (fields.server) {
    await dialog.getByRole("combobox", { name: "Server" }).click();
    await page.getByRole("option", { name: fields.server }).click();
  }
  if (fields.channel) await dialog.getByLabel("Target channel").fill(fields.channel);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  const created = page.getByRole("dialog", { name: "Invite link created" });
  await expect(created).toBeVisible();
  return created;
}

export const sessionsTable = (page: Page) => page.locator("table").first();

/** The toast with this text; the announcement in the hidden live region is not a list item. */
export const toast = (page: Page, text: string) => page.locator("li").filter({ hasText: text });
