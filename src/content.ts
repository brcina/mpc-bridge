/**
 * Clip identity: a fingerprint over the audible notes, and the tracks that play the same notes.
 */
import { createHash } from "node:crypto";
import { playedSpan, type Clip, type Note, type PlayRange } from "./model.ts";

/**
 * Hash of what a clip plays: the played range and the notes inside it at their absolute positions (019/D5), so a
 * shifted copy or another loop differs. Independent of automation, name, colour and events outside the range.
 * "" without notes in the range.
 */
export function fingerprint(
  notes: readonly Note[],
  range: PlayRange,
  bounds?: Pick<Clip, "startPulses" | "endPulses" | "loop">,
): string {
  const span = playedSpan(range);
  const lines = notes
    .filter((n) => !span || (n.time >= span.start && n.time < span.end))
    .map((n) => `n|${n.time}|${n.note}|${n.length}|${n.velocity}|${n.probability}|${n.ratchet}|${n.muted ? 1 : 0}`);
  if (lines.length === 0) return "";
  lines.sort();
  // an unknown range's reason has rounded bars: hash the stored positions instead
  const b = bounds;
  lines.push(
    range.kind === "unknown" && b
      ? `r|unknown|${b.startPulses}|${b.endPulses}|${b.loop.enabled}|${b.loop.startPulses}|${b.loop.endPulses}`
      : `r|${Object.values(range).join("|")}`,
  );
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
