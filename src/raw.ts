/**
 * Loose types for the parts of the raw `.xpj` JSON we read.
 * Only fields we use are listed; everything is optional because the format is reverse-engineered
 * (verified on MPC 3.10.1.12, cross-checked with refs/MPC-project-file-definitions).
 */

export interface RawProject {
  masterTempo?: number;
  masterTempoEnabled?: boolean;
  currentSequence?: number;
  currentTrackIndex?: number;
  engineMode?: string;
  tracks?: RawTrack[];
  sequences?: { key: number; value: RawSequence }[];
  sharedClipMatrixData?: RawScene[];
  /** Every sample of the project; the program lists keep their own copy (not always). */
  samples?: RawSampleEntry[];
  padPerformSettings?: { baseNote?: string; scaleType?: string; startOctave?: number };
}

export interface RawScene {
  name?: string;
  optionalColour?: number;
  /** keyed by track name */
  clips?: { key: string; value: RawClip }[];
}

export interface RawTrack {
  name?: string;
  volume?: number;
  pan?: number;
  mute?: boolean;
  transposition?: number;
  velocityScale?: number;
  colour?: number;
  program?: RawProgram;
}

export interface RawProgram {
  name?: string;
  type?: number;
  keygroup?: { transpose?: number };
  padNoteMap?: { noteForPad?: Record<string, number> };
  /** `coarseTune`, `fineTune`: the program's tune (Program Edit), for all its pads. */
  drum?: { instruments?: RawInstrument[]; coarseTune?: number; fineTune?: number };
  plugin?: { plugin?: { description?: RawPluginDescription; presetName?: string } };
  samples?: RawSampleEntry[];
}

export interface RawSampleEntry {
  name?: string;
  path?: string;
  metadata?: { tempo?: number; rootNote?: number; key?: string };
}

/** `{ value0 … value3 }`: four pad numbers counted from 1, 0 = none. */
export type RawTargets = Partial<Record<"value0" | "value1" | "value2" | "value3", number>>;

export interface RawLayer {
  active?: boolean;
  sampleName?: string;
  sampleFile?: string;
  sliceIndex?: number;
  sampleStart?: number;
  sampleEnd?: number;
  coarseTune?: number;
  fineTune?: number;
  pitch?: number;
  sliceInfo?: { Start?: number; End?: number; LoopMode?: number; NumLoopRepeats?: number };
}

export interface RawInstrument {
  triggerMode?: number;
  monophonic?: boolean;
  polyphony?: number;
  whichMuteGroup?: number;
  muteTargets?: RawTargets;
  simultPlayTargets?: RawTargets;
  warpEnable?: boolean;
  bpmLock?: boolean;
  tempo?: number;
  coarseTune?: number;
  fineTune?: number;
  layersv?: RawLayer[];
}

export interface RawPluginDescription {
  name?: string;
  isInstrument?: boolean;
}

export interface RawSequence {
  name?: string;
  bpm?: number;
  tempoEnable?: boolean;
  lengthBars?: number;
  lengthPulses?: number;
  transposition?: number;
  loop?: boolean;
  loopStartPulses?: number;
  loopEndPulses?: number;
  timeSignatureTrack?: { timeSignatures?: { beatsPerBar: number; beatLength: number; barStart: number }[] };
  /** trackClipMaps[0] is the Arrange row: list of { key: trackName, value: clip } */
  trackClipMaps?: { key: string; value: RawClip }[][];
  /** Parallel arrays of 6 slots; unused slots have bar -1. */
  locators?: { positions?: { bar: number; beat?: number; pulse?: number }[]; names?: string[]; colours?: number[] };
}

export interface RawClip {
  name?: string;
  startPulses?: number;
  endPulses?: number;
  loop?: boolean;
  loopStartPulses?: number;
  loopEndPulses?: number;
  eventList?: { events?: RawEvent[] };
}

export interface RawEvent {
  time: number;
  /** 3 = note, 1 = automation (others not yet seen) */
  type: number;
  muted?: boolean;
  note?: { note: number; velocity: number; length: number; probability?: number; ratchet?: number };
  automation?: { parameter: number; value: number; note: number };
}
