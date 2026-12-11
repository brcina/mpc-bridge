/**
 * Small music-theory helpers for describing notes to an AI assistant. Estimates, not truth.
 */
import {
  DEFAULT_TIME_SIGNATURE,
  audibleNotes,
  isDrumTrack,
  MUSICAL_KINDS,
  pitchShift,
  pulsesPerBar,
  shiftNotes,
  type Clip,
  type Note,
  type PadPerform,
  type Project,
  type Sequence,
  type TimeSignature,
} from "./model.ts";

export const PITCH_CLASSES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

// Krumhansl-Kessler key profiles
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Pitch-class weights, each note weighted by its length (in pulses, capped at one bar). */
export function pitchClassWeights(notes: readonly Note[]): number[] {
  const w = new Array<number>(12).fill(0);
  for (const n of notes) w[((n.note % 12) + 12) % 12]! += Math.min(Math.max(n.length, 60), 3840);
  return w;
}

function correlation(a: readonly number[], b: readonly number[]): number {
  const mean = (x: readonly number[]) => x.reduce((s, v) => s + v, 0) / x.length;
  const ma = mean(a),
    mb = mean(b);
  let num = 0,
    da = 0,
    db = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]! - ma,
      y = b[i]! - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

export interface KeyEstimate {
  /** e.g. "F# minor" */
  name: string;
  /** Pearson correlation, -1..1. Above ~0.7 is a reasonable fit. */
  score: number;
  /** runner-up, often the relative major/minor */
  alternative: string;
}

/** Krumhansl-Schmuckler key estimate. Returns undefined with fewer than 3 distinct pitch classes. */
export function estimateKey(notes: readonly Note[]): KeyEstimate | undefined {
  const w = pitchClassWeights(notes);
  if (w.filter((v) => v > 0).length < 3) return undefined;
  const results: { name: string; score: number }[] = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    const rot = (p: number[]) => p.map((_, i) => p[(i - tonic + 12) % 12]!);
    results.push({ name: `${PITCH_CLASSES[tonic]} major`, score: correlation(w, rot(MAJOR)) });
    results.push({ name: `${PITCH_CLASSES[tonic]} minor`, score: correlation(w, rot(MINOR)) });
  }
  results.sort((a, b) => b.score - a.score);
  return { name: results[0]!.name, score: results[0]!.score, alternative: results[1]!.name };
}

/** Pitch classes in order of weight, e.g. ["C#", "E", "F#"]. */
export function usedPitchClasses(notes: readonly Note[]): string[] {
  const w = pitchClassWeights(notes);
  return w
    .map((v, i) => ({ v, name: PITCH_CLASSES[i]! }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .map((x) => x.name);
}

const CHORDS: [string, number[]][] = [
  ["", [0, 4, 7]],
  ["m", [0, 3, 7]],
  ["dim", [0, 3, 6]],
  ["aug", [0, 4, 8]],
  ["sus2", [0, 2, 7]],
  ["sus4", [0, 5, 7]],
  ["7", [0, 4, 7, 10]],
  ["maj7", [0, 4, 7, 11]],
  ["m7", [0, 3, 7, 10]],
  ["m7b5", [0, 3, 6, 10]],
  ["dim7", [0, 3, 6, 9]],
  ["mmaj7", [0, 3, 7, 11]],
  ["6", [0, 4, 7, 9]],
  ["m6", [0, 3, 7, 9]],
  ["add9", [0, 2, 4, 7]],
  ["madd9", [0, 2, 3, 7]],
  ["5", [0, 7]],
];

/** Name a set of simultaneous MIDI notes as a chord, e.g. "C#m/E". Undefined if no match. */
export function chordName(midiNotes: readonly number[]): string | undefined {
  const pcs = [...new Set(midiNotes.map((n) => ((n % 12) + 12) % 12))];
  if (pcs.length < 2) return undefined;
  const bass = ((Math.min(...midiNotes) % 12) + 12) % 12;
  for (const [suffix, intervals] of CHORDS) {
    if (intervals.length !== pcs.length) continue;
    for (const root of pcs) {
      const rel = pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b);
      if (rel.every((v, i) => v === intervals[i])) {
        const name = `${PITCH_CLASSES[root]}${suffix}`;
        return bass === root ? name : `${name}/${PITCH_CLASSES[bass]}`;
      }
    }
  }
  return undefined;
}

/**
 * Note length as a fraction of a whole note: 960 → "1/4", 720 → "3/16".
 * Lengths that are not close to a 1/32 grid get a "≈" (292 → "≈1/16"); very short ones "<1/32".
 */
export function lengthName(pulses: number): string {
  const n32 = Math.round(pulses / 120); // 120 pulses = 1/32
  if (n32 <= 0) return "<1/32";
  const approx = Math.abs(n32 * 120 - pulses) > 40 ? "≈" : "";
  let num = n32,
    den = 32;
  while (num % 2 === 0 && den > 1) {
    num /= 2;
    den /= 2;
  }
  return approx + (den === 1 ? `${num}/1` : `${num}/${den}`);
}

// ---------------------------------------------------------------------------------------------
// Declared key (Pad Perform) against the notes
// ---------------------------------------------------------------------------------------------

/** Semitones from the root, by MPC scale name. */
export const SCALES: Readonly<Record<string, readonly number[]>> = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  "Natural Minor": [0, 2, 3, 5, 7, 8, 10],
  "Harmonic Minor": [0, 2, 3, 5, 7, 8, 11],
  "Melodic Minor": [0, 2, 3, 5, 7, 9, 11],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  Lydian: [0, 2, 4, 6, 7, 9, 11],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  Locrian: [0, 1, 3, 5, 6, 8, 10],
  "Pentatonic Major": [0, 2, 4, 7, 9],
  "Pentatonic Minor": [0, 3, 5, 7, 10],
  Blues: [0, 3, 5, 6, 7, 10],
};

