/**
 * Raw `.xpj` JSON → song model.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { decodeXpj, type XpjFile } from "./xpj.ts";
import type {
  RawClip,
  RawInstrument,
  RawProgram,
  RawProject,
  RawSampleEntry,
  RawScene,
  RawSequence,
  RawTargets,
  RawTrack,
} from "./raw.ts";
import { fingerprint } from "./content.ts";
import {
  DEFAULT_TIME_SIGNATURE,
  effectiveBpm,
  padLabel,
  playedSpan,
  playRange,
  pulsesPerBar,
  type Clip,
  type Layer,
  type Locator,
  type Note,
  type Pad,
  type PadPerform,
  type Project,
  type SampleInfo,
  type Scene,
  type Sequence,
  type Track,
  type TrackKind,
} from "./model.ts";

const KIND_BY_PROGRAM_TYPE: Record<number, TrackKind> = {
  0: "drum",
  1: "keygroup",
  3: "plugin",
  4: "midi",
  5: "cv",
  6: "audio",
  7: "return",
  8: "submix",
  9: "output",
};

export function loadProject(path: string): Project {
  const project = parseProject(decodeXpj(readFileSync(path)));
  project.name = basename(path).replace(/\.xpj$/i, "");
  return project;
}

export function parseProject(file: XpjFile): Project {
  const raw = file.data as RawProject;
  const projectSamples = new Map<string, RawSampleEntry>();
  for (const smp of raw.samples ?? [])
    if (smp.name?.trim() && !projectSamples.has(smp.name.trim())) projectSamples.set(smp.name.trim(), smp);
  const tracks = (raw.tracks ?? []).map((t, i) => parseTrack(t, i, projectSamples));
  const indexByName = new Map<string, number>();
  for (const t of tracks) if (!indexByName.has(t.name)) indexByName.set(t.name, t.index);

  const sequences = (raw.sequences ?? []).map((s) => parseSequence(s.key, s.value, indexByName));
  const masterTempo = raw.masterTempo ?? 120;
  const masterTempoEnabled = raw.masterTempoEnabled ?? false;
  const currentSequenceIndex = raw.currentSequence ?? 0;
  const current = sequences.find((s) => s.index === currentSequenceIndex) ?? sequences[0];

  return {
    firmware: file.header.firmware,
    bpm: effectiveBpm({ masterTempo, masterTempoEnabled }, current),
    masterTempo,
    masterTempoEnabled,
    currentSequenceIndex,
    currentTrackIndex: raw.currentTrackIndex ?? 0,
    engineMode: raw.engineMode,
    tracks,
    sequences,
    scenes: (raw.sharedClipMatrixData ?? []).flatMap((r, i) => parseScene(r, i + 1, indexByName, current)),
    padPerform: parsePadPerform(raw.padPerformSettings),
    padPerformMissing: !raw.padPerformSettings?.baseNote || !raw.padPerformSettings.scaleType,
    padPerformChromatic: raw.padPerformSettings?.scaleType === "Chromatic",
    sampleFiles: { get: () => "missing" },
  };
}

function parsePadPerform(raw: RawProject["padPerformSettings"]): PadPerform | undefined {
  if (!raw?.baseNote || !raw.scaleType || raw.scaleType === "Chromatic") return undefined;
  return { root: raw.baseNote, scale: raw.scaleType };
}

function parseScene(raw: RawScene, number: number, indexByName: Map<string, number>, first?: Sequence): Scene[] {
  const clips = (raw.clips ?? [])
    .map((e) => parseClip(e.key, e.value, indexByName, number))
    .filter((c) => c.fingerprint !== "");
  if (clips.length === 0) return [];
  const ppb = pulsesPerBar(first?.timeSignatures[0] ?? DEFAULT_TIME_SIGNATURE);
  // the last bar any clip plays (019/D6); an unknown range counts up to its last note
  const end = Math.max(...clips.map((c) => playedSpan(playRange(c))?.end ?? c.notes[c.notes.length - 1]!.time + 1));
  return [
    { number, name: raw.name ?? String(number), colour: raw.optionalColour, clips, lengthBars: Math.ceil(end / ppb) },
  ];
}

function parseTrack(raw: RawTrack, index: number, projectSamples: ReadonlyMap<string, RawSampleEntry>): Track {
  const program: RawProgram = raw.program ?? {};
  const programType = program.type ?? -1;
  const kind = KIND_BY_PROGRAM_TYPE[programType] ?? "unknown";
  const desc = program.plugin?.plugin?.description;

  const pads = kind === "drum" ? parsePads(program) : [];
  return {
    index,
    name: raw.name ?? `Track ${index + 1}`,
    kind,
    programType,
    programName: program.name ?? "",
    mute: raw.mute ?? false,
    volume: raw.volume ?? 1,
    pan: raw.pan ?? 0.5,
    transposition: raw.transposition ?? 0,
    keygroupTranspose: kind === "keygroup" ? (program.keygroup?.transpose ?? 0) : 0,
    velocityScale: raw.velocityScale ?? 1,
    plugin: desc?.name ? { name: desc.name, preset: program.plugin?.plugin?.presetName || undefined } : undefined,
    pads,
    samples: trackSamples(program, pads, projectSamples),
  };
}

const sampleInfo = (s: RawSampleEntry): SampleInfo => ({
  name: s.name!.trim(),
  tempo: s.metadata?.tempo,
  rootNote: s.metadata?.rootNote,
  key: s.metadata?.key || undefined,
});

/** The program's samples; a drum sample the program does not list is taken from the project's list (many programs have none). */
function trackSamples(
  program: RawProgram,
  pads: readonly Pad[],
  projectSamples: ReadonlyMap<string, RawSampleEntry>,
): SampleInfo[] {
  const out = (program.samples ?? []).filter((s) => s.name?.trim()).map(sampleInfo);
  const known = new Set(out.map((s) => s.name));
  for (const pad of pads) {
    for (const name of pad.sampleNames) {
      const entry = projectSamples.get(name);
      if (entry && !known.has(name)) {
        known.add(name);
        out.push(sampleInfo(entry));
      }
    }
  }
  return out;
}

