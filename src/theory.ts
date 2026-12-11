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
  Aeolian: [0, 2, 3, 5, 7, 8, 10],
  // recorded from the MPC's pads (Pad Perform type Notes, root C); the MPC saves these as "Chromatic"
  Flamenco: [0, 1, 4, 5, 7, 8, 11],
  Gypsy: [0, 2, 3, 6, 7, 8, 10],
  "Hungarian Gypsy": [0, 2, 3, 6, 7, 8, 11],
  Persian: [0, 1, 4, 5, 6, 8, 11],
  "Major Bebop": [0, 2, 4, 5, 7, 8, 9, 11],
  "Whole Tone": [0, 2, 4, 6, 8, 10],
};

/** Order of the "notes fit" list: the common ones first, then the MPC's list; Aeolian left out (= Natural Minor). */
export const SCALE_ORDER: readonly string[] = [
  "Major",
  "Natural Minor",
  "Harmonic Minor",
  "Pentatonic Major",
  "Pentatonic Minor",
  "Blues",
  "Flamenco",
  "Gypsy",
  "Hungarian Gypsy",
  "Persian",
  "Major Bebop",
  "Whole Tone",
  "Dorian",
  "Phrygian",
  "Lydian",
  "Mixolydian",
  "Locrian",
  "Melodic Minor",
];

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
  /** Scales from `SCALE_ORDER` × roots that hold every sounding pitch class; only with an estimate. */
  fits?: string[];
}

/** Facts about the key of a sequence's arrangement; no verdict. */
export function describeKey(project: Project, seq: Sequence, declared = project.padPerform): KeyFacts {
  return describeKeyOfClips(project, seq.arrangement, seq.timeSignatures[0] ?? DEFAULT_TIME_SIGNATURE, seq, declared);
}

/** The same facts for any clips, e.g. of a scene. */
export function describeKeyOfClips(
  project: Project,
  clips: readonly Clip[],
  sig: TimeSignature,
  seq?: Sequence,
  declared = project.padPerform,
): KeyFacts {
  const entries: { note: Note; track: string; trackIndex: number }[] = [];
  for (const clip of clips) {
    const track = project.tracks[clip.trackIndex];
    if (!track || !MUSICAL_KINDS.has(track.kind) || isDrumTrack(track) || track.mute) continue;
    for (const note of shiftNotes(audibleNotes(clip), pitchShift(track, seq).semitones))
      if (!note.muted) entries.push({ note, track: track.name, trackIndex: track.index });
  }
  const estimate = estimateKey(entries.map((e) => e.note));
  const fits = estimate ? fittingScales(entries.map((e) => e.note)) : undefined;

  const root = declared
    ? PITCH_CLASSES.indexOf((FLATS[declared.root] ?? declared.root) as (typeof PITCH_CLASSES)[number])
    : -1;
  const scale = declared ? SCALES[declared.scale] : undefined;
  if (!declared || root < 0 || !scale)
    return { declared, scaleKnown: !!scale, rootKnown: root >= 0 || !declared, outside: [], estimate, fits };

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
  return { declared, scaleKnown: true, rootKnown: true, outside, estimate, fits };
}

/** Every scale of `SCALE_ORDER` on every root that holds all pitch classes of the notes, e.g. "C Hungarian Gypsy". */
export function fittingScales(notes: readonly Note[]): string[] {
  const pcs = new Set(notes.map((n) => ((n.note % 12) + 12) % 12));
  const out: string[] = [];
  for (const name of SCALE_ORDER) {
    const steps = SCALES[name]!;
    for (let root = 0; root < 12; root++)
      if ([...pcs].every((pc) => steps.includes((pc - root + 12) % 12))) out.push(`${PITCH_CLASSES[root]} ${name}`);
  }
  return out;
}

/** The notes of a key's scale from its root, with sharps: `D# F F# A A# B D`; undefined for an unknown scale or root. */
export function scaleNotes(key: PadPerform): string | undefined {
  const steps = SCALES[key.scale];
  const root = PITCH_CLASSES.indexOf((FLATS[key.root] ?? key.root) as (typeof PITCH_CLASSES)[number]);
  if (!steps || root < 0) return undefined;
  return steps.map((s) => PITCH_CLASSES[(root + s) % 12]).join(" ");
}

/**
 * A key tag in a sequence or scene name: the first `##...##` or `[...]`, e.g. `Verse ##C# Hungarian Gypsy##` (the
 * MPC's keyboard has no square brackets). undefined without one; `error` when it holds no root and scale from the table.
 */
export function keyTag(name: string): { key: PadPerform } | { error: string } | undefined {
  const m = /##(.*?)##|\[([^\]]*)\]/.exec(name);
  if (!m) return undefined;
  const tag = (m[1] ?? m[2]!).trim();
  // the space after the root is optional; "Eblues" is tried as Eb + "lues", then as E + "blues"
  for (const accidental of [1, 0]) {
    const t = new RegExp(`^([A-Ga-g])(${accidental ? "[#b]" : ""})\\s*(.+)$`).exec(tag);
    if (!t) continue;
    const written = t[1]!.toUpperCase() + t[2]!;
    if (!(PITCH_CLASSES as readonly string[]).includes(FLATS[written] ?? written)) continue;
    const wanted = t[3]!.replace(/\s+/g, " ").toLowerCase();
    const scale = Object.keys(SCALES).find((s) => s.toLowerCase() === wanted);
    if (scale) return { key: { root: written, scale } };
  }
  return { error: `key tag "${m[0]}" not read: expected ##root scale## with a scale from the Pad Perform list` };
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
