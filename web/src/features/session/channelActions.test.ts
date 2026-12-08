import { describe, expect, it, vi } from "vitest";
import { createChannelActions, readChannelDetails } from "@/features/session/channelActions";

function setup(answer: unknown = undefined) {
  const request = vi.fn(async (_type: string, _payload: Record<string, unknown>) => answer);
  return { request, actions: createChannelActions(request) };
}

describe("channel actions", () => {
  it("sends each action as its command, the place of a new channel beside its settings", async () => {
    const { request, actions } = setup();
    await actions.createChannel({ name: "Raid", channelType: "permanent" }, { parentId: "2", order: "7" });
    await actions.createChannel({ name: "Top" });
    await actions.editChannel("3", { password: "", maxClients: null });
    await actions.moveChannel("3", "0");
    await actions.moveChannel("3", "2", "9");
    await actions.deleteChannel("3");
    expect(request.mock.calls).toEqual([
      ["createChannel", { name: "Raid", channelType: "permanent", parentId: "2", order: "7" }],
      ["createChannel", { name: "Top" }],
      ["editChannel", { channelId: "3", password: "", maxClients: null }],
      ["moveChannel", { channelId: "3", parentId: "0", order: "0" }],
      ["moveChannel", { channelId: "3", parentId: "2", order: "9" }],
      ["deleteChannel", { channelId: "3" }],
    ]);
  });

  it("passes a refusal on", async () => {
    const actions = createChannelActions(async () => Promise.reject(new Error("refused")));
    await expect(actions.editChannel("3", { name: "x" })).rejects.toThrow("refused");
    await expect(actions.getChannelDetails("3")).rejects.toThrow("refused");
  });

  it("reads the details the gateway answers with", async () => {
    const details = {
      type: "semiPermanent",
      isDefault: true,
      hasPassword: true,
      codec: 5,
      codecQuality: 9,
      maxClients: 4,
      neededTalkPower: 30,
      neededJoinPower: null,
    };
    const { request, actions } = setup({ ...details, password: "leaked" });
    expect(await actions.getChannelDetails("3")).toEqual(details);
    expect(request).toHaveBeenCalledWith("getChannelDetails", { channelId: "3" });
  });

  it("fills what an answer lacks or garbles with the server's defaults", () => {
    const defaults = {
      type: "permanent",
      isDefault: false,
      hasPassword: false,
      codec: 4,
      codecQuality: 5,
      maxClients: 0,
      neededTalkPower: 0,
      neededJoinPower: 0,
    };
    expect(readChannelDetails(undefined)).toEqual(defaults);
    expect(readChannelDetails({ type: "eternal", codec: "5", maxClients: 2.5, isDefault: "yes" })).toEqual(defaults);
    expect(readChannelDetails({ maxClients: null }).maxClients).toBeNull();
  });
});