const targets = (t: RawTargets | undefined): number[] =>
  [t?.value0, t?.value1, t?.value2, t?.value3]
    .filter((v): v is number => typeof v === "number" && v > 0)
    .map((v) => v - 1);

function parseLayer(l: NonNullable<RawInstrument["layersv"]>[number]): Layer {
  const file = l.sampleFile?.trim();
  return {
    sampleName: l.sampleName!.trim(),
    ...(file && { sampleFile: file }),
    sliceIndex: l.sliceIndex ?? 129,
    start: l.sliceInfo?.Start ?? 0,
    end: l.sliceInfo?.End ?? 0,
    sampleTrim: (l.sampleStart ?? 0) !== 0 || (l.sampleEnd ?? 0) !== 0,
    loopMode: l.sliceInfo?.LoopMode ?? 0,
    loopRepeats: l.sliceInfo?.NumLoopRepeats ?? 0,
    // fineTune is in cents; the MPC stores the sum in semitones as `pitch`
    tune: l.pitch ?? (l.coarseTune ?? 0) + (l.fineTune ?? 0) / 100,
  };
}

function parsePads(program: RawProgram): Pad[] {
  const notes = program.padNoteMap?.noteForPad ?? {};
  const instruments = program.drum?.instruments ?? [];
  // fineTune is in cents, coarseTune in semitones (here and for each pad)
  const programTune = (program.drum?.coarseTune ?? 0) + (program.drum?.fineTune ?? 0) / 100;
  const pads: Pad[] = [];
  instruments.forEach((inst, index) => {
    const layers = (inst.layersv ?? []).filter((l) => l.active !== false && l.sampleName?.trim()).map(parseLayer);
    if (layers.length === 0) return;
    pads.push({
      index,
      label: padLabel(index),
      note: notes[`value${index}`] ?? 36 + index,
      sampleNames: layers.map((l) => l.sampleName),
      triggerMode: inst.triggerMode ?? 0,
      monophonic: inst.monophonic ?? false,
      polyphony: inst.polyphony ?? 0,
      muteGroup: inst.whichMuteGroup ?? 0,
      muteTargets: targets(inst.muteTargets),
      simultTargets: targets(inst.simultPlayTargets),
      warp: inst.warpEnable ?? false,
      bpmSync: inst.bpmLock ?? false,
      tempo: inst.tempo ?? 0,
      tune: programTune + (inst.coarseTune ?? 0) + (inst.fineTune ?? 0) / 100,
      layers,
    });
  });
  return pads;
}

