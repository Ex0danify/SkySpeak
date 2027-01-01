import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MESSAGE_CODES } from "./protocolCodes.js";

// Every file that puts a user-visible code on the wire.
const SEND_SITES = [
  "../modules/voice/whisper.ts",
  "../modules/voice/messages/voiceProtocol.ts",
  "../modules/voice/messages/voiceCommands.ts",
  "../modules/room/chat/messaging.ts",
  "../shared/payloadChecks.ts",
  "../modules/room/channels/switchChannel.ts",
  "../modules/room/moderation/moderation.ts",
  "../modules/room/moderation/moderationChecks.ts",
  "../modules/room/moderation/moveClient.ts",
  "../modules/room/channels/channelChecks.ts",
  "../modules/room/channels/channelCommands.ts",
  "../modules/voice/messages/voiceMessageRouter.ts",
  "../modules/room/chat/chatChecks.ts",
  "../modules/room/chat/linkPreview.ts",
  "../modules/linkPreview/previewErrorCode.ts",
  "../modules/room/operationError.ts",
  "../modules/voice/audio/audioUplink.ts",
  "../modules/screenShare/screenShareProtocol.ts",
  "../modules/screenShare/screenSharePublish.ts",
  "../modules/screenShare/screenShareNative.ts",
  "../modules/screenShare/screenShareNotifications.ts",
];

// English-only `audioError` frame detail, not a catalog code (pinned in voiceBridge.seams.test.ts).
const OUT_OF_CATALOG = new Set(["AUDIO_ENCODER_UNAVAILABLE"]);

function codesIn(source: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /\bcode:\s*"([A-Z][A-Z_]+)"/g,
    /\binvalid\(\s*"([A-Z][A-Z_]+)"/g,
    /\brefus(?:e|al)\(\s*"([A-Z][A-Z_]+)"/g,
    /sendProtocolError\([^,]+,\s*"([A-Z][A-Z_]+)"/g,
    /classifyOperationError\([^,]+,\s*"([A-Z][A-Z_]+)"/g,
    /failureFrame\(\s*"([A-Z][A-Z_]+)"/g,
    // The link preview frames: `fail("CODE")` and the reason-to-code table.
    /\bfail\(\s*"([A-Z][A-Z_]+)"/g,
    /^\s+(?:"?[a-z-]+"?):\s*"(LINK_PREVIEW_[A-Z_]+)"/gm,
  ];
  for (const pattern of patterns) for (const match of source.matchAll(pattern)) found.add(match[1]);
  return [...found].filter((code) => !OUT_OF_CATALOG.has(code));
}

describe("message code catalog", () => {
  it("lists every code once, in upper snake case", () => {
    expect(new Set(MESSAGE_CODES).size).toBe(MESSAGE_CODES.length);
    for (const code of MESSAGE_CODES) expect(code).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
  });

  // The other direction, a send site using a code the catalog lacks, fails to compile since the frames are typed.
  it("has no catalog code that no send site uses", () => {
    const used = new Set(SEND_SITES.flatMap((path) => codesIn(readFileSync(new URL(path, import.meta.url), "utf8"))));
    expect(MESSAGE_CODES.filter((code) => !used.has(code))).toEqual([]);
  });
});
