import type { Page } from "@playwright/test";
import { buildCommand, type StreamNotification } from "../../src/lib/teamspeak/index.js";
import type { TSClient } from "../../src/modules/teamspeak/teamSpeakClient";
import { poll } from "../support/poll";
import { connectAs } from "./provision";
import type { RealServer } from "./server";

/** A scripted stand-in for a TeamSpeak client. It is not the real client. */
export class StandIn {
  readonly #received: StreamNotification[] = [];

  private constructor(private readonly client: TSClient) {
    client.on("streamNotification", (notification) => this.#received.push(notification));
  }

  static async join(server: RealServer, channelId: string, nickname: string): Promise<StandIn> {
    // An admin identity that no browser of these tests uses.
    const client = await connectAs(server, 2, nickname);
    const standIn = new StandIn(client);
    await client.switchChannel(BigInt(channelId));
    return standIn;
  }

  get clientId(): string {
    return String(this.client.getClientId());
  }

  async send(command: string, params: Record<string, string>): Promise<void> {
    await this.client.execCommandWithResponse(buildCommand(command, params));
  }

  /** The next notification of `kind` that `accept` takes. Each one is handed out once. */
  async next<Kind extends StreamNotification["kind"]>(
    kind: Kind,
    accept: (notification: Extract<StreamNotification, { kind: Kind }>) => boolean = () => true,
  ): Promise<Extract<StreamNotification, { kind: Kind }>> {
    type Wanted = Extract<StreamNotification, { kind: Kind }>;
    const index = await poll(
      () => this.#received.findIndex((entry) => entry.kind === kind && accept(entry as Wanted)),
      (found) => found >= 0,
      { timeoutMs: 10_000, message: `the stand-in to get a ${kind} notification` },
    );
    return this.#received.splice(index, 1)[0] as Wanted;
  }

  leave(): Promise<void> {
    return this.client.disconnect();
  }
}

/** A valid video offer, made by the browser because the stand-in has no WebRTC of its own. */
export const videoOffer = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const peer = new RTCPeerConnection();
    peer.addTransceiver("video", { direction: "sendonly" });
    const offer = await peer.createOffer();
    peer.close();
    return offer.sdp ?? "";
  });
