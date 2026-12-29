import { describe, expect, it } from "vitest";
import { formatTSTarget, parseTSTarget, tsTargetKey } from "@/../../src/shared/teamSpeakTarget";
import { ACCEPTED_TARGETS, PORT_FIELD_CASES } from "@/../../test/support/teamSpeakTargetCases";
import { DEFAULT_TEAM_SPEAK_PORT, combineTSTarget, isValidTSPort, splitTSTarget } from "@/shared/lib/teamspeakTarget";

// The gateway validates a target, the form only splits and joins it. Both are run
// against the table of test/support/teamSpeakTargetCases.ts, so a change to one
// parser that the other does not follow shows up here.
describe("agreement with the gateway parser", () => {
  it.each(ACCEPTED_TARGETS)("%s is the same server on both sides", (input, expected) => {
    const fields = splitTSTarget(input);
    // The form keeps the case the user typed; the gateway lower-cases.
    expect(fields.address.toLowerCase()).toBe(expected.host);
    expect(fields.port).toBe(String(expected.port));
    expect(combineTSTarget(fields.address, fields.port).toLowerCase()).toBe(tsTargetKey(parseTSTarget(input)));
  });

  it.each(ACCEPTED_TARGETS)("the joined value of %s is accepted by the gateway as it is", (input) => {
    const { address, port } = splitTSTarget(input);
    const joined = combineTSTarget(address, port);
    expect(formatTSTarget(parseTSTarget(joined))).toBe(joined.toLowerCase());
  });

  it.each(PORT_FIELD_CASES)("port field %j: valid = %s on both sides", (value, valid) => {
    expect(isValidTSPort(value)).toBe(valid);
    const gatewayAccepts = () => parseTSTarget(`example.com:${value}`);
    if (valid) expect(gatewayAccepts).not.toThrow();
    else expect(gatewayAccepts).toThrow();
  });

  it("uses the same default port", () => {
    expect(DEFAULT_TEAM_SPEAK_PORT).toBe("9987");
    expect(splitTSTarget("example.com").port).toBe(String(parseTSTarget("example.com").port));
  });
});

describe("splitTSTarget", () => {
  it.each([undefined, null, 42, {}, "", "   "])("returns an empty address with the default port for %j", (value) => {
    expect(splitTSTarget(value)).toEqual({ address: "", port: "9987" });
  });

  it("uses the fallback port when the target has none", () => {
    expect(splitTSTarget("example.com", "1234")).toEqual({ address: "example.com", port: "1234" });
    expect(splitTSTarget("", "1234")).toEqual({ address: "", port: "1234" });
    expect(splitTSTarget("example.com:5", "1234")).toEqual({ address: "example.com", port: "5" });
  });

  it("keeps the case the user typed", () => {
    expect(splitTSTarget("Example.COM:1")).toEqual({ address: "Example.COM", port: "1" });
  });

  it("takes a bracketed IPv6 address without its brackets, with or without a port", () => {
    expect(splitTSTarget("[2001:db8::1]:9988")).toEqual({ address: "2001:db8::1", port: "9988" });
    expect(splitTSTarget("[2001:db8::1]")).toEqual({ address: "2001:db8::1", port: "9987" });
  });

  // Not the gateway's job to be strict: the form splits whatever was typed, and the
  // gateway refuses what is wrong. These pin what the form does with such input.
  it.each([
    ["a bare IPv6 address stays whole", "2001:db8::1", { address: "2001:db8::1", port: "9987" }],
    ["a port of 0 is not a port", "example.com:0", { address: "example.com:0", port: "9987" }],
    ["a port above 65535 is not a port", "example.com:65536", { address: "example.com:65536", port: "9987" }],
    ["a text after the colon is not a port", "example.com:abc", { address: "example.com:abc", port: "9987" }],
    ["an unclosed bracket stays whole", "[::1", { address: "[::1", port: "9987" }],
    ["a bad port after brackets falls back", "[::1]:abc", { address: "::1", port: "9987" }],
    ["the old # separator is not a port separator", "example.com#9988", { address: "example.com#9988", port: "9987" }],
  ])("%s", (_name, input, expected) => {
    expect(splitTSTarget(input)).toEqual(expected);
  });
});

describe("combineTSTarget", () => {
  it.each([
    ["example.com", "9988", "example.com:9988"],
    ["  example.com  ", " 9988 ", "example.com:9988"],
    ["example.com", "", "example.com:9987"],
    ["example.com", "   ", "example.com:9987"],
    ["2001:db8::1", "9988", "[2001:db8::1]:9988"],
    ["[2001:db8::1]", "9988", "[2001:db8::1]:9988"],
    ["", "9988", ""],
    ["   ", "9988", ""],
    ["[]", "9988", ""],
  ])("(%j, %j) gives %j", (address, port, expected) => {
    expect(combineTSTarget(address, port)).toBe(expected);
  });

  it("does not validate the port, that is isValidTSPort's job", () => {
    expect(combineTSTarget("example.com", "abc")).toBe("example.com:abc");
  });
});

describe("isValidTSPort", () => {
  it("accepts 1 to 65535 with surrounding spaces and rejects everything else", () => {
    expect(isValidTSPort("1")).toBe(true);
    expect(isValidTSPort(" 65535 ")).toBe(true);
    for (const value of ["0", "65536", "", " ", "1e3", "1_000", "\u0663"]) expect(isValidTSPort(value)).toBe(false);
  });
});
