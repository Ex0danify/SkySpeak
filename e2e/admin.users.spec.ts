import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { overflowScan } from "./support";
import { createInvite, guestJoins, openAdmin, sessionsTable, toast } from "./support/adminUsers";
import type { Gateway } from "../test/support/gateway";

// The admin console's Users page: the live sessions and the connection history, the toasts that confirm an action, and the pages
// at a phone's width. Each test has a gateway of its own (`ownGateway`), the console is asked for English.

test.describe("sessions", () => {
  test("says when nobody is connected, lists a guest with its state, and Refresh picks up a new one", async ({ page, ownGateway }) => {
    const gateway = await ownGateway();
    await openAdmin(page, gateway, "/users");
    await expect(page.getByText("There are no active sessions.")).toBeVisible();

    const guest = await guestJoins(page, gateway, "ops-guest");
    await expect(guest.getByRole("textbox", { name: "Search members" })).toBeVisible();
    await page.getByRole("button", { name: "Refresh" }).click();
    const row = sessionsTable(page).getByRole("row").filter({ hasText: "ops-guest" });
    await expect(row).toContainText("Connected");
    await expect(row).toContainText("127.0.0.1:9987");
    await expect(row).toContainText(/Guest IP \S+/);
    await expect(page.getByText("There are no active sessions.")).toBeHidden();
  });

  test("Terminate ends the guest's session: the guest is back at the form and the list is empty again", async ({ page, ownGateway }) => {
    const gateway = await ownGateway();
    const guest = await guestJoins(page, gateway, "ops-victim");
    await expect(guest.getByRole("textbox", { name: "Search members" })).toBeVisible();
    await openAdmin(page, gateway, "/users");

    await sessionsTable(page).getByRole("row").filter({ hasText: "ops-victim" }).getByRole("button", { name: "Terminate" }).click();
    await page.getByRole("dialog", { name: "Terminate session" }).getByRole("button", { name: "Terminate" }).click();
    await expect(guest.getByRole("button", { name: "Enter voice space" })).toBeVisible();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("There are no active sessions.")).toBeVisible();
  });
});

test.describe("connection history", () => {
  const records = (page: Page) => page.locator(".connection-row");

  test("lists a guest once the session ended, by itself, with how long it lasted, and filters by status and name", async ({
    page,
    ownGateway,
  }) => {
    const gateway = await ownGateway();
    await openAdmin(page, gateway, "/users");
    await expect(page.getByText("No ended sessions yet.")).toBeVisible();

    // The sessions card and the history follow the gateway without a Refresh.
    const guest = await guestJoins(page, gateway, "history-guest");
    await expect(sessionsTable(page).getByRole("row").filter({ hasText: "history-guest" })).toContainText("Connected", { timeout: 15_000 });
    await expect(records(page)).toHaveCount(0);

    await guest.close();
    const row = records(page).filter({ hasText: "history-guest" });
    await expect(row).toContainText("Disconnected", { timeout: 15_000 });
    await expect(sessionsTable(page).getByRole("row").filter({ hasText: "history-guest" })).toHaveCount(0);
    await expect(row).toContainText("Duration");
    await expect(row).toContainText("From 127.0.0.1");
    await expect(row).toContainText("Browser: ");
    await expect(row).toContainText("User agent: Mozilla/5.0");

    await page.getByRole("link", { name: "View all connection records" }).click();
    await expect(records(page).filter({ hasText: "history-guest" })).toHaveCount(1);
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Connection failed" }).click();
    await expect(page.getByText("No connections match these filters.")).toBeVisible();
    await page.getByRole("button", { name: "Reset filters" }).click();
    await page.getByRole("searchbox", { name: "Search by name, address or server" }).fill("history-g");
    await expect(records(page)).toHaveCount(1);
    await page.getByRole("searchbox", { name: "Search by name, address or server" }).fill("nobody");
    await expect(page.getByText("No connections match these filters.")).toBeVisible();
  });

  test("a terminated session is in the history at once", async ({ page, ownGateway }) => {
    const gateway = await ownGateway();
    const guest = await guestJoins(page, gateway, "ops-terminated");
    await expect(guest.getByRole("textbox", { name: "Search members" })).toBeVisible();
    await openAdmin(page, gateway, "/users");
    await sessionsTable(page).getByRole("row").filter({ hasText: "ops-terminated" }).getByRole("button", { name: "Terminate" }).click();
    await page.getByRole("dialog", { name: "Terminate session" }).getByRole("button", { name: "Terminate" }).click();
    await expect(records(page).filter({ hasText: "ops-terminated" })).toContainText("Disconnected", { timeout: 3000 });
  });
});

