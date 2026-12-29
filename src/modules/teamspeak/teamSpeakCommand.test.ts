import { describe, expect, it } from "vitest";
import { buildTSCommand } from "./teamSpeakCommand.js";

describe("buildTSCommand", () => {
  it("builds a command with escaped params in insertion order", () => {
    expect(buildTSCommand("streamsignaling", { clid: "5", payload: "a b" })).toBe("streamsignaling clid=5 payload=a\\sb");
    expect(buildTSCommand("stopstream", {})).toBe("stopstream");
  });

  // The old gateway escape left tabs and the other control characters raw, which broke the command.
  it("escapes tabs and control characters too", () => {
    expect(buildTSCommand("streamsignaling", { payload: "a\tb\vc\u0007d\be\ff|g/h\\i\nj\rk" })).toBe(
      "streamsignaling payload=a\\tb\\vc\\ad\\be\\ff\\pg\\/h\\\\i\\nj\\rk",
    );
  });
});
