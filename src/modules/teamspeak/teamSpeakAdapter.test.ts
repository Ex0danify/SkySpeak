import { describe, expect, it } from "vitest";
import { detectTeamSpeakProtocol } from "./teamSpeakAdapter.js";

describe("detectTeamSpeakProtocol", () => {
  it.each([
    ["TeamSpeak 6 Server", "ts6"],
    ["teamspeak6", "ts6"],
    ["6.0.0-beta8 1739000000 Linux", "ts6"],
    ["version 6.1", "ts6"],
    ["TeamSpeak 3 Server", "ts3"],
    ["3.13.7 1655727713 Linux", "ts3"],
    ["  TEAMSPEAK 3  ", "ts3"],
    ["", null],
    ["   ", null],
    ["Linux", null],
    ["16.2", null],
    ["v36.2", null],
    ["2.4.1", null],
  ] as const)("reads %j as %s", (text, expected) => {
    expect(detectTeamSpeakProtocol(text)).toBe(expected);
  });

  it("prefers ts6 when both generations are named", () => {
    expect(detectTeamSpeakProtocol("TeamSpeak 3 compatible, TeamSpeak 6 server")).toBe("ts6");
  });

  it("finds the version anywhere in the joined command output", () => {
    expect(detectTeamSpeakProtocol("build 1655727713 platform Linux version 3.13.7")).toBe("ts3");
  });

  // A ".6.x" component inside a TS3 version is not a TS6 version.
  it("reads a TS3 server version such as 3.6.1 as ts3", () => {
    expect(detectTeamSpeakProtocol("3.6.1 1568900000 Linux")).toBe("ts3");
    expect(detectTeamSpeakProtocol("TeamSpeak 3.6.1")).toBe("ts3");
    expect(detectTeamSpeakProtocol("version=3.6.1 platform=Linux")).toBe("ts3");
  });

  it("still reads a bare 6.x version as ts6", () => {
    expect(detectTeamSpeakProtocol("6.0.0-beta13.1 Linux")).toBe("ts6");
    expect(detectTeamSpeakProtocol("version=6.0.0")).toBe("ts6");
  });
});
