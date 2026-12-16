import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  EnvError,
  loadEnvFile,
  parseScreenShareIceServers,
  parsePort,
  parseSwitch,
  readDataDir,
  readGatewayEnv,
  readMode,
  readRelayEnv,
  readTsClientVersion,
} from "./env.js";

const GATEWAY = {
  SKYSPEAK_ADMIN_USERNAME: "admin",
  SKYSPEAK_ADMIN_PASSWORD: "",
  SKYSPEAK_HOST: "",
  SKYSPEAK_PORT: "3040",
  SKYSPEAK_DATA_DIR: "./data",
  SKYSPEAK_TRUST_PROXY: "0",
  SKYSPEAK_SCREEN_SHARE_ICE_SERVERS: "",
  SKYSPEAK_TS_CLIENT_VERSION_PROFILE: "ts3",
  SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE: "",
};

const RELAY = {
  SKYSPEAK_RELAY_TOKEN: "token",
  SKYSPEAK_RELAY_HOST: "0.0.0.0",
  SKYSPEAK_RELAY_PORT: "39087",
  SKYSPEAK_RELAY_ALLOW_PRIVATE: "0",
};

describe("parsePort", () => {
  it("accepts a port in range", () => {
    expect(parsePort(" 8080 ", "P")).toBe(8080);
    expect(parsePort("65535", "P")).toBe(65535);
  });

  it.each(["", "0", "65536", "-1", "80.5", "http", "1e3", "0x50"])("rejects %j and names the variable", (value) => {
    expect(() => parsePort(value, "SKYSPEAK_PORT")).toThrow(new EnvError("SKYSPEAK_PORT must be a port between 1 and 65535"));
  });
});

describe("parseSwitch", () => {
  it.each(["1", "true", "TRUE", "yes", "on", " On "])("reads %j as on", (value) => expect(parseSwitch(value, "S")).toBe(true));
  it.each(["0", "false", "no", "off", " OFF "])("reads %j as off", (value) => expect(parseSwitch(value, "S")).toBe(false));
  it.each(["", "ture", "2", "enabled"])("rejects %j instead of treating it as off", (value) => {
    expect(() => parseSwitch(value, "SKYSPEAK_TRUST_PROXY")).toThrow(new EnvError("SKYSPEAK_TRUST_PROXY must be 1 or 0"));
  });
});

