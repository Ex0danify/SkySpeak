const OPUS_RTPMAP = /^a=rtpmap:(\d+) opus\/48000/i;
const FMTP = /^a=fmtp:(\d+)/;
const RTPMAP = /^a=rtpmap:(\d+) /;

/** Sets fmtp parameters on every Opus payload type, adding the fmtp line where the SDP has none. */
export function setOpusFmtpParameters(sdp: string, parameters: Readonly<Record<string, string>>): string {
  const lines = sdp.split(/\r?\n/);
  const opusTypes = new Set(lines.flatMap((line) => OPUS_RTPMAP.exec(line)?.[1] ?? []));
  const typesWithFmtp = new Set<string>();
  const merged = lines.map((line) => {
    const match = FMTP.exec(line);
    const type = match?.[1];
    if (!match || !type || !opusTypes.has(type)) return line;
    typesWithFmtp.add(type);
    return `a=fmtp:${type} ${mergeParameters(line.slice(match[0].length), parameters)}`;
  });
  return merged
    .flatMap((line) => {
      const type = RTPMAP.exec(line)?.[1];
      if (!type || !opusTypes.has(type) || typesWithFmtp.has(type)) return [line];
      return [line, `a=fmtp:${type} ${mergeParameters("", parameters)}`];
    })
    .join("\r\n");
}

function mergeParameters(existing: string, parameters: Readonly<Record<string, string>>): string {
  const values = new Map<string, string>();
  for (const pair of existing.split(";")) {
    const [key = "", ...value] = pair.split("=");
    if (key.trim()) values.set(key.trim(), value.join("=").trim());
  }
  for (const [key, value] of Object.entries(parameters)) values.set(key, value);
  return [...values].map(([key, value]) => (value ? `${key}=${value}` : key)).join(";");
}
