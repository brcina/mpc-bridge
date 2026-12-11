/**
 * WAV headers: sample rate and length of a sample file, from its first bytes.
 */

export interface WavInfo {
  rate: number;
  /** From the `data` chunk size; undefined when the chunk header is not in the bytes read. */
  frames?: number;
}

/** PCM, IEEE float, extensible. */
const FORMATS = new Set([1, 3, 0xfffe]);

const tag = (b: Uint8Array, at: number) => String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);

/** Reads the RIFF chunks in order; undefined when it is no WAV the MPC plays or there is no `fmt ` chunk. */
export function parseWavHeader(bytes: Uint8Array): WavInfo | undefined {
  if (bytes.length < 12 || tag(bytes, 0) !== "RIFF" || tag(bytes, 8) !== "WAVE") return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let rate: number | undefined;
  let blockAlign = 0;
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const id = tag(bytes, pos);
    const size = view.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === "fmt ") {
      if (body + 16 > bytes.length) return undefined;
      if (!FORMATS.has(view.getUint16(body, true))) return undefined;
      rate = view.getUint32(body + 4, true);
      blockAlign = view.getUint16(body + 12, true);
    } else if (id === "data") {
      if (rate === undefined || rate === 0) return undefined;
      return blockAlign > 0 ? { rate, frames: Math.floor(size / blockAlign) } : { rate };
    }
    pos = body + size + (size % 2);
  }
  return rate ? { rate } : undefined;
}
