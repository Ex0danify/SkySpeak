// TeamSpeak's security level is the number of zero bits at the start of SHA1(publicKey ‖ offset), read from the low bit of each
// byte. Raising it means trying offsets until one has enough, about 2^level tries on average. A hand-rolled SHA-1 reuses the
// state after the public key for every offset, which is several times faster than hashing each candidate from scratch.

export interface OffsetSearchRequest {
  publicKey: string;
  level: number;
  /** First offset to try, decimal. */
  start: string;
  count: number;
}

export interface OffsetSearchResult {
  /** The offset that reaches the level, or null when none in the chunk does. */
  offset: string | null;
}

const INITIAL_STATE = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
const DIGIT_ZERO = 48;
const DIGIT_NINE = 57;

interface Prefix {
  /** The SHA-1 state after the whole 64-byte blocks of the public key. */
  state: Int32Array;
  /** Public key bytes left over after those blocks. */
  tail: Uint8Array;
  length: number;
}

function compress(state: Int32Array, bytes: Uint8Array, at: number, words: Int32Array): void {
  for (let index = 0; index < 16; index++) {
    const byte = at + index * 4;
    words[index] = (bytes[byte] << 24) | (bytes[byte + 1] << 16) | (bytes[byte + 2] << 8) | bytes[byte + 3];
  }
  for (let index = 16; index < 80; index++) {
    const mixed = words[index - 3] ^ words[index - 8] ^ words[index - 14] ^ words[index - 16];
    words[index] = (mixed << 1) | (mixed >>> 31);
  }
  let a = state[0];
  let b = state[1];
  let c = state[2];
  let d = state[3];
  let e = state[4];
  let next: number;
  // One loop per round function, branch-free inside, roughly 20 % faster than choosing per round. `>>> 0` keeps each sum
  // a 32-bit integer, which V8 runs far faster than the float it would otherwise grow into.
  for (let round = 0; round < 20; round++) {
    next = (((a << 5) | (a >>> 27)) + ((b & c) | (~b & d)) + 0x5a827999 + e + words[round]) >>> 0;
    e = d;
    d = c;
    c = (b << 30) | (b >>> 2);
    b = a;
    a = next;
  }
  for (let round = 20; round < 40; round++) {
    next = (((a << 5) | (a >>> 27)) + (b ^ c ^ d) + 0x6ed9eba1 + e + words[round]) >>> 0;
    e = d;
    d = c;
    c = (b << 30) | (b >>> 2);
    b = a;
    a = next;
  }
  // 0x8f1bbcdc and 0xca62c1d6 as signed 32-bit values.
  for (let round = 40; round < 60; round++) {
    next = (((a << 5) | (a >>> 27)) + ((b & c) | (b & d) | (c & d)) - 0x70e44324 + e + words[round]) >>> 0;
    e = d;
    d = c;
    c = (b << 30) | (b >>> 2);
    b = a;
    a = next;
  }
  for (let round = 60; round < 80; round++) {
    next = (((a << 5) | (a >>> 27)) + (b ^ c ^ d) - 0x359d3e2a + e + words[round]) >>> 0;
    e = d;
    d = c;
    c = (b << 30) | (b >>> 2);
    b = a;
    a = next;
  }
  // Int32Array stores wrap to 32 bits by themselves.
  state[0] += a;
  state[1] += b;
  state[2] += c;
  state[3] += d;
  state[4] += e;
}

function preparePrefix(publicKey: string): Prefix {
  const bytes = new TextEncoder().encode(publicKey);
  const state = Int32Array.from(INITIAL_STATE);
  const words = new Int32Array(80);
  const whole = bytes.length - (bytes.length % 64);
  for (let at = 0; at < whole; at += 64) compress(state, bytes, at, words);
  return { state, tail: bytes.slice(whole), length: bytes.length };
}

/** Zero bits at the start of a SHA-1 digest, counted the way TeamSpeak does. */
export function zeroBits(digest: Int32Array): number {
  for (let index = 0; index < 20; index++) {
    const byte = (digest[index >> 2] >>> (24 - 8 * (index & 3))) & 0xff;
    if (byte !== 0) return index * 8 + 31 - Math.clz32(byte & -byte);
  }
  return 160;
}

/** SHA-1 of the public key followed by `digits`, into `digest`. `block` already holds the prefix tail. */
function hashWithOffset(prefix: Prefix, digits: number[], block: Uint8Array, digest: Int32Array, words: Int32Array): void {
  let at = prefix.tail.length;
  for (const digit of digits) block[at++] = digit;
  block[at++] = 0x80;
  const end = at + 8 <= 64 ? 64 : 128;
  block.fill(0, at, end);
  const bits = (prefix.length + digits.length) * 8;
  block[end - 4] = bits >>> 24;
  block[end - 3] = (bits >>> 16) & 0xff;
  block[end - 2] = (bits >>> 8) & 0xff;
  block[end - 1] = bits & 0xff;
  digest.set(prefix.state);
  compress(digest, block, 0, words);
  if (end === 128) compress(digest, block, 64, words);
}

function increment(digits: number[]): void {
  let index = digits.length - 1;
  while (index >= 0 && digits[index] === DIGIT_NINE) digits[index--] = DIGIT_ZERO;
  if (index < 0) digits.unshift(DIGIT_ZERO + 1);
  else digits[index]++;
}

/** A level function for one public key, taking the offset as ASCII digits. Its buffers are reused on every call. */
function levelHasher(publicKey: string): (digits: number[]) => number {
  const prefix = preparePrefix(publicKey);
  // Room for the tail, a 40 digit offset and the padding, which is two blocks at most.
  const block = new Uint8Array(128);
  block.set(prefix.tail);
  const digest = new Int32Array(5);
  const words = new Int32Array(80);
  return (digits) => {
    hashWithOffset(prefix, digits, block, digest, words);
    return zeroBits(digest);
  };
}

const asciiDigits = (offset: string): number[] => Array.from(new TextEncoder().encode(offset));

/** The security level of `offset` (decimal) for `publicKey`. */
export function securityLevel(publicKey: string, offset: string): number {
  return levelHasher(publicKey)(asciiDigits(offset));
}

/** The first offset of `count` from `start` on whose level reaches `level`, or null. */
export function findLevelOffset({ publicKey, level, start, count }: OffsetSearchRequest): string | null {
  const levelOf = levelHasher(publicKey);
  const digits = asciiDigits(start);
  for (let tried = 0; tried < count; tried++) {
    if (levelOf(digits) >= level) return String.fromCodePoint(...digits);
    increment(digits);
  }
  return null;
}
