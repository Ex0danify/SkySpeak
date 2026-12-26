import { describe, expect, it } from "vitest";
import { ADMIN_EVENT_NAMES, isAdminEventName } from "./adminDiagnosticsRoutes.js";

describe("isAdminEventName", () => {
  it("knows every declared event", () => {
    for (const name of ADMIN_EVENT_NAMES) expect(isAdminEventName(name), name).toBe(true);
  });

  it("refuses names that are not declared, as old rows may carry", () => {
    for (const name of ["CONNECTION_TEST_FAILED", "admin_logout", "", "toString", "__proto__"]) {
      expect(isAdminEventName(name), name).toBe(false);
    }
  });

  it("declares each name once", () => {
    expect(new Set(ADMIN_EVENT_NAMES).size).toBe(ADMIN_EVENT_NAMES.length);
  });
});
