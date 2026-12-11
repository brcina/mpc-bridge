/**
 * Pads of a drum kit: names, grid row labels and selection by label or name.
 */
import type { Pad, Track } from "./model.ts";

/**
 * Shorten pad sample names by dropping words shared by most pads of the kit:
 * "TrapSoul-Kick-JS Pure Love Kick" → "Kick", "TrapSoul-Hat-JS Pure Love Hat 2" → "Hat 2".
 */
export function shortPadNames(names: readonly string[]): string[] {
  const split = (s: string) => s.split(/[\s\-_]+/).filter(Boolean);
  const counts = new Map<string, number>();
  for (const n of names)
    for (const w of new Set(split(n).map((x) => x.toLowerCase()))) counts.set(w, (counts.get(w) ?? 0) + 1);
  const common = (w: string) => names.length >= 3 && (counts.get(w.toLowerCase()) ?? 0) >= names.length * 0.6;
  return names.map((n) => {
    const words = split(n).filter((w) => !common(w));
    const dedup = words.filter((w, i) => i === 0 || w.toLowerCase() !== words[i - 1]!.toLowerCase());
    return dedup.join(" ") || n;
  });
}

/** Shortened first-layer name of every listed pad, by pad index. Always computed from the whole kit. */
export function padNames(track: Track): Map<number, string> {
  const short = shortPadNames(track.pads.map((p) => p.sampleNames[0] ?? p.label));
  return new Map(track.pads.map((p, i) => [p.index, short[i]!]));
}

/** `A01 Kick`, or `A01 ST Hit +3 layers` when the pad has more than one layer. */
export function padTitle(track: Track, pad: Pad): string {
  const others = pad.sampleNames.length - 1;
  const layers = others > 0 ? ` +${others} layer${others === 1 ? "" : "s"}` : "";
  return `${pad.label} ${padNames(track).get(pad.index) ?? pad.label}${layers}`;
}

/** Grid row label per note: all pads on the note in pad order, joined by " / ". */
export function rowLabels(track: Track): Map<number, string> {
  const byNote = new Map<number, string[]>();
  for (const p of track.pads) byNote.set(p.note, [...(byNote.get(p.note) ?? []), padTitle(track, p)]);
  return new Map([...byNote].map(([note, titles]) => [note, titles.join(" / ")]));
}

/** Pad index of a label like `A01`, `a1`, `H16`; undefined for anything else. */
export function parsePadLabel(text: string): number | undefined {
  const m = /^([A-H])0?([1-9]|1[0-6])$/i.exec(text.trim());
  return m ? (m[1]!.toUpperCase().charCodeAt(0) - 65) * 16 + Number(m[2]) - 1 : undefined;
}

export interface PadSelection {
  /** The selected pads, in pad order. */
  pads: Pad[];
  /** MIDI notes of the selected pads. */
  notes: ReadonlySet<number>;
  /** Notes of the selection that more than one listed pad of the kit is on. */
  shared: ReadonlyMap<number, Pad[]>;
}

export interface PadFocus extends PadSelection {
  track: Track;
}

/** Pads by label or by exact name (short name or the name of any layer's sample), case ignored. */
export function selectPads(track: Track, refs: readonly string[]): PadSelection | { unknown: string[] } {
  const names = padNames(track);
  const selected = new Set<Pad>();
  const unknown: string[] = [];
  const seen = new Set<string>();
  for (const raw of refs) {
    const ref = raw.trim();
    const index = parsePadLabel(ref);
    const q = ref.toLowerCase();
    const hits =
      index !== undefined
        ? track.pads.filter((p) => p.index === index)
        : track.pads.filter(
            (p) => names.get(p.index)!.toLowerCase() === q || p.sampleNames.some((s) => s.toLowerCase() === q),
          );
    const key = index !== undefined ? `#${index}` : q;
    if (hits.length === 0 && !seen.has(key)) {
      seen.add(key);
      unknown.push(ref);
    }
    for (const p of hits) selected.add(p);
  }
  if (unknown.length) return { unknown };
  const pads = track.pads.filter((p) => selected.has(p));
  const notes = new Set(pads.map((p) => p.note));
  const shared = new Map<number, Pad[]>();
  for (const note of notes) {
    const onNote = track.pads.filter((p) => p.note === note);
    if (onNote.length > 1) shared.set(note, onNote);
  }
  return { pads, notes, shared };
}

/** `A01 Kick, A02 Snare, …` for messages. */
export function padList(track: Track): string {
  return track.pads.map((p) => padTitle(track, p)).join(", ");
}
