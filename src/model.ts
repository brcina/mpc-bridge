/**
 * Song model: what an AI assistant needs to talk about a song. Built from a raw `.xpj` by `parse.ts`.
 * Times are in MPC pulses (ticks): 960 per quarter note.
 */

import type { SampleFiles } from "./samples.ts";

export const PPQ = 960;

export type TrackKind =
  "drum" | "keygroup" | "plugin" | "midi" | "cv" | "audio" | "return" | "submix" | "output" | "unknown";

/** Track kinds that carry musical content (as opposed to mixer buses and outputs). */
export const MUSICAL_KINDS: ReadonlySet<TrackKind> = new Set(["drum", "keygroup", "plugin", "midi", "cv", "audio"]);

export interface Project {
  /** File name without `.xpj`, if known. */
  name?: string;
  firmware: string;
  /** Tempo that is actually in effect for the current sequence. */
  bpm: number;
  masterTempo: number;
  masterTempoEnabled: boolean;
  currentSequenceIndex: number;
  currentTrackIndex: number;
  engineMode?: string;
  tracks: Track[];
  sequences: Sequence[];
  /** Clip matrix rows with audible notes, shared by all sequences. */
  scenes: Scene[];
  /** Declared key, a hint (notes outside it are allowed). Absent if none is set (Chromatic) or the setting is missing. */
  padPerform?: PadPerform;
  /** True if the Pad Perform settings are missing or incomplete in the file, so the key is unknown. */
  padPerformMissing: boolean;
  /**
   * `scaleType` is "Chromatic": Chromatic, or one of the seven scales the MPC saves as "Chromatic" (Blues, Flamenco,
   * Gypsy, Hungarian Gypsy, Persian, Major Bebop, Whole Tone), so the key is unknown.
   */
  padPerformChromatic: boolean;
  /** Where the sample files (WAV headers) are looked up; every file is `missing` until the loader sets it. */
  sampleFiles: SampleFiles;
}

export interface PadPerform {
  /** e.g. "C#" */
  root: string;
  /** MPC scale name, e.g. "Natural Minor" */
  scale: string;
}

export interface Scene {
  /** 1-based, as in the UI (8 rows by default, can be more) */
  number: number;
  name: string;
  colour?: number;
  /** Only clips with audible notes. */
  clips: Clip[];
  lengthBars: number;
}

export interface Locator {
  name: string;
  /** 1-based */
  bar: number;
  /** 1..6 */
  slot: number;
}

export interface Track {
  index: number;
  name: string;
  kind: TrackKind;
  programType: number;
  programName: string;
  mute: boolean;
  /** 0..1 (MPC fader position) */
  volume: number;
  /** 0 = left, 0.5 = centre, 1 = right */
  pan: number;
  transposition: number;
  /** Global transpose of a keygroup program; 0 for other kinds. */
  keygroupTranspose: number;
  /** Track Velocity as a factor (0.7 = 70 %). */
  velocityScale: number;
  plugin?: PluginInfo;
  /** Drum programs: pads that have at least one sample. */
  pads: Pad[];
  /** Samples referenced by the program (drum/keygroup), with metadata if present. */
  samples: SampleInfo[];
}

export interface PluginInfo {
  name: string;
  /** Name of the loaded preset; the sound may have been changed since. */
  preset?: string;
}

export interface Pad {
  /** 0-based pad index (A01 = 0, pad 16 of bank A = 15, B01 = 16 …) */
  index: number;
  /** MPC pad label, e.g. "A01" */
  label: string;
  /** MIDI note that triggers this pad */
  note: number;
  sampleNames: string[];
  /** 0 one shot, 1 note off, 2 note on, 3 toggle; other values kept as read. */
  triggerMode: number;
  monophonic: boolean;
  polyphony: number;
  /** 0 = off */
  muteGroup: number;
  /** Pad indexes (value − 1), zeros dropped. */
  muteTargets: number[];
  /** Same, for Simultaneous Play. */
  simultTargets: number[];
  warp: boolean;
  /** `bpmLock` */
  bpmSync: boolean;
  /** Pad BPM */
  tempo: number;
  /** Tune in semitones of the program (Program Edit) plus the pad's own: coarse + fine / 100 each. */
  tune: number;
  /** Active layers with a sample, in order. */
  layers: Layer[];
}

export interface Layer {
  sampleName: string;
  sampleFile?: string;
  sliceIndex: number;
  /** `sliceInfo.Start`, in frames */
  start: number;
  /** `sliceInfo.End`, the last frame; 0 = to the end of the file */
  end: number;
  /** `sampleStart` or `sampleEnd` not 0 (never seen) */
  sampleTrim: boolean;
  /** `sliceInfo.LoopMode`, 0 = off */
  loopMode: number;
  /** `sliceInfo.NumLoopRepeats`, 0 = endless */
  loopRepeats: number;
  /** Layer tune in semitones: `pitch`, which is coarse + fine / 100. */
  tune: number;
}

