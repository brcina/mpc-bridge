/**
 * WAV headers: sample rate, length and Chop slices of a sample file, from its first bytes.
 */

export interface WavInfo {
  rate: number;
  /** From the `data` chunk size; undefined when the chunk header is not in the bytes read. */
  frames?: number;
  /** Chop slices `[start, end)` in frames, by slice number, from the MPC's `atem` chunk; undefined without one. */
  slices?: [number, number][];
}

/**
 * How many bytes of every sample file are read: the MPC writes its chunks (`atem` with the Chop slices up to about
 * 12 KB) before the `data` chunk.
 */
export const HEADER_BYTES = 16384;

/** PCM, IEEE float, extensible. */
const FORMATS = new Set([1, 3, 0xfffe]);

const tag = (b: Uint8Array, at: number) => String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);

/** Reads the RIFF chunks in order; undefined when it is no WAV the MPC plays or there is no `fmt ` chunk. */
export function parseWavHeader(bytes: Uint8Array): WavInfo | undefined {
  if (bytes.length < 12 || tag(bytes, 0) !== "RIFF" || tag(bytes, 8) !== "WAVE") return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let rate: number | undefined;
  let blockAlign = 0;
  let slices: [number, number][] | undefined;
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
    } else if (id === "atem" && body + size <= bytes.length) {
      slices = parseSlices(bytes.subarray(body, body + size));
    } else if (id === "data") {
      if (rate === undefined || rate === 0) return undefined;
      return {
        rate,
        ...(blockAlign > 0 && { frames: Math.floor(size / blockAlign) }),
        ...(slices && { slices }),
      };
    }
    pos = body + size + (size % 2);
  }
  // the slices do not need the data chunk: keep them when it lies past the bytes read
  return rate ? { rate, ...(slices && { slices }) } : undefined;
}

/** `"Slice N": {"Start", "End"}` of the MPC's `atem` JSON, as written after a Chop; undefined when there are none. */
function parseSlices(body: Uint8Array): [number, number][] | undefined {
  let value: Record<string, unknown>;
  try {
    const text = new TextDecoder().decode(body).replace(/\0+$/, "");
    value = (JSON.parse(text) as { value0?: Record<string, unknown> }).value0 ?? {};
  } catch {
    return undefined;
  }
  const count = value["Num slices"];
  if (typeof count !== "number" || count <= 0) return undefined;
  const slices: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const s = value[`Slice ${i}`] as { Start?: unknown; End?: unknown } | undefined;
    // a slice must have frames; one without ends the list, so its length stays unknown
    if (typeof s?.Start !== "number" || typeof s.End !== "number" || s.End <= s.Start)
      return slices.length ? slices : undefined;
    slices.push([s.Start, s.End]);
  }
  return slices;
}
