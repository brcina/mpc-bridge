/**
 * Low-level `.xpj` codec (MPC OS 3.x project file).
 *
 * Layout: gzip( 5 header lines "\n"-terminated + one JSON document `{ "data": {...} }` ).
 * Header lines seen on MPC 3.10.1.12: ACVS, <firmware>, SerialisableProjectData, json, <platform>.
 *
 * Read-only for now. Writing needs a lexeme-preserving JSON codec (floats must keep their decimal
 * point, see refs/mpcsample/src/xpj/jsonLossless.ts).
 */
import { gunzipSync } from "node:zlib";

export interface XpjHeader {
  magic: string;
  firmware: string;
  objectType: string;
  encoding: string;
  platform: string;
}

export interface XpjFile {
  header: XpjHeader;
  /** The raw `data` object. Shape is described loosely in `raw.ts`. */
  data: Record<string, unknown>;
}

export class XpjFormatError extends Error {}

export function decodeXpj(bytes: Uint8Array): XpjFile {
  let text: string;
  try {
    text = gunzipSync(bytes).toString("utf8");
  } catch (err) {
    throw new XpjFormatError(`not a gzip-compressed .xpj: ${(err as Error).message}`);
  }

  const lines: string[] = [];
  let pos = 0;
  for (let i = 0; i < 5; i++) {
    const nl = text.indexOf("\n", pos);
    if (nl < 0) throw new XpjFormatError(`header truncated after ${i} lines`);
    lines.push(text.slice(pos, nl).trim());
    pos = nl + 1;
  }
  const [magic, firmware, objectType, encoding, platform] = lines as [string, string, string, string, string];
  if (magic !== "ACVS") throw new XpjFormatError(`unexpected magic ${JSON.stringify(magic)}`);
  if (encoding !== "json") throw new XpjFormatError(`unsupported encoding ${JSON.stringify(encoding)}`);

  const doc = JSON.parse(text.slice(pos)) as { data?: Record<string, unknown> };
  if (!doc || typeof doc.data !== "object" || doc.data === null) {
    throw new XpjFormatError("JSON payload has no `data` object");
  }
  return { header: { magic, firmware, objectType, encoding, platform }, data: doc.data };
}
