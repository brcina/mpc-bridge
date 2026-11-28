/**
 * Song model → compact text for an AI assistant (and humans in the terminal).
 * Output text is German.
 */
import {
  MUSICAL_KINDS,
  PPQ,
  audibleNotes,
  formatPosition,
  noteName,
  pulsesPerBar,
  type Clip,
  type Note,
  type Project,
  type Sequence,
  type TimeSignature,
  type Track,
} from "./model.ts";
import { chordName, estimateKey, lengthName, usedPitchClasses } from "./theory.ts";

// ---------------------------------------------------------------------------------------------
// Lookup helpers
// ---------------------------------------------------------------------------------------------

export function musicalTracks(p: Project): Track[] {
  return p.tracks.filter((t) => MUSICAL_KINDS.has(t.kind));
}

/** Find a track by 1-based number or by name (exact, then prefix, then substring; case-insensitive). */
export function resolveTrack(p: Project, ref: string | number): Track | undefined {
  const tracks = musicalTracks(p);
  const num = typeof ref === "number" ? ref : /^\d+$/.test(ref.trim()) ? Number(ref) : NaN;
  if (!Number.isNaN(num)) return p.tracks[num - 1];
  const q = String(ref).trim().toLowerCase();
  return (
    tracks.find((t) => t.name.toLowerCase() === q) ??
    tracks.find((t) => t.name.toLowerCase().startsWith(q)) ??
    tracks.find((t) => t.name.toLowerCase().includes(q))
  );
}

export function resolveSequence(p: Project, ref?: string | number): Sequence | undefined {
  if (ref === undefined) return p.sequences.find((s) => s.index === p.currentSequenceIndex) ?? p.sequences[0];
  const num = typeof ref === "number" ? ref : /^\d+$/.test(ref.trim()) ? Number(ref) : NaN;
  if (!Number.isNaN(num)) return p.sequences.find((s) => s.index === num - 1);
  const q = String(ref).trim().toLowerCase();
  return p.sequences.find((s) => s.name.toLowerCase() === q) ?? p.sequences.find((s) => s.name.toLowerCase().includes(q));
}

export function clipsFor(seq: Sequence, track: Track): Clip[] {
  return seq.clips.filter((c) => c.trackIndex === track.index);
}

/** Drum kits, and plugin instruments that are drum machines (e.g. AIR "DrumSynth:Multi"). */
export function isDrumTrack(t: Track): boolean {
  return t.kind === "drum" || (t.kind === "plugin" && /drum/i.test(`${t.plugin?.name ?? ""} ${t.name}`));
}

function ts(seq: Sequence): TimeSignature {
  return seq.timeSignatures[0] ?? { beatsPerBar: 4, beatLength: PPQ, barStart: 0 };
}

/** The part of a clip that plays: [start, loopEnd or end). */
function playRange(c: Clip): { start: number; end: number; looped: boolean } {
  const looped = c.loop.enabled && c.loop.endPulses < c.endPulses;
  return { start: c.startPulses, end: looped ? c.loop.endPulses : c.endPulses, looped };
}

function barRange(c: Clip, seq: Sequence): string {
  const ppb = pulsesPerBar(ts(seq));
  const r = playRange(c);
  const from = Math.floor(r.start / ppb) + 1;
  const to = Math.ceil(r.end / ppb);
  const range = from === to ? `Takt ${from}` : `Takt ${from}–${to}`;
  return r.looped ? `${range} (Loop, Clip ist ${Math.ceil(c.endPulses / ppb)} Takte lang)` : range;
}

function trackDescription(t: Track): string {
  if (t.plugin) return `Plugin ${t.plugin.name}${t.plugin.manufacturer ? ` (${t.plugin.manufacturer})` : ""}`;
  if (t.kind === "drum") return `Drum-Kit, ${t.pads.length} Pads`;
  const names: Record<string, string> = { keygroup: "Keygroup", midi: "MIDI", cv: "CV", audio: "Audio" };
  return names[t.kind] ?? t.kind;
}

function noteRange(notes: readonly Note[]): string {
  if (notes.length === 0) return "";
  const lo = Math.min(...notes.map((n) => n.note));
  const hi = Math.max(...notes.map((n) => n.note));
  return lo === hi ? noteName(lo) : `${noteName(lo)}–${noteName(hi)}`;
}

// ---------------------------------------------------------------------------------------------
// Pad names
// ---------------------------------------------------------------------------------------------