export interface SampleInfo {
  name: string;
  tempo?: number;
  rootNote?: number;
  key?: string;
}

export interface TimeSignature {
  beatsPerBar: number;
  /** pulses per beat: 960 = quarter, 480 = eighth */
  beatLength: number;
  barStart: number;
}

export interface Sequence {
  index: number;
  name: string;
  /** Sequence transpose in semitones. */
  transposition: number;
  bpm: number;
  tempoEnabled: boolean;
  lengthBars: number;
  lengthPulses: number;
  loop: LoopRange;
  timeSignatures: TimeSignature[];
  /** The Arrange clips, one per track. */
  arrangement: Clip[];
  /** Used locators inside the sequence, sorted by bar. */
  locators: Locator[];
  locatorNotices: string[];
}

export interface LoopRange {
  enabled: boolean;
  startPulses: number;
  endPulses: number;
}

export interface Clip {
  trackName: string;
  /** Index into Project.tracks, -1 if the name does not resolve */
  trackIndex: number;
  name: string;
  startPulses: number;
  endPulses: number;
  loop: LoopRange;
  /** All note events, sorted by time then pitch. Includes events outside the clip range. */
  notes: Note[];
  automationEventCount: number;
  /** Identity of the audible notes; "" if there are none. */
  fingerprint: string;
  /** Scene number for scene clips, absent for the arrangement. */
  scene?: number;
}

export interface Note {
  /** pulses from the start of the clip's content (not from the clip's start point) */
  time: number;
  /** MIDI note number */
  note: number;
  /** 0..127; 0 counts as muted */
  velocity: number;
  /** pulses */
  length: number;
  /** 0..100 */
  probability: number;
  ratchet: number;
  /** Muted on the MPC, or velocity 0. */
  muted: boolean;
  /** The written length when `length` was cut at the loop end of a looped clip (`audibleNotes`); absent otherwise. */
  writtenLength?: number;
}

/**
 * Which part of a clip plays (spec 019, ADR 0003). Pulses from the start of the clip's content.
 * Confirmed on the device 2026-12-05 and 2026-12-11.
 */
export type PlayRange =
  /** Scene clip, loop on: start → loopEnd once, then loopStart → loopEnd repeats; `endPulses` is ignored. */
  | { kind: "looped"; start: number; loopStart: number; loopEnd: number }
  /** Scene clip with loop off, or Arrange clip: start → end once. */
  | { kind: "once"; start: number; end: number }
  /** No decision covers the stored values; `reason` is shown, e.g. "start bar 3 not before loop end bar 2". */
  | { kind: "unknown"; reason: string };

/** The part of a clip that plays (019/D1–D4a). A clip without `scene` is an Arrange clip. */
export function playRange(
  clip: Pick<Clip, "startPulses" | "endPulses" | "loop" | "scene">,
  sig: TimeSignature = DEFAULT_TIME_SIGNATURE,
): PlayRange {
  const ppb = pulsesPerBar(sig);
  const at = (p: number) => Math.floor(p / ppb) + 1;
  const endBar = (p: number) => Math.ceil(p / ppb);
  const { startPulses: start, endPulses: end, loop } = clip;
  if (clip.scene === undefined) {
    // the loop of an Arrange clip is a copy of the sequence loop (019/D3)
    if (start > 0) return { kind: "unknown", reason: `Arrange clip starts at bar ${at(start)} (not checked)` };
    if (start >= end)
      return { kind: "unknown", reason: `start bar ${at(start)} not before clip end bar ${endBar(end)}` };
    return { kind: "once", start, end };
  }
  if (loop.enabled) {
    if (loop.startPulses >= loop.endPulses) {
      return {
        kind: "unknown",
        reason: `loop start bar ${at(loop.startPulses)} not before loop end bar ${endBar(loop.endPulses)}`,
      };
    }
    if (start >= loop.endPulses)
      return { kind: "unknown", reason: `start bar ${at(start)} not before loop end bar ${endBar(loop.endPulses)}` };
    return { kind: "looped", start, loopStart: loop.startPulses, loopEnd: loop.endPulses };
  }
  if (start >= end) return { kind: "unknown", reason: `start bar ${at(start)} not before clip end bar ${endBar(end)}` };
  return { kind: "once", start, end };
}

/** Everything that plays: [min(start, loop start), loop end) or [start, end); undefined when unknown. */
export function playedSpan(r: PlayRange): { start: number; end: number } | undefined {
  if (r.kind === "looped") return { start: Math.min(r.start, r.loopStart), end: r.loopEnd };
  if (r.kind === "once") return { start: r.start, end: r.end };
  return undefined;
}

/**
 * Notes that sound when the clip plays: inside the played span (`playedSpan`), by note start. Events outside it are
 * kept by the MPC but not played (ADR 0003). With an unknown range all notes count, as all are shown (019/D4a).
 * In a looped clip a note sounds at most to the loop end: its `length` is cut there and `writtenLength` keeps the
 * written one (heard on the MPC).
 */
