const OPUS_RTPMAP = /^a=rtpmap:(\d+) opus\/48000/i;
const FMTP = /^a=fmtp:(\d+)/;
const RTPMAP = /^a=rtpmap:(\d+) /;
const STEREO = "stereo=1";

/**
 * Chrome and Safari size their Opus decoder from their own SDP and default to mono, which would downmix TeamSpeak music.
 * An offer that already asks for stereo (Firefox) is returned as generated, since browsers may refuse an edited SDP.
 */
export function requestStereoOpus(sdp: string): string {
  const lines = sdp.split(/\r?\n/);
  const opusTypes = new Set(lines.flatMap((line) => OPUS_RTPMAP.exec(line)?.[1] ?? []));
  if (opusTypes.size > 0 && [...opusTypes].every((type) => asksForStereo(lines, type))) return sdp;
  const typesWithFmtp = new Set<string>();
  const updated = lines.map((line) => {
    const match = FMTP.exec(line);
    const type = match?.[1];
    if (!match || !type || !opusTypes.has(type)) return line;
    typesWithFmtp.add(type);
    const kept = line
      .slice(match[0].length)
      .split(";")
      .map((parameter) => parameter.trim())
      .filter((parameter) => parameter && !parameter.startsWith("stereo="));
    return `a=fmtp:${type} ${[...kept, STEREO].join(";")}`;
  });
  return updated
    .flatMap((line) => {
      const type = RTPMAP.exec(line)?.[1];
      return type && opusTypes.has(type) && !typesWithFmtp.has(type) ? [line, `a=fmtp:${type} ${STEREO}`] : [line];
    })
    .join("\r\n");
}

function asksForStereo(lines: readonly string[], type: string): boolean {
  const prefix = `a=fmtp:${type} `;
  const fmtp = lines.find((line) => line.startsWith(prefix));
  return (
    fmtp
      ?.slice(prefix.length)
      .split(";")
      .some((parameter) => parameter.trim() === STEREO) ?? false
  );
}