describe("readGatewayEnv", () => {
  it("reads the values of .env.example", () => {
    expect(readGatewayEnv(GATEWAY)).toEqual({
      host: undefined,
      port: 3040,
      dataDir: "./data",
      trustProxy: false,
      nodeEnv: undefined,
      screenShareIceServers: undefined,
      webrtcStunServers: [],
      adminUsername: "admin",
      adminPassword: undefined,
      tsClientVersion: { profile: "ts3", override: undefined },
    });
  });

  it("reads set values, keeping the admin password exactly as written", () => {
    expect(
      readGatewayEnv({
        ...GATEWAY,
        SKYSPEAK_HOST: " 127.0.0.1 ",
        SKYSPEAK_PORT: "4000",
        SKYSPEAK_TRUST_PROXY: "1",
        SKYSPEAK_SCREEN_SHARE_ICE_SERVERS: "stun:stun.example.org:3478",
        SKYSPEAK_ADMIN_PASSWORD: " pass phrase with spaces ",
      }),
    ).toMatchObject({
      host: "127.0.0.1",
      port: 4000,
      trustProxy: true,
      screenShareIceServers: [{ urls: "stun:stun.example.org:3478" }],
      adminPassword: " pass phrase with spaces ",
    });
  });

  it("has no defaults: every unset variable is reported at once", () => {
    expect(() => readGatewayEnv({})).toThrow(EnvError);
    expect(() => readGatewayEnv({})).toThrow(
      /^SKYSPEAK_ADMIN_USERNAME, SKYSPEAK_ADMIN_PASSWORD, SKYSPEAK_HOST, SKYSPEAK_PORT, SKYSPEAK_DATA_DIR, SKYSPEAK_TRUST_PROXY, SKYSPEAK_SCREEN_SHARE_ICE_SERVERS, SKYSPEAK_TS_CLIENT_VERSION_PROFILE, SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE are not set\. Copy \.env\.example to \.env/,
    );
  });

  it.each(Object.keys(GATEWAY))("refuses to start without %s", (name) => {
    const { [name]: _removed, ...rest } = GATEWAY as Record<string, string>;
    expect(() => readGatewayEnv(rest)).toThrow(new RegExp(`^${name} is not set\\.`));
  });

  it("accepts an empty value only where .env.example leaves it empty", () => {
    for (const name of [
      "SKYSPEAK_ADMIN_PASSWORD",
      "SKYSPEAK_HOST",
      "SKYSPEAK_SCREEN_SHARE_ICE_SERVERS",
      "SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE",
    ]) {
      expect(() => readGatewayEnv({ ...GATEWAY, [name]: "" })).not.toThrow();
    }
    for (const name of ["SKYSPEAK_PORT", "SKYSPEAK_DATA_DIR", "SKYSPEAK_TRUST_PROXY", "SKYSPEAK_TS_CLIENT_VERSION_PROFILE"]) {
      expect(() => readGatewayEnv({ ...GATEWAY, [name]: "" })).toThrow(EnvError);
    }
  });

  it("fails on a bad port or switch, naming the variable", () => {
    expect(() => readGatewayEnv({ ...GATEWAY, SKYSPEAK_PORT: "abc" })).toThrow("SKYSPEAK_PORT");
    expect(() => readGatewayEnv({ ...GATEWAY, SKYSPEAK_TRUST_PROXY: "maybe" })).toThrow("SKYSPEAK_TRUST_PROXY");
  });

  it("reads NODE_ENV for the diagnostic bundle without requiring it", () => {
    expect(readGatewayEnv({ ...GATEWAY, NODE_ENV: "production" }).nodeEnv).toBe("production");
    expect(readGatewayEnv({ ...GATEWAY, NODE_ENV: "" }).nodeEnv).toBeUndefined();
  });

  describe("the screen share ICE servers", () => {
    it("takes a JSON array as it is", () => {
      const servers = [{ urls: "turn:turn.example.org", username: "u", credential: "c" }];
      expect(parseScreenShareIceServers(JSON.stringify(servers))).toEqual(servers);
    });

    it("takes a comma or space separated list of URLs", () => {
      expect(parseScreenShareIceServers("stun:a.example.org:3478, stun:b.example.org  turn:c.example.org")).toEqual([
        { urls: "stun:a.example.org:3478" },
        { urls: "stun:b.example.org" },
        { urls: "turn:c.example.org" },
      ]);
    });

    it("leaves the defaults to the caller for an empty value or JSON that is no array", () => {
      expect(parseScreenShareIceServers("")).toBeUndefined();
      expect(parseScreenShareIceServers('"stun:a.example.org"')).toBeUndefined();
      expect(parseScreenShareIceServers("42")).toBeUndefined();
    });
  });

  describe("the WebRTC STUN servers", () => {
    const stunServers = (value: string) => readGatewayEnv({ ...GATEWAY, SKYSPEAK_WEBRTC_STUN_SERVERS: value }).webrtcStunServers;

    it("are none when the variable is missing, as in a .env from before it existed", () => {
      expect(readGatewayEnv(GATEWAY).webrtcStunServers).toEqual([]);
    });

    it("are none when it is empty", () => {
      expect(stunServers("  ")).toEqual([]);
    });

    it("take URLs separated by commas or spaces, without duplicates", () => {
      expect(stunServers("stun:a.example.org:3478, stun:b.example.org stun:a.example.org:3478")).toEqual([
        "stun:a.example.org:3478",
        "stun:b.example.org",
      ]);
      expect(stunServers("stun:[2001:db8::1]:3478")).toEqual(["stun:[2001:db8::1]:3478"]);
    });

    it.each([
      "a.example.org:3478",
      "turn:a.example.org",
      "stun:",
      "stun:a.example.org:port",
      "stun://a.example.org",
      '["stun:a.example.org"]',
    ])("reject %j and name the variable", (value) => {
      expect(() => stunServers(value)).toThrow(/^SKYSPEAK_WEBRTC_STUN_SERVERS takes stun:host or stun:host:port URLs/);
    });

    it("take a handful of servers at most", () => {
      const urls = Array.from({ length: 9 }, (_, index) => `stun:s${index}.example.org`).join(" ");
      expect(() => stunServers(urls)).toThrow("at most 8");
    });
  });
});

describe("readMode", () => {
  it("is required and is gateway or relay", () => {
    expect(readMode({ SKYSPEAK_MODE: "gateway" })).toBe("gateway");
    expect(readMode({ SKYSPEAK_MODE: " Relay " })).toBe("relay");
    expect(() => readMode({})).toThrow(/SKYSPEAK_MODE is not set/);
    expect(() => readMode({ SKYSPEAK_MODE: "" })).toThrow("SKYSPEAK_MODE must be gateway or relay");
    expect(() => readMode({ SKYSPEAK_MODE: "both" })).toThrow("SKYSPEAK_MODE must be gateway or relay");
  });
});

