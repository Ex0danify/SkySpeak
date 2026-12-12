// A page built for another protocol than the gateway's reloads instead of reading frames it may not understand.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GATEWAY_CLOSE, PROTOCOL_VERSION } from "@protocol";
import { createVoiceHarness, type VoiceHarness } from "@/testSupport/harness";

const reloadOncePerBuild = vi.hoisted(() => vi.fn(() => true));
vi.mock("@/shared/services/pageReload", () => ({ reloadOncePerBuild }));

let harness: VoiceHarness;

afterEach(() => {
  harness?.dispose();
  reloadOncePerBuild.mockClear();
});

describe("a gateway that speaks another protocol", () => {
  it("reloads the page and shows no failure meanwhile", async () => {
    harness = await createVoiceHarness();
    (await harness.join()).serverClose(GATEWAY_CLOSE.PROTOCOL_MISMATCH, "PROTOCOL_MISMATCH");
    expect(reloadOncePerBuild).toHaveBeenCalledWith(PROTOCOL_VERSION);
    expect(harness.voice.session.state.errorCode).toBe("");
  });

  it("asks for a reload when this build already reloaded once for it", async () => {
    reloadOncePerBuild.mockReturnValueOnce(false);
    harness = await createVoiceHarness();
    (await harness.join()).serverClose(GATEWAY_CLOSE.PROTOCOL_MISMATCH, "PROTOCOL_MISMATCH");
    expect(harness.voice.session.state).toMatchObject({ errorCode: "PROTOCOL_MISMATCH", error: { key: "err_PROTOCOL_MISMATCH" } });
  });
});
