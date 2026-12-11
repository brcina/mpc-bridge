/**
 * Song model: what an AI assistant needs to talk about a song. Built from a raw `.xpj` by `parse.ts`.
 * Times are in MPC pulses (ticks): 960 per quarter note.
 */

import type { SampleFiles } from "./samples.ts";

export const PPQ = 960;

export type TrackKind =
  | "drum"
  | "keygroup"
  | "plugin"
  | "midi"
  | "cv"
  | "audio"
  | "return"
  | "submix"
  | "output"
  | "unknown";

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
  /** Pad coarse or fine tune not 0. */
  tuned: boolean;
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
  /** Layer coarse tune, fine tune or pitch not 0. */
  tuned: boolean;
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
  /** pulses from clip start */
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
}

/**
 * Notes that sound when the clip plays: inside [startPulses, end), where end is the loop end if the
 * clip loops, otherwise the clip end. Events beyond that are kept by the MPC but not played.
 * Confirmed on device 2026-11-28 (Berlin-35 "Lead 2": no notes in range → silent).
 */
export function audibleNotes(clip: Clip): Note[] {
  const { start, end } = playRange(clip);
  return clip.notes.filter((n) => n.time >= start && n.time < end);
}

/** Whether the loop ends before the clip does. */
export function isLooped(clip: Pick<Clip, "endPulses" | "loop">): boolean {
  return clip.loop.enabled && clip.loop.endPulses < clip.endPulses;
}

/** The part of a clip that plays: [start, loop end or clip end). */
export function playRange(clip: Pick<Clip, "startPulses" | "endPulses" | "loop">): { start: number; end: number } {
  return { start: clip.startPulses, end: isLooped(clip) ? clip.loop.endPulses : clip.endPulses };
}

export const DEFAULT_TIME_SIGNATURE: TimeSignature = { beatsPerBar: 4, beatLength: PPQ, barStart: 0 };

/** Tempo in effect for a sequence: master tempo if enabled, otherwise the sequence's own if enabled. */
export function effectiveBpm(p: Pick<Project, "masterTempo" | "masterTempoEnabled">, seq?: Pick<Sequence, "bpm" | "tempoEnabled">): number {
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

/** The bars a clip plays, as the output shows them. */
export function clipBars(c: Pick<Clip, "startPulses" | "endPulses" | "loop">, sig: TimeSignature): BarRange {
  const ppb = pulsesPerBar(sig);
  const r = playRange(c);
  return { fromBar: Math.floor(r.start / ppb) + 1, toBar: Math.max(Math.floor(r.start / ppb) + 1, Math.ceil(r.end / ppb)) };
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
