import { describe, expect, it } from "vitest";
import type { ServerFrame } from "../../../protocol/index.js";
import type { WebClientEntry } from "../voiceTypes.js";
import { handleCommand } from "./voiceCommands.js";

describe("handleCommand", () => {
  it("answers OPERATION_FAILED when a handler that answers itself throws", async () => {
    const entry = {
      tsClient: {
        getIdentityString: () => {
          throw new Error("no identity");
        },
      },
    } as unknown as WebClientEntry;
    const sent: ServerFrame[] = [];

    await handleCommand(entry, { type: "getIdentity", requestId: "r", payload: {} }, (frame) => sent.push(frame));

    expect(sent).toEqual([{ type: "error", requestId: "r", error: expect.objectContaining({ code: "OPERATION_FAILED" }) }]);
  });
});
