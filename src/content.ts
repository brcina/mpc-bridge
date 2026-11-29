/**
 * Clip identity: a fingerprint over the audible notes, and the tracks that play the same notes.
 */
import { createHash } from "node:crypto";
import type { Clip, Note } from "./model.ts";

/** Hash of the audible notes of a clip; independent of automation, name, colour and events past the end. */
export function fingerprint(notes: readonly Note[], range: { start: number; end: number }): string {
  const lines = notes
    .filter((n) => n.time >= range.start && n.time < range.end)
    .map((n) => `n|${n.time - range.start}|${n.note}|${n.length}|${n.velocity}|${n.probability}|${n.ratchet}|${n.muted ? 1 : 0}`);
  if (lines.length === 0) return "";
  lines.sort();
  return createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
}

/**
 * Tracks that play the same notes as an earlier track (in track order): track name → name of that earlier track.
 * Usually intended (layering, e.g. Bass and Sub with different instruments).
 */
export function sameNotes(clips: readonly Clip[]): Map<string, string> {
  const firstByPrint = new Map<string, string>();
  const same = new Map<string, string>();
  for (const c of [...clips].sort((a, b) => a.trackIndex - b.trackIndex)) {
    if (!c.fingerprint) continue;
    const first = firstByPrint.get(c.fingerprint);
    if (first === undefined) firstByPrint.set(c.fingerprint, c.trackName);
    else same.set(c.trackName, first);
  }
  return same;
}