const FLATS: Record<string, string> = { Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#" };

export interface OutsideNote {
  pitchClass: string;
  /** Note time outside the scale for this pitch class / all note time, 0..1 */
  share: number;
  /** 1-based, inclusive, merged ranges of bars where the note starts */
  bars: [number, number][];
  tracks: string[];
}

export interface KeyFacts {
  declared?: PadPerform;
  /** False if there is no declared scale or it is not in the table; then `outside` is empty. */
  scaleKnown: boolean;
  /** False if the declared root cannot be mapped to a pitch class; then `outside` is empty. */
  rootKnown: boolean;
  outside: OutsideNote[];
  /** Undefined if there are too few notes. */
  estimate?: KeyEstimate;
}

/** Facts about the key of a sequence's arrangement; no verdict. */
export function describeKey(project: Project, seq: Sequence): KeyFacts {
  return describeKeyOfClips(project, seq.arrangement, seq.timeSignatures[0] ?? DEFAULT_TIME_SIGNATURE, seq);
}

/** The same facts for any clips, e.g. of a scene. */
export function describeKeyOfClips(
  project: Project,
  clips: readonly Clip[],
  sig: TimeSignature,
  seq?: Sequence,
): KeyFacts {
  const declared = project.padPerform;
  const entries: { note: Note; track: string; trackIndex: number }[] = [];
  for (const clip of clips) {
    const track = project.tracks[clip.trackIndex];
    if (!track || !MUSICAL_KINDS.has(track.kind) || isDrumTrack(track) || track.mute) continue;
    for (const note of shiftNotes(audibleNotes(clip), pitchShift(track, seq).semitones))
      if (!note.muted) entries.push({ note, track: track.name, trackIndex: track.index });
  }
  const estimate = estimateKey(entries.map((e) => e.note));

  const root = declared
    ? PITCH_CLASSES.indexOf((FLATS[declared.root] ?? declared.root) as (typeof PITCH_CLASSES)[number])
    : -1;
  const scale = declared ? SCALES[declared.scale] : undefined;
  if (!declared || root < 0 || !scale)
    return { declared, scaleKnown: !!scale, rootKnown: root >= 0 || !declared, outside: [], estimate };

  const ppb = pulsesPerBar(sig);
  const total = entries.reduce((s, e) => s + e.note.length, 0);
  const groups = new Map<number, { length: number; bars: Set<number>; tracks: Map<number, string> }>();
  for (const e of entries) {
    const pc = ((e.note.note % 12) + 12) % 12;
    if (scale.includes((pc - root + 12) % 12)) continue;
    const g = groups.get(pc) ?? { length: 0, bars: new Set<number>(), tracks: new Map<number, string>() };
    g.length += e.note.length;
    g.bars.add(Math.floor(e.note.time / ppb) + 1);
    g.tracks.set(e.trackIndex, e.track);
    groups.set(pc, g);
  }
  const outside = [...groups]
    .map(([pc, g]): OutsideNote => ({
      pitchClass: PITCH_CLASSES[pc]!,
      share: g.length / total,
      bars: mergeBars([...g.bars].sort((a, b) => a - b)),
      tracks: [...g.tracks].sort((a, b) => a[0] - b[0]).map((t) => t[1]),
    }))
    .sort((a, b) => b.share - a.share);
  return { declared, scaleKnown: true, rootKnown: true, outside, estimate };
}

function mergeBars(sorted: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b === last[1] + 1) last[1] = b;
    else out.push([b, b]);
  }
  return out;
}