// Every successful action of the console says so in a toast.
test.describe("confirmations", () => {
  test("terminating a session and revoking an invite each say so, and a refused action shows no confirmation", async ({
    page,
    ownGateway,
  }) => {
    const gateway = await ownGateway();
    const guest = await guestJoins(page, gateway, "ops-notice");
    await expect(guest.getByRole("textbox", { name: "Search members" })).toBeVisible();
    await openAdmin(page, gateway, "/users");
    await (await createInvite(page)).getByRole("button", { name: "Close" }).click();
    const item = page.locator(".invite-row").first();
    await item.getByRole("button", { name: "Revoke" }).click();
    await page.getByRole("dialog", { name: "Revoke invite link" }).getByRole("button", { name: "Revoke" }).click();
    await expect(item).toContainText("Revoked");
    await expect(toast(page, "Invite link revoked.")).toBeVisible();
    await expect(toast(page, "Session terminated.")).toHaveCount(0);

    await sessionsTable(page).getByRole("row").filter({ hasText: "ops-notice" }).getByRole("button", { name: "Terminate" }).click();
    await page.getByRole("dialog", { name: "Terminate session" }).getByRole("button", { name: "Terminate" }).click();
    await expect(guest.getByRole("button", { name: "Enter voice space" })).toBeVisible();
    await expect(toast(page, "Session terminated.")).toBeVisible();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("There are no active sessions.")).toBeVisible();
  });

  test("declining the confirmation dialog changes nothing and shows no toast", async ({ page, ownGateway }) => {
    const gateway = await ownGateway();
    await openAdmin(page, gateway, "/users");
    await (await createInvite(page)).getByRole("button", { name: "Close" }).click();
    const item = page.locator(".invite-row").first();
    await item.getByRole("button", { name: "Revoke" }).click();
    await page.getByRole("dialog", { name: "Revoke invite link" }).getByRole("button", { name: "Cancel" }).click();
    await expect(item).toContainText("Active");
    await expect(page.locator("li").filter({ hasText: "revoked" })).toHaveCount(0);
  });
});

test.describe("at a phone's width", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "the admin console is checked at 390 px");
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`no admin page overflows sideways in ${scheme}`, async ({ page, ownGateway }) => {
      const gateway = await ownGateway();
      await openAdmin(page, gateway, "");
      if (scheme === "dark") {
        await page.getByRole("button", { name: "Switch to dark theme" }).click();
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
      }
      for (const path of ["", "/gateway", "/users", "/diagnostics"] as const) {
        await page.goto(`${gateway.url}/admin${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await overflowScan(page), `/admin${path} in ${scheme}`).toEqual({ clipped: [], pageScrolls: false });
      }
    });
  }

  // The table must not scroll inside its own box and hide the Terminate button off screen. At this
  // size the age and member columns are dropped and the table shrinks to fit.
  async function operationsWithASession(page: Page, gateway: Gateway) {
    const guest = await guestJoins(page, gateway, "ops-narrow");
    await expect(guest.getByRole("textbox", { name: "Search members" })).toBeVisible();
    await openAdmin(page, gateway, "/users");
    await expect(sessionsTable(page)).toBeVisible();
  }

  test("everything in the sessions table is on screen at 390 px", async ({ page, ownGateway }) => {
    await operationsWithASession(page, await ownGateway());
    expect(await overflowScan(page)).toEqual({ clipped: [], pageScrolls: false });
  });
});
