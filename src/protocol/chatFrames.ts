import type { LinkPreviewErrorCode, MessageParams } from "./protocolCodes.js";

export type ChatScope = "channel" | "server" | "private";

export type ServerEventKind =
  "joined" | "left" | "moved" | "selfMoved" | "renamed" | "poke" | "connection" | "channelCreated" | "channelRenamed" | "channelDeleted";

/** One line of the server event log. The browser builds the sentence from the kind, the names and the params. */
export interface ServerEvent {
  id: string;
  kind: ServerEventKind;
  /** English, for logs only. */
  message: string;
  nickname?: string;
  /** For `renamed`, the name before the change, `nickname` is the new one. */
  previousNickname?: string;
  /** The channel the event happened in: where a member joined or left, where a member or you moved to. */
  channelId?: string;
  /** For `moved`, the channel the member came from. */
  fromChannelId?: string;
  channelName?: string;
  params?: MessageParams;
  timestamp: number;
}

/** A picture the gateway fetched for a link, ready for an <img>. */
export interface LinkPreviewImage {
  mime: string;
  bytes: number;
  dataUri: string;
}

/** What the gateway made of a link: a bare image, an image to load on request, or a page card. */
export type LinkPreviewData =
  | { kind: "image"; url: string; image: LinkPreviewImage }
  /** An image above the inline limit: the card shows its size, the image comes on request. */
  | { kind: "image-pending"; url: string; bytes?: number }
  | { kind: "page"; url: string; siteName: string; title: string; description: string; image?: LinkPreviewImage };

export type ChatFrame =
  | {
      type: "chatMessage";
      scope: ChatScope;
      targetId?: string;
      senderUid: string;
      timestamp: number;
      invokerName: string;
      invokerId: number;
      message: string;
    }
  | { type: "serverEvent"; event: ServerEvent }
  | { type: "pokeReceived"; invokerId: number; invokerUid: string; invokerName: string; message: string; timestamp: number }
  | { type: "linkPreview"; requestId?: string; url: string; preview: LinkPreviewData }
  | { type: "linkPreviewError"; requestId?: string; url: string; code: LinkPreviewErrorCode };
