import type { ChatFrame } from "./chatFrames.js";
import type { ConnectionFrame } from "./connectionFrames.js";
import type { MediaFrame } from "./mediaFrames.js";
import type { RosterFrame } from "./rosterFrames.js";
import type { ScreenShareFrame } from "./screenShareFrames.js";

/** Every JSON frame the gateway sends to the browser, keyed by `type`. */
export type ServerFrame = ConnectionFrame | RosterFrame | ChatFrame | MediaFrame | ScreenShareFrame;

export type ServerFrameType = ServerFrame["type"];

export type FrameOf<T extends ServerFrameType> = Extract<ServerFrame, { type: T }>;

/** How the gateway puts a frame on a browser's socket. */
export type SendFrame = (frame: ServerFrame) => void;
