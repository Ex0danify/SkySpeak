import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import Avatar from "@/shared/ui/avatar/Avatar.vue";

const initialOf = (name: string) => mount(Avatar, { props: { name } }).text();

describe("Avatar initial", () => {
  it.each([
    ["alice", "A"],
    ["  bob", "B"],
    ["\u00e4rger", "\u00c4"],
    ["\u5f35\u4e09", "\u5f35"],
  ])("uses the first visible character of %j", (name, initial) => {
    expect(initialOf(name)).toBe(initial);
  });

  it.each(["", "   "])("falls back to ? for %j", (name) => {
    expect(initialOf(name)).toBe("?");
  });
});