export function audibleNotes(clip: Clip): Note[] {
  const range = playRange(clip);
  const span = playedSpan(range);
  if (!span) return [...clip.notes];
  const inside = clip.notes.filter((n) => n.time >= span.start && n.time < span.end);
  if (range.kind !== "looped") return inside;
  const end = range.loopEnd;
  return inside.map((n) => (n.time + n.length > end ? { ...n, length: end - n.time, writtenLength: n.length } : n));
}

export const DEFAULT_TIME_SIGNATURE: TimeSignature = { beatsPerBar: 4, beatLength: PPQ, barStart: 0 };

/** Tempo in effect for a sequence: master tempo if enabled, otherwise the sequence's own if enabled. */
export function effectiveBpm(
  p: Pick<Project, "masterTempo" | "masterTempoEnabled">,
  seq?: Pick<Sequence, "bpm" | "tempoEnabled">,
): number {
  return !p.masterTempoEnabled && seq?.tempoEnabled ? seq.bpm : p.masterTempo;
}

/**
 * Plugin instruments that are drum machines, as name patterns; `*` matches any text (e.g. "DrumSynth:Multi",
 * "DrumSynth:HiHat"). Extend when a new one shows up.
 */
export const DRUM_PLUGINS: readonly string[] = ["DrumSynth:*"];

const DRUM_PLUGIN_PATTERNS = DRUM_PLUGINS.map(
  (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i"),
);

/** Drum kits, and tracks whose plugin matches `DRUM_PLUGINS`. The track name is not looked at. */
export function isDrumTrack(t: Track): boolean {
  const plugin = t.plugin?.name ?? "";
  return t.kind === "drum" || (t.kind === "plugin" && DRUM_PLUGIN_PATTERNS.some((re) => re.test(plugin)));
}

export interface PitchShift {
  semitones: number;
  /** Set when a shift inside the instrument or outside gear is not read. */
  unread?: "plugin" | "external" | "keygroup";
}

/** The shift that applies to a track's written notes: track, keygroup Global and sequence transpose. */
export function pitchShift(t: Track, seq?: Pick<Sequence, "transposition">): PitchShift {
  if (isDrumTrack(t)) return { semitones: 0 };
  const sum = t.transposition + (seq?.transposition ?? 0);
  switch (t.kind) {
    case "keygroup":
      return { semitones: sum + t.keygroupTranspose, unread: "keygroup" };
    case "plugin":
      return { semitones: sum, unread: "plugin" };
    case "midi":
    case "cv":
      return { semitones: sum, unread: "external" };
    default:
      return { semitones: 0 };
  }
}

/** Copies of the notes, moved by the shift; everything else stays. */
export function shiftNotes(notes: readonly Note[], semitones: number): Note[] {
  return semitones === 0 ? [...notes] : notes.map((n) => ({ ...n, note: n.note + semitones }));
}

export function pulsesPerBar(ts: TimeSignature): number {
  return ts.beatsPerBar * ts.beatLength;
}

/** A range of bars, 1-based and inclusive (e.g. bars 17–32 of a sequence). */
export interface BarRange {
  fromBar: number;
  toBar: number;
}

/** The bars a clip plays, as the output shows them; for an unknown range, the bars of its notes. */
export function clipBars(
  c: Pick<Clip, "startPulses" | "endPulses" | "loop" | "scene" | "notes">,
  sig: TimeSignature,
): BarRange {
  const ppb = pulsesPerBar(sig);
  const span = playedSpan(playRange(c, sig)) ?? notesSpan(c.notes);
  const fromBar = Math.floor(span.start / ppb) + 1;
  return { fromBar, toBar: Math.max(fromBar, Math.ceil(span.end / ppb)) };
}

/** From the first note's start to just after the last note's start; [0, 1) without notes. */
function notesSpan(notes: readonly Note[]): { start: number; end: number } {
  if (notes.length === 0) return { start: 0, end: 1 };
  return { start: notes[0]!.time, end: notes[notes.length - 1]!.time + 1 };
}

/** 1-based "bar.beat.tick" position, like the MPC shows it (single time signature assumed). */
export function formatPosition(pulses: number, ts: TimeSignature = DEFAULT_TIME_SIGNATURE): string {
  const bar = Math.floor(pulses / pulsesPerBar(ts));
  const rest = pulses - bar * pulsesPerBar(ts);
  const beat = Math.floor(rest / ts.beatLength);
  const tick = rest - beat * ts.beatLength;
  return `${bar + 1}.${beat + 1}.${String(tick).padStart(3, "0")}`;
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

/** MIDI note → name with octave, MPC convention C3 = 60. */
export function noteName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 2}`;
}

export function padLabel(index: number): string {
  const bank = String.fromCharCode("A".charCodeAt(0) + Math.floor(index / 16));
  return `${bank}${String((index % 16) + 1).padStart(2, "0")}`;
}
