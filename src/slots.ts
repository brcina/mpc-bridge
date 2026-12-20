/** The clip matrix of a copy, as far as writing needs it: which slots hold a clip, and which track is meant. */
import { isDrumTrack, MUSICAL_KINDS, PPQ, type Project, type Track } from "./model.ts";
import type { RawClip, RawProject } from "./raw.ts";

export interface SlotMatrix {
  /** Number of scenes; the scenes are 1 to this number (the MPC has the arrangement as row 0 besides). */
  scenes: number;
  /** Any clip in the slot, also an empty one: `Project.scenes` leaves those out. */
  clipAt(trackName: string, scene: number): RawClip | undefined;
  /** The scenes of a track that hold no clip. */
  free(trackName: string): number[];
}

export function readMatrix(raw: RawProject): SlotMatrix {
  const rows = raw.sharedClipMatrixData ?? [];
  const clipAt = (trackName: string, scene: number): RawClip | undefined =>
    rows[scene - 1]?.clips?.find((c) => c.key === trackName)?.value;
  return {
    scenes: rows.length,
    clipAt,
    free: (trackName) => rows.map((_, i) => i + 1).filter((scene) => clipAt(trackName, scene) === undefined),
  };
}

export type TrackLookup = { kind: "found"; track: Track } | { kind: "unknown"; known: string[] };

/** A track by its exact name among the tracks that carry music; buses and outputs are not meant. */
export function findTrack(project: Project, name: string): TrackLookup {
  const musical = project.tracks.filter((t) => MUSICAL_KINDS.has(t.kind));
  // the MPC gives every track its own name (a second "Lead" becomes "Lead 2"), so the first hit is the only one
  const hit = musical.find((t) => t.name === name);
  if (hit) return { kind: "found", track: hit };
  return { kind: "unknown", known: musical.map((t) => t.name) };
}

/** Only these are written to at first: a plugin that is not a drum machine. */
export const isWritable = (t: Track): boolean => t.kind === "plugin" && !isDrumTrack(t);

/** 4/4 in the current sequence, the only one tried. */
export function isFourFour(project: Project): boolean {
  const seq = project.sequences.find((s) => s.index === project.currentSequenceIndex) ?? project.sequences[0];
  const ts = seq?.timeSignatures ?? [];
  return ts.length === 1 && ts[0]!.beatsPerBar === 4 && ts[0]!.beatLength === PPQ;
}