function parseSequence(index: number, raw: RawSequence, indexByName: Map<string, number>): Sequence {
  const arrangement = (raw.trackClipMaps?.[0] ?? []).map((e) => parseClip(e.key, e.value, indexByName));
  arrangement.sort((a, b) => a.trackIndex - b.trackIndex);
  const lengthBars = raw.lengthBars ?? 0;

  return {
    index,
    name: raw.name ?? `Sequence ${index + 1}`,
    transposition: raw.transposition ?? 0,
    bpm: raw.bpm ?? 120,
    tempoEnabled: raw.tempoEnable ?? true,
    lengthBars,
    lengthPulses: raw.lengthPulses ?? 0,
    loop: {
      enabled: raw.loop ?? true,
      startPulses: raw.loopStartPulses ?? 0,
      endPulses: raw.loopEndPulses ?? raw.lengthPulses ?? 0,
    },
    timeSignatures: raw.timeSignatureTrack?.timeSignatures ?? [DEFAULT_TIME_SIGNATURE],
    arrangement,
    ...parseLocators(raw.locators, lengthBars),
  };
}

function parseLocators(
  raw: RawSequence["locators"],
  lengthBars: number,
): { locators: Locator[]; locatorNotices: string[] } {
  const byBar = new Map<number, Locator>();
  const locatorNotices: string[] = [];
  (raw?.positions ?? []).forEach((pos, i) => {
    if (pos.bar < 0 || pos.bar >= lengthBars) return;
    const loc: Locator = { name: raw?.names?.[i] ?? String(i + 1), bar: pos.bar + 1, slot: i + 1 };
    const kept = byBar.get(loc.bar);
    if (kept)
      locatorNotices.push(
        `locators ${kept.slot} "${kept.name}" and ${loc.slot} "${loc.name}" are both at bar ${loc.bar}`,
      );
    else byBar.set(loc.bar, loc);
  });
  return { locators: [...byBar.values()].sort((a, b) => a.bar - b.bar), locatorNotices };
}

/** `scene` is absent for an Arrange clip; it decides how the clip's range plays (019/D3). */
function parseClip(trackName: string, raw: RawClip, indexByName: Map<string, number>, scene?: number): Clip {
  const events = raw.eventList?.events ?? [];
  const notes: Note[] = [];
  let automationEventCount = 0;
  for (const e of events) {
    if (e.type === 3 && e.note) {
      const velocity = Math.max(0, Math.min(127, Math.round(e.note.velocity * 127)));
      notes.push({
        time: e.time,
        note: e.note.note,
        velocity,
        length: e.note.length,
        probability: e.note.probability ?? 100,
        ratchet: e.note.ratchet ?? 1,
        // velocity 0 does not sound either
        muted: (e.muted ?? false) || velocity === 0,
      });
    } else if (e.type === 1 && e.automation) {
      automationEventCount++;
    }
  }
  notes.sort((a, b) => a.time - b.time || a.note - b.note);

  const startPulses = raw.startPulses ?? 0;
  const endPulses = raw.endPulses ?? 0;
  const clip: Clip = {
    trackName,
    trackIndex: indexByName.get(trackName) ?? -1,
    name: raw.name ?? trackName,
    startPulses,
    endPulses,
    loop: {
      enabled: raw.loop ?? false,
      startPulses: raw.loopStartPulses ?? startPulses,
      endPulses: raw.loopEndPulses ?? endPulses,
    },
    notes,
    automationEventCount,
    fingerprint: "",
    ...(scene !== undefined ? { scene } : {}),
  };
  clip.fingerprint = fingerprint(notes, playRange(clip), clip);
  return clip;
}