/**
 * Shorten pad sample names by dropping words shared by most pads of the kit:
 * "TrapSoul-Kick-JS Pure Love Kick" → "Kick", "TrapSoul-Hat-JS Pure Love Hat 2" → "Hat 2".
 */
export function shortPadNames(names: readonly string[]): string[] {
  const split = (s: string) => s.split(/[\s\-_]+/).filter(Boolean);
  const counts = new Map<string, number>();
  for (const n of names) for (const w of new Set(split(n).map((x) => x.toLowerCase()))) counts.set(w, (counts.get(w) ?? 0) + 1);
  const common = (w: string) => names.length >= 3 && (counts.get(w.toLowerCase()) ?? 0) >= names.length * 0.6;
  return names.map((n) => {
    const words = split(n).filter((w) => !common(w));
    const dedup = words.filter((w, i) => i === 0 || w.toLowerCase() !== words[i - 1]!.toLowerCase());
    return dedup.join(" ") || n;
  });
}

function padNamesByNote(t: Track): Map<number, string> {
  const map = new Map<number, string>();
  const short = shortPadNames(t.pads.map((p) => p.sampleNames[0] ?? p.label));
  t.pads.forEach((p, i) => {
    if (!map.has(p.note)) map.set(p.note, `${p.label} ${short[i]}`);
  });
  return map;
}

// ---------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------

export function renderOverview(p: Project, seqRef?: string | number): string {
  const seq = resolveSequence(p, seqRef);
  const out: string[] = [];
  out.push(`# ${p.name ?? "Projekt"}`);
  const sig = seq ? `${ts(seq).beatsPerBar}/${(4 * PPQ) / ts(seq).beatLength}` : "";
  out.push(`MPC ${p.firmware} · ${seq?.tempoEnabled && !p.masterTempoEnabled ? seq.bpm : p.bpm} BPM · ${sig}`);
  if (!seq) return out.join("\n") + "\n(keine Sequenz)";

  const current = seq.index === p.currentSequenceIndex ? " (aktuell ausgewählt)" : "";
  out.push(
    `Sequenz ${seq.index + 1} von ${p.sequences.length}: "${seq.name}"${current}, ${seq.lengthBars} Takte` +
      (seq.loop.enabled ? `, Loop Takt ${Math.floor(seq.loop.startPulses / pulsesPerBar(ts(seq))) + 1}–${Math.ceil(seq.loop.endPulses / pulsesPerBar(ts(seq)))}` : ""),
  );

  const tracks = musicalTracks(p);
  const melodic = tracks
    .filter((t) => !isDrumTrack(t) && !t.mute)
    .flatMap((t) => clipsFor(seq, t).flatMap(audibleNotes));
  const key = estimateKey(melodic);
  if (key) out.push(`Tonart geschätzt aus den Noten: ${key.name} (Alternative: ${key.alternative}, Übereinstimmung ${key.score.toFixed(2)})`);

  const sampleKeys = new Map<string, number>();
  for (const t of tracks) for (const s of t.samples) if (s.key && s.key !== "C Major") sampleKeys.set(s.key, (sampleKeys.get(s.key) ?? 0) + 1);
  if (sampleKeys.size) {
    const list = [...sampleKeys].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n}×)`);
    out.push(`Tonart laut Sample-Metadaten: ${list.slice(0, 3).join(", ")}${list.length > 3 ? ` (+${list.length - 3} weitere)` : ""}`);
  }

  out.push("", "Spuren (Nr · Name · Instrument · hörbare Noten in dieser Sequenz):");
  const nameW = Math.min(36, Math.max(...tracks.map((t) => t.name.length)));
  const descW = Math.max(...tracks.map((t) => trackDescription(t).length));
  for (const t of tracks) {
    const notes = clipsFor(seq, t).flatMap(audibleNotes);
    let detail = "";
    if (notes.length === 0) detail = "spielt hier nicht";
    else if (t.kind === "drum") {
      const names = padNamesByNote(t);
      const used = [...new Set(notes.map((n) => n.note))].map((n) => names.get(n)?.replace(/^\S+ /, "") ?? noteName(n));
      detail = used.slice(0, 6).join(", ") + (used.length > 6 ? " …" : "");
    } else if (isDrumTrack(t)) detail = `Drums auf ${new Set(notes.map((n) => n.note)).size} Noten`;
    else detail = `${noteRange(notes)}, Töne ${usedPitchClasses(notes).join(" ")}`;
    const flags = [t.mute ? "STUMM" : "", t.index === p.currentTrackIndex ? "◀ ausgewählt" : ""].filter(Boolean).join(" ");
    out.push(
      `${String(t.index + 1).padStart(3)}  ${t.name.slice(0, nameW).padEnd(nameW)}  ${trackDescription(t).padEnd(descW)}  ${String(notes.length).padStart(3)}  ${detail}${flags ? "  " + flags : ""}`,
    );
  }

  const others = p.sequences.filter((s) => s.index !== seq.index);
  if (others.length) {
    out.push("", "Weitere Sequenzen: " + others.map((s) => `${s.index + 1} "${s.name}" (${s.lengthBars} Takte, ${s.bpm} BPM)`).join(", "));
  }
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Single track
// ---------------------------------------------------------------------------------------------

export interface TrackRenderOptions {
  /** Grid resolution for drums: steps per bar (16 or 32). Default: automatic. */
  steps?: 16 | 32;
}

export function renderTrack(p: Project, track: Track, seq: Sequence, opts: TrackRenderOptions = {}): string {
  const clips = clipsFor(seq, track);
  const out: string[] = [];
  out.push(`## ${track.name} · ${trackDescription(track)} · Sequenz ${seq.index + 1} "${seq.name}" · ${seq.bpm} BPM`);
  if (track.mute) out.push("Spur ist STUMM geschaltet.");
  if (clips.length === 0) return [...out, "Kein Clip in dieser Sequenz."].join("\n");

  for (const clip of clips) {
    const notes = audibleNotes(clip);
    const hidden = clip.notes.length - notes.length;
    if (clips.length > 1) out.push("", `### Zeile ${clip.row + 1}: ${clip.name}`);
    out.push(
      `Bereich: ${barRange(clip, seq)} · ${notes.length} Noten` +
        (hidden ? ` · ${hidden} weitere Noten hinter dem Clip-Ende (spielen nicht)` : "") +
        (clip.automationEventCount ? ` · ${clip.automationEventCount} Automation-Events` : ""),
    );
    if (notes.length === 0) continue;
    out.push(isDrumTrack(track) ? renderDrumGrid(track, clip, seq, opts) : renderMelodic(clip, seq));
  }
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Melodic: notes per bar, simultaneous notes as chords
// ---------------------------------------------------------------------------------------------

