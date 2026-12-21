import { describe, expect, it } from "vitest";
import { readCookie } from "./readCookie.js";

describe("readCookie", () => {
  it("finds a cookie among others, whatever the spacing", () => {
    expect(readCookie("a=1; session=abc;b=2", "session")).toBe("abc");
    expect(readCookie("  session = abc  ", "session")).toBe("abc");
  });

  it("returns null without a header or without the cookie", () => {
    expect(readCookie(undefined, "session")).toBeNull();
    expect(readCookie("", "session")).toBeNull();
    expect(readCookie("other=1", "session")).toBeNull();
    expect(readCookie("session", "session")).toBeNull();
  });

  it("matches the whole name, not a part of it", () => {
    expect(readCookie("xsession=1; session2=2", "session")).toBeNull();
  });

  it("keeps an empty value empty", () => {
    expect(readCookie("session=; a=1", "session")).toBe("");
  });

  it("takes the first of a repeated name", () => {
    expect(readCookie("session=first; session=second", "session")).toBe("first");
  });

  it("keeps an equals sign inside the value", () => {
    expect(readCookie("session=a=b==", "session")).toBe("a=b==");
  });

  it("decodes the value and gives null for a broken escape", () => {
    expect(readCookie("session=a%20b", "session")).toBe("a b");
    expect(readCookie("session=%E0%A4%A", "session")).toBeNull();
  });

  it("does not strip the quotes around a value", () => {
    expect(readCookie('session="abc"', "session")).toBe('"abc"');
  });
});
