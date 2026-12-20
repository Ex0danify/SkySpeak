// The binary frames on the voice socket. From the browser they are `tag | payload`, to the browser
// `codec | clientId (u16, big endian) | Opus packet`.

export const AUDIO_SAMPLE_RATE = 48_000;
/** Samples per channel in one 20 ms frame. */
export const AUDIO_FRAME_SAMPLES = 960;

export const UPLINK_TAG_PCM = 0;
export const UPLINK_TAG_OPUS_VOICE = 4;
/** A PCM payload is exactly one frame of mono Int16, little endian. */
export const UPLINK_PCM_BYTES = AUDIO_FRAME_SAMPLES * 2;
/** A 20 ms Opus voice frame is a few hundred bytes, so anything larger is not a single frame. */
export const MAX_UPLINK_OPUS_BYTES = 1_024;

export const DOWNLINK_HEADER_BYTES = 3;

const CODEC_OPUS_MUSIC = 5;

/** TeamSpeak's Opus Music is stereo, voice is mono. */
export function opusChannelsForCodec(codec: number): 1 | 2 {
  return codec === CODEC_OPUS_MUSIC ? 2 : 1;
}

/** Writes into the frame the caller allocated, so the hot path allocates nothing extra. */
export function writeDownlinkHeader(frame: Uint8Array, codec: number, clientId: number): void {
  frame[0] = codec;
  frame[1] = clientId >> 8;
  frame[2] = clientId & 0xff;
}

export interface DownlinkFrame<Data extends ArrayBufferLike> {
  codec: number;
  clientId: number;
  /** A view into the received frame, not a copy. */
  payload: Uint8Array<Data>;
}

/** Returns nothing for a frame without a payload, there is nothing to play then. */
export function parseDownlinkFrame<Data extends ArrayBufferLike>(frame: Uint8Array<Data>): DownlinkFrame<Data> | undefined {
  if (frame.length <= DOWNLINK_HEADER_BYTES) return undefined;
  return { codec: frame[0]!, clientId: (frame[1]! << 8) | frame[2]!, payload: frame.subarray(DOWNLINK_HEADER_BYTES) };
}