describe("readDataDir", () => {
  it("needs only the data directory", () => {
    expect(readDataDir({ SKYSPEAK_DATA_DIR: "/data" })).toBe("/data");
    expect(() => readDataDir({})).toThrow(/SKYSPEAK_DATA_DIR is not set/);
    expect(() => readDataDir({ SKYSPEAK_DATA_DIR: " " })).toThrow("must not be empty");
  });
});

describe("old variable names", () => {
  it("names the rename when an old WEBSPEAK_* variable is set and a new one is missing", () => {
    expect(() => readMode({ WEBSPEAK_MODE: "gateway" })).toThrow(/^The WEBSPEAK_\* variables are now called SKYSPEAK_\*/);
    expect(() => readDataDir({ WEBSPEAK_DATA_DIR: "/data" })).toThrow(/are now called SKYSPEAK_\*/);
  });

  it("ignores old names once the new ones are set", () => {
    expect(readMode({ WEBSPEAK_MODE: "relay", SKYSPEAK_MODE: "gateway" })).toBe("gateway");
  });
});

describe("readRelayEnv", () => {
  it("reads the relay variables", () => {
    expect(readRelayEnv(RELAY)).toEqual({ token: "token", host: "0.0.0.0", port: 39087, allowPrivate: false });
    expect(readRelayEnv({ ...RELAY, SKYSPEAK_RELAY_ALLOW_PRIVATE: "true", SKYSPEAK_RELAY_PORT: "40000" })).toMatchObject({
      allowPrivate: true,
      port: 40000,
    });
  });

  it("needs all of them, and a token that is not empty", () => {
    expect(() => readRelayEnv({})).toThrow(
      /SKYSPEAK_RELAY_TOKEN, SKYSPEAK_RELAY_HOST, SKYSPEAK_RELAY_PORT, SKYSPEAK_RELAY_ALLOW_PRIVATE are not set/,
    );
    expect(() => readRelayEnv({ ...RELAY, SKYSPEAK_RELAY_TOKEN: "" })).toThrow("SKYSPEAK_RELAY_TOKEN must not be empty");
  });
});

describe("loadEnvFile", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    delete process.env.SKYSPEAK_TEST_ENV_FILE_A;
    delete process.env.SKYSPEAK_TEST_ENV_FILE_B;
  });

  function envFile(text: string): string {
    const dir = mkdtempSync(join(tmpdir(), "skyspeak-env-"));
    dirs.push(dir);
    const path = join(dir, ".env");
    writeFileSync(path, text);
    return path;
  }

  it("fills variables from the file but lets the real environment win", () => {
    process.env.SKYSPEAK_TEST_ENV_FILE_A = "from-environment";
    expect(loadEnvFile(envFile('SKYSPEAK_TEST_ENV_FILE_A=from-file\nSKYSPEAK_TEST_ENV_FILE_B="quoted value"\n'))).toBe(true);
    expect(process.env.SKYSPEAK_TEST_ENV_FILE_A).toBe("from-environment");
    expect(process.env.SKYSPEAK_TEST_ENV_FILE_B).toBe("quoted value");
  });

  it("reports a missing file instead of failing", () => {
    expect(loadEnvFile(join(tmpdir(), "skyspeak-no-such-dir", ".env"))).toBe(false);
  });
});

describe("readTsClientVersion", () => {
  it("takes the named profile without an override", () => {
    expect(readTsClientVersion({ SKYSPEAK_TS_CLIENT_VERSION_PROFILE: " TS6 ", SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE: "" })).toEqual({
      profile: "ts6",
      override: undefined,
    });
  });

  it("parses an override into version, platform and sign", () => {
    expect(
      readTsClientVersion({
        SKYSPEAK_TS_CLIENT_VERSION_PROFILE: "ts3",
        SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE: "6.1.0 [Build: 9] | Linux | c2ln",
      }),
    ).toEqual({ profile: "ts3", override: { version: "6.1.0 [Build: 9]", platform: "Linux", sign: "c2ln" } });
  });

  it.each(["", "windows", "ts5"])("rejects the profile %j", (value) => {
    expect(() => readTsClientVersion({ SKYSPEAK_TS_CLIENT_VERSION_PROFILE: value, SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE: "" })).toThrow(
      EnvError,
    );
  });

  it.each(["a|b", "a|b|c|d", "a||c"])("rejects the override %j", (value) => {
    expect(() => readTsClientVersion({ SKYSPEAK_TS_CLIENT_VERSION_PROFILE: "ts3", SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE: value })).toThrow(
      new EnvError("SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE must be empty or version|platform|sign"),
    );
  });
});
