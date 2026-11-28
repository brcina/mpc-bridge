/**
 * Raw `.xpj` JSON → song model.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { decodeXpj, type XpjFile } from "./xpj.ts";
import type { RawClip, RawProgram, RawProject, RawSequence, RawTrack } from "./raw.ts";
import { padLabel, type Clip, type Note, type Pad, type Project, type Sequence, type Track, type TrackKind } from "./model.ts";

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
  const tracks = (raw.tracks ?? []).map(parseTrack);
  const indexByName = new Map<string, number>();
  for (const t of tracks) if (!indexByName.has(t.name)) indexByName.set(t.name, t.index);

  const sequences = (raw.sequences ?? []).map((s) => parseSequence(s.key, s.value, indexByName));
  const masterTempo = raw.masterTempo ?? 120;
  const masterTempoEnabled = raw.masterTempoEnabled ?? false;
  const currentSequenceIndex = raw.currentSequence ?? 0;
  const current = sequences.find((s) => s.index === currentSequenceIndex) ?? sequences[0];

  return {
    firmware: file.header.firmware,
    bpm: !masterTempoEnabled && current?.tempoEnabled ? current.bpm : masterTempo,
    masterTempo,
    masterTempoEnabled,
    currentSequenceIndex,
    currentTrackIndex: raw.currentTrackIndex ?? 0,
    engineMode: raw.engineMode,
    tracks,
    sequences,
  };
}

function parseTrack(raw: RawTrack, index: number): Track {
  const program: RawProgram = raw.program ?? {};
  const programType = program.type ?? -1;
  const kind = KIND_BY_PROGRAM_TYPE[programType] ?? "unknown";
  const desc = program.plugin?.plugin?.description;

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
    plugin: desc?.name ? { name: desc.name, manufacturer: desc.manufacturerName, category: desc.category } : undefined,
    pads: kind === "drum" ? parsePads(program) : [],
    samples: (program.samples ?? [])
      .filter((s) => s.name)
      .map((s) => ({ name: s.name!, tempo: s.metadata?.tempo, rootNote: s.metadata?.rootNote, key: s.metadata?.key || undefined })),
  };
}

function parsePads(program: RawProgram): Pad[] {
  const notes = program.padNoteMap?.noteForPad ?? {};
  const instruments = program.drum?.instruments ?? [];
  const pads: Pad[] = [];
  instruments.forEach((inst, index) => {
    const sampleNames = (inst.layersv ?? [])
      .filter((l) => l.active !== false && l.sampleName)
      .map((l) => l.sampleName!.trim());
    if (sampleNames.length === 0) return;
    pads.push({ index, label: padLabel(index), note: notes[`value${index}`] ?? 36 + index, sampleNames });
  });
  return pads;
}

function parseSequence(index: number, raw: RawSequence, indexByName: Map<string, number>): Sequence {
  const clips: Clip[] = [];
  (raw.trackClipMaps ?? []).forEach((row, rowIndex) => {
    for (const entry of row) clips.push(parseClip(rowIndex, entry.key, entry.value, indexByName));
  });
  clips.sort((a, b) => a.row - b.row || a.trackIndex - b.trackIndex);

  return {
    index,
    name: raw.name ?? `Sequence ${index + 1}`,
    bpm: raw.bpm ?? 120,
    tempoEnabled: raw.tempoEnable ?? true,
    lengthBars: raw.lengthBars ?? 0,
    lengthPulses: raw.lengthPulses ?? 0,
    loop: { enabled: raw.loop ?? true, startPulses: raw.loopStartPulses ?? 0, endPulses: raw.loopEndPulses ?? raw.lengthPulses ?? 0 },
    timeSignatures: raw.timeSignatureTrack?.timeSignatures ?? [{ beatsPerBar: 4, beatLength: 960, barStart: 0 }],
    clips,
  };
}

function parseClip(row: number, trackName: string, raw: RawClip, indexByName: Map<string, number>): Clip {
  const events = raw.eventList?.events ?? [];
  const notes: Note[] = [];
  let automationEventCount = 0;
  for (const e of events) {
    if (e.type === 3 && e.note) {
      notes.push({
        time: e.time,
        note: e.note.note,
        velocity: Math.max(1, Math.min(127, Math.round(e.note.velocity * 127))),
        length: e.note.length,
        probability: e.note.probability ?? 100,
        ratchet: e.note.ratchet ?? 1,
        muted: e.muted ?? false,
      });
    } else if (e.type === 1) {
      automationEventCount++;
    }
  }
  notes.sort((a, b) => a.time - b.time || a.note - b.note);

  const startPulses = raw.startPulses ?? 0;
  const endPulses = raw.endPulses ?? 0;
  return {
    row,
    trackName,
    trackIndex: indexByName.get(trackName) ?? -1,
    name: raw.name ?? trackName,
    startPulses,
    endPulses,
    loop: { enabled: raw.loop ?? false, startPulses: raw.loopStartPulses ?? startPulses, endPulses: raw.loopEndPulses ?? endPulses },
    notes,
    automationEventCount,
  };
}
