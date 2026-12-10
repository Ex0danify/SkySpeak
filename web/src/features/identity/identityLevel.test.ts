import { describe, expect, it } from "vitest";
import { identityLevel } from "@/features/identity/identityLevel";
import { securityLevel } from "@/features/identity/offsetSearch";

const base = { id: "a", createdAt: 0, lastUsedAt: 0 };

describe("identityLevel", () => {
  it("reads the offset after the last colon of the material", () => {
    expect(identityLevel({ ...base, privateMaterial: "c2VjcmV0:1234", publicKey: "omega" })).toBe(securityLevel("omega", "1234"));
  });

  it("is unknown until the public key is", () => {
    expect(identityLevel({ ...base, privateMaterial: "c2VjcmV0:1234" })).toBeUndefined();
  });
});
