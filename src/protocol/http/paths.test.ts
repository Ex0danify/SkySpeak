import { describe, expect, it } from "vitest";
import { ADMIN_PATHS, adminUrl } from "./paths.js";

describe("adminUrl", () => {
  it("puts a route below the admin mount", () => {
    expect(adminUrl(ADMIN_PATHS.session)).toBe("/api/admin/session");
  });

  it("fills the id and encodes it", () => {
    expect(adminUrl(ADMIN_PATHS.serverTest, "a/b ?")).toBe("/api/admin/servers/a%2Fb%20%3F/test");
  });
});