function beatPos(pulses: number, sig: TimeSignature): string {
  const pos = formatPosition(pulses, sig).split(".");
  return pos[2] === "000" ? pos[1]! : `${pos[1]}.${pos[2]}`;
}

function noteFlags(n: Note): string {
  return [n.probability < 100 ? `p${n.probability}%` : "", n.ratchet > 1 ? `r${n.ratchet}` : "", n.muted ? "stumm" : ""]
    .filter(Boolean)
    .map((f) => " " + f)
    .join("");
}

export function renderMelodic(clip: Clip, seq: Sequence): string {
  const notes = audibleNotes(clip);
  const sig = ts(seq);
  const ppb = pulsesPerBar(sig);
  const key = estimateKey(notes);
  const out: string[] = [];
  out.push(
    `Tonumfang ${noteRange(notes)} · Töne nach Gewicht: ${usedPitchClasses(notes).join(" ")}` + (key ? ` · klingt nach ${key.name}` : ""),
  );
  out.push("Format: Beat[.Tick] Note(n) Länge vVelocity — Beat 1–4, Tick 0–959, C3 = MIDI 60");

  const byTime = new Map<number, Note[]>();
  for (const n of notes) byTime.set(n.time, [...(byTime.get(n.time) ?? []), n]);
  const byBar = new Map<number, string[]>();
  for (const [time, group] of [...byTime].sort((a, b) => a[0] - b[0])) {
    const bar = Math.floor(time / ppb) + 1;
    let item: string;
    if (group.length === 1) {
      const n = group[0]!;
      item = `${beatPos(time, sig)} ${noteName(n.note)} ${lengthName(n.length)} v${n.velocity}${noteFlags(n)}`;
    } else {
      const sorted = [...group].sort((a, b) => a.note - b.note);
      const chord = chordName(sorted.map((n) => n.note));
      const lens = [...new Set(sorted.map((n) => lengthName(n.length)))];
      const vel = Math.round(sorted.reduce((s, n) => s + n.velocity, 0) / sorted.length);
      item = `${beatPos(time, sig)} [${sorted.map((n) => noteName(n.note)).join(" ")}]${chord ? " " + chord : ""} ${lens.join(",")} v${vel}`;
    }
    byBar.set(bar, [...(byBar.get(bar) ?? []), item]);
  }
  for (const [bar, items] of [...byBar].sort((a, b) => a[0] - b[0])) out.push(`Takt ${bar}: ${items.join(" · ")}`);
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Drums: step grid, one row per pad / note
// ---------------------------------------------------------------------------------------------

const ON_GRID_TOLERANCE = 20; // pulses

function chooseSteps(notes: readonly Note[], ppb: number): 16 | 32 {
  const off = (step: number) => notes.filter((n) => {
    const d = n.time % step;
    return Math.min(d, step - d) > ON_GRID_TOLERANCE;
  }).length;
  const s16 = ppb / 16, s32 = ppb / 32;
  return off(s16) > notes.length * 0.15 && off(s32) < off(s16) / 2 ? 32 : 16;
}

function cell(v: number): string {
  return v >= 100 ? "X" : v >= 60 ? "x" : "o";
}

export function renderDrumGrid(track: Track, clip: Clip, seq: Sequence, opts: TrackRenderOptions = {}): string {
  const notes = audibleNotes(clip);
  const sig = ts(seq);
  const ppb = pulsesPerBar(sig);
  const steps = opts.steps ?? chooseSteps(notes, ppb);
  const stepLen = ppb / steps;
  const range = playRange(clip);
  const firstBar = Math.floor(range.start / ppb);
  const bars = Math.max(1, Math.ceil(range.end / ppb) - firstBar);
  const barsPerLine = steps === 32 ? 2 : 4;

  const names = track.kind === "drum" ? padNamesByNote(track) : new Map<number, string>();
  const rowNotes = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
  const label = (note: number) => names.get(note) ?? noteName(note);
  const labelW = Math.max(...rowNotes.map((n) => label(n).length));

  // grid[note][step] = max velocity, plus markers for ratchets
  const grid = new Map<number, number[]>();
  const ratchet = new Map<number, Set<number>>();
  const offGrid: Note[] = [];
  for (const n of notes) {
    const rel = n.time - firstBar * ppb;
    const idx = Math.round(rel / stepLen);
    if (Math.abs(rel - idx * stepLen) > ON_GRID_TOLERANCE) offGrid.push(n);
    if (idx < 0 || idx >= bars * steps) continue;
    const row = grid.get(n.note) ?? new Array<number>(bars * steps).fill(0);
    row[idx] = Math.max(row[idx]!, n.velocity);
    grid.set(n.note, row);
    if (n.ratchet > 1) ratchet.set(n.note, (ratchet.get(n.note) ?? new Set()).add(idx));
  }

  const out: string[] = [];
  out.push(`Raster: ${steps}tel-Noten, X = laut (≥100) · x = mittel (≥60) · o = leise · r = Ratchet · . = Pause`);
  const perBeat = steps / sig.beatsPerBar;
  const ruler = Array.from({ length: sig.beatsPerBar }, (_, b) => String(b + 1).padEnd(perBeat, ".")).join("");

  for (let lineStart = 0; lineStart < bars; lineStart += barsPerLine) {
    const lineBars = Math.min(barsPerLine, bars - lineStart);
    out.push("");
    out.push(
      " ".repeat(labelW) + "  " +
        Array.from({ length: lineBars }, (_, i) => `T${firstBar + lineStart + i + 1}`.padEnd(steps)).join(" "),
    );
    out.push(" ".repeat(labelW) + "  " + Array.from({ length: lineBars }, () => ruler).join(" "));
    for (const note of rowNotes) {
      const row = grid.get(note) ?? [];
      const rs = ratchet.get(note);
      const cells: string[] = [];
      for (let b = 0; b < lineBars; b++) {
        let s = "";
        for (let i = 0; i < steps; i++) {
          const idx = (lineStart + b) * steps + i;
          const v = row[idx] ?? 0;
          s += v === 0 ? "." : rs?.has(idx) ? "r" : cell(v);
        }
        cells.push(s);
      }
      out.push(`${label(note).padEnd(labelW)}  ${cells.join(" ")}`);
    }
  }

  if (offGrid.length) {
    const list = offGrid.slice(0, 10).map((n) => `${formatPosition(n.time, sig)} ${label(n.note)}`);
    out.push("", `${offGrid.length} Noten liegen neben dem Raster (Swing/Triolen/frei gespielt), ins nächste Feld gerundet: ${list.join(", ")}${offGrid.length > 10 ? " …" : ""}`);
  }
  return out.join("\n");
}
