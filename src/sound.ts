/**
 * How long a drum pad sounds and what cuts it off: sample length, hits per note, "Pad sound" lines.
 * Pure functions over the model; the sample files are looked up before (`samples.ts`).
 */
import {
  PPQ,
  padLabel,
  pulsesPerBar,
  type Layer,
  type Note,
  type Pad,
  type Track,
  type TimeSignature,
} from "./model.ts";
import { padTitle } from "./pads.ts";
import { barsText } from "./range.ts";
import type { SampleFiles } from "./samples.ts";
import { lengthName } from "./theory.ts";

/** Layers whose lengths differ by more than this factor are shown as a range (D3). */
const RANGE_FACTOR = 1.1;
/** Slack, in pulses, for rounding in the length of a sample (1/16 beat). */
const SLACK = PPQ / 16;

const SLICE_ALL = 128;
const SLICE_PAD = 129;

const NOT_FOUND = "sample file not found";
const TOGGLE = "sounds into: unknown (toggle)";
const TRIGGER_NAMES: Record<number, string> = { 0: "one shot", 1: "note off", 2: "note on", 3: "toggle" };

export interface Length {
  /** At the sequence tempo, over the layers; undefined = unknown. */
  pulses?: { min: number; max: number };
  seconds?: { min: number; max: number };
  /** Why unknown (`stretch`, `slice 3 not in the sample file`, …); empty when the length is known. */
  notes: string[];
  /** Tune in semitones over the layers, when it changes the length (Warp off, not 0). */
  tune?: { min: number; max: number };
}

interface LayerLength {
  pulses: number;
  seconds: number;
  tune: number;
}

function layerLength(pad: Pad, l: Layer, files: SampleFiles, bpm: number): LayerLength | string {
  if (l.sliceIndex > SLICE_PAD) return `slice setting ${l.sliceIndex}`;
  if (l.sampleTrim) return "sample start/end";
  // reasons that do not need the file come first: they keep their text when the sample folder is missing
  if (pad.warp && !pad.bpmSync) return "stretch";
  if (pad.warp && pad.bpmSync && pad.tempo <= 0) return "pad tempo 0";
  const file = l.sampleFile === undefined ? "missing" : files.get(l.sampleFile);
  if (file === "missing" || file === "unreadable") return "sample file not found";
  let frames: number;
  if (l.sliceIndex < SLICE_ALL) {
    // Chop slice: its bounds are in the sample file
    const slice = file.slices?.[l.sliceIndex];
    if (!slice) return `slice ${l.sliceIndex + 1} not in the sample file`;
    frames = slice[1] - slice[0];
  } else if (l.sliceIndex === SLICE_ALL) {
    if (l.end > 0) frames = l.end + 1;
    else if (file.frames !== undefined) frames = file.frames;
    else return "sample file not found";
  } else if (l.end > 0) frames = l.end - l.start + 1;
  else if (file.frames !== undefined) frames = file.frames - l.start;
  else return "sample file not found";
  const sample = frames / file.rate;
  if (!pad.warp) {
    // without Warp, tune plays the sample faster or slower, like tape
    // rounded as shown, so a float rest near 0 neither shows "tune 0" nor changes the length
    const tune = Math.round((pad.tune + l.tune) * 100) / 100 || 0;
    const seconds = sample * 2 ** (-tune / 12);
    return { pulses: ((seconds * bpm) / 60) * PPQ, seconds, tune };
  }
  const beats = (sample * pad.tempo) / 60;
  return { pulses: beats * PPQ, seconds: (beats * 60) / bpm, tune: 0 };
}

/** Length of what the pad plays (D3): the layers' lengths as a range, or why it is not known. */
export function padLength(pad: Pad, files: SampleFiles, bpm: number): Length {
  const each = pad.layers.map((l) => layerLength(pad, l, files, bpm));
  const isReason = (r: LayerLength | string): r is string => typeof r === "string";
  const unknown = each.find((r): r is string => isReason(r) && r !== NOT_FOUND) ?? each.find(isReason);
  if (unknown !== undefined) return { notes: [unknown] };
  const known = each as LayerLength[];
  if (known.length === 0) return { notes: ["sample file not found"] };
  const span = (f: (l: LayerLength) => number) => ({ min: Math.min(...known.map(f)), max: Math.max(...known.map(f)) });
  const tune = span((l) => l.tune);
  return {
    pulses: span((l) => l.pulses),
    seconds: span((l) => l.seconds),
    notes: [],
    ...((tune.min !== 0 || tune.max !== 0) && { tune }),
  };
}

const isRange = (r: { min: number; max: number }) => r.max > RANGE_FACTOR * r.min;

/** A sample loop that plays: Pad Loop on and Slice Pad. */
function loops(pad: Pad): Layer | undefined {
  return pad.layers.find((l) => l.loopMode !== 0 && l.sliceIndex === SLICE_PAD);
}

export interface Hit {
  pad: Pad;
  /** The note's time. */
  time: number;
  /** When the sound starts: the note, or its end with trigger mode note off. */
  start: number;
  /** When it ends, or why that is not known. */
  end: number | "unknown";
  noteLength: number;
  /** Text for the line when the end is not known for a reason other than the sample length. */
  unknown?: string;
  /** Where a mono cut or a mute group ends a hit of unknown end; it is over from then on. */
  cut?: number;
}

/** A Note Off hit of a note cut at the loop end: whether the MPC starts it at the loop end is not known. */
const NOTE_OFF_CUT = "starts when the note ends, unknown when the note is cut at the loop end";

/**
 * One hit per sounding note on the pad, in time order (D5). `notes` are all audible notes of the clip; `offset` moves
 * the note times onto the timeline of the window.
 */
export function hits(pad: Pad, notes: readonly Note[], length: Length, offset = 0): Hit[] {
  const own = notes.filter((n) => n.note === pad.note && !n.muted).sort((a, b) => a.time - b.time);
  const len = length.pulses?.max;
  const looping = loops(pad) !== undefined;
  const out: Hit[] = own.map((n, i) => {
    const time = offset + n.time;
    const hit: Hit = { pad, time, start: time, end: "unknown", noteLength: n.length };
    switch (pad.triggerMode) {
      case 0:
        if (len !== undefined) hit.end = time + len;
        break;
      case 2:
        if (looping) hit.end = time + n.length;
        else if (len !== undefined) hit.end = time + Math.min(n.length, len);
        break;
      case 1:
        // Pad Loop does not loop a Note Off pad: it plays once from the note end (heard on the MPC)
        hit.start = time + n.length;
        if (n.writtenLength !== undefined) hit.unknown = NOTE_OFF_CUT;
        else if (len !== undefined) hit.end = hit.start + len;
        break;
      case 3:
        hit.unknown = TOGGLE;
        break;
      default:
        hit.unknown = `trigger mode ${pad.triggerMode} unknown`;
    }
    // mono: the next note on the pad cuts it
    const next = own[i + 1];
    if (pad.monophonic && next) {
      const at = Math.max(hit.start, offset + next.time);
      if (typeof hit.end === "number") hit.end = Math.min(hit.end, at);
      else hit.cut = at;
    }
    return hit;
  });
  return out;
}

export interface Window {
  /** Pulses on the timeline the hits are on. */
  start: number;
  end: number;
  /** Where the sequence, or the clip's played part, ends. */
  timelineEnd: number;
  ts: TimeSignature;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function seconds(s: number): string {
  return s < 1 ? s.toFixed(2) : s.toFixed(1);
}

/** `3 beats`, `1 bar 2 beats`, `8 bars`; undefined below one beat. */
function beatsText(pulses: number, ts: TimeSignature): string | undefined {
  if (pulses < ts.beatLength - 1) return undefined;
  const beats = Math.round(pulses / ts.beatLength);
  const bars = Math.floor(beats / ts.beatsPerBar);
  const rest = beats % ts.beatsPerBar;
  return [bars ? plural(bars, "bar") : "", rest ? plural(rest, "beat") : ""].filter(Boolean).join(" ");
}

function lengthText(length: Length, ts: TimeSignature): string {
  const p = length.pulses!;
  const s = length.seconds!;
  const [slo, shi] = [seconds(s.min), seconds(s.max)];
  const range = isRange(p);
  const secs = range && slo !== shi ? `${slo}–${shi} s` : `${shi} s`;
  const hi = beatsText(p.max, ts);
  if (!hi) return secs;
  let beats = hi;
  if (range) {
    const lo = beatsText(p.min, ts);
    const unit = (t: string) => /^\d+ (bar|beat)s?$/.exec(t)?.[1];
    if (lo === undefined) beats = `up to ${hi}`;
    else if (lo === hi) beats = hi;
    else beats = unit(lo) !== undefined && unit(lo) === unit(hi) ? `${lo.split(" ")[0]}–${hi}` : `${lo}–${hi}`;
  }
  return `${beats} (${secs})`;
}

const bpmText = (bpm: number) => String(Math.round(bpm));

function sampleMeta(pad: Pad, track: Track): string | undefined {
  const first = pad.layers[0]?.sampleName;
  const info = first === undefined ? undefined : track.samples.find((s) => s.name === first);
  if (!info) return undefined;
  const parts: string[] = [];
  if (info.key && info.key !== "C Major") parts.push(`sample key ${info.key}`);
  if (info.tempo !== undefined && info.tempo !== 0 && info.tempo !== 20)
    parts.push(`sample tempo ${bpmText(info.tempo)}`);
  return parts.length ? parts.join(", ") : undefined;
}

function padsText(track: Track, indexes: readonly number[]): string {
  return indexes
    .map((i) => {
      const pad = track.pads.find((p) => p.index === i);
      return pad ? padTitle(track, pad) : padLabel(i);
    })
    .join(", ");
}

/** The hit that starts before the window and sounds longest into it (the largest end). */
function soundingInto(hs: readonly Hit[], w: Window): Hit | undefined {
  let best: Hit | undefined;
  for (const h of hs) {
    if (h.start >= w.start || typeof h.end !== "number" || h.end <= w.start + SLACK) continue;
    if (!best || h.end > (best.end as number)) best = h;
  }
  return best;
}

/** The latest hit that starts before the window, has an unknown end and no cut before the window. */
function unknownInto(hs: readonly Hit[], w: Window): Hit | undefined {
  return hs.filter((h) => h.start < w.start && h.end === "unknown" && (h.cut === undefined || h.cut > w.start)).at(-1);
}

/** Whether a pad has a hit that starts before the window and sounds, or may sound, into it (D2). */
export function soundsIntoWindow(hs: readonly Hit[], w: Window): boolean {
  return soundingInto(hs, w) !== undefined || unknownInto(hs, w) !== undefined;
}

/** "from bar 5, sounds into bar 8, runs 4 bars past the end" (D3, D5), or what is unknown. */
function timingText(pad: Pad, hs: readonly Hit[], length: Length, w: Window): string | undefined {
  const ppb = pulsesPerBar(w.ts);
  const bar = (pulses: number) => Math.floor(pulses / ppb) + 1;
  const relevant = hs.filter((h) => h.start < w.end);
  const earlier = unknownInto(relevant, w);
  const toggle = earlier?.unknown === TOGGLE ? earlier : relevant.find((h) => h.unknown === TOGGLE);
  if (toggle) return toggle === earlier ? `from bar ${bar(toggle.start)}, ${TOGGLE}` : TOGGLE;
  const parts: string[] = [];
  const into = soundingInto(relevant, w);
  if (earlier && (!into || earlier.start > into.start)) {
    parts.push(`from bar ${bar(earlier.start)}`, "sounds into: unknown");
  } else if (into) {
    const may = length.pulses && isRange(length.pulses) ? "may sound into" : "sounds into";
    const last = Math.max(bar(w.start), bar(Math.min((into.end as number) - SLACK, w.end) - 1));
    parts.push(`from bar ${bar(into.start)}`, `${may} ${barsText(bar(w.start), last)}`);
  }
  const over = Math.max(0, ...relevant.map((h) => (typeof h.end === "number" ? h.end - w.timelineEnd : 0)));
  if (over > SLACK) parts.push(`runs ${plural(Math.ceil((over - SLACK) / ppb), "bar")} past the end`);
  return parts.length ? parts.join(", ") : undefined;
}

/**
 * The "Pad sound" line of a pad (D3). `hs` are the pad's hits; the window is the part the result shows.
 * Parts in this order: length, timing, warp, trigger mode, sample loop, voices, mute group and targets, sample key.
 */
export function soundLine(
  pad: Pad,
  track: Track,
  hs: readonly Hit[],
  length: Length,
  w: Window,
  folderMissing = false,
): string {
  const parts = [padTitle(track, pad)];
  if (folderMissing && !length.pulses && (length.notes[0] ?? NOT_FOUND) === NOT_FOUND) {
    // the "Sample lengths unknown" line states it once; the pad shows only what is known
  } else if (length.pulses) {
    // the length already counts the tune: say so in the same part
    parts.push(lengthText(length, w.ts) + (length.tune ? ` (${tuneText(length.tune)})` : ""), ...length.notes);
  } else {
    parts.push(`length unknown (${length.notes[0] ?? NOT_FOUND})`);
  }
  // folder missing: hits whose end is unknown only because of the sample say nothing; the others keep their text
  const timed = folderMissing ? hs.filter((h) => h.end !== "unknown" || h.unknown !== undefined) : hs;
  const timing = timingText(pad, timed, length, w);
  if (timing) parts.push(timing);
  if (pad.warp) parts.push(`warp ${bpmText(pad.tempo)} BPM${pad.bpmSync ? "" : ", no BPM Sync"}`);

  const mode = TRIGGER_NAMES[pad.triggerMode];
  parts.push(mode ?? `trigger mode ${pad.triggerMode} unknown`);
  const looping = loops(pad);
  if (pad.triggerMode === 2) {
    const lens = hs.filter((h) => h.time >= w.start && h.time < w.end).map((h) => h.noteLength);
    if (lens.length) {
      const lo = lengthName(Math.min(...lens));
      const hi = lengthName(Math.max(...lens));
      parts.push(`notes ${lo === hi ? lo : `${lo}–${hi}`} long`);
    }
  }
  if (pad.triggerMode === 1) {
    // a note cut at the loop end has an unknown start (023/D1): that wins over the plain text (024/D8)
    // any cut hit of the pad, also one before the window: the start stays unknown rather than claimed
    const cut = hs.some((h) => h.unknown === NOTE_OFF_CUT);
    parts.push(
      cut
        ? NOTE_OFF_CUT
        : `starts when the note ends, plays once${looping ? " (Pad Loop does not loop note off)" : ""}`,
    );
  }
  if (looping && (pad.triggerMode === 2 || pad.triggerMode === 3)) {
    parts.push(looping.loopRepeats > 0 ? `loops ${looping.loopRepeats}×` : "loops");
  }

  parts.push(pad.monophonic ? "mono" : pad.polyphony > 0 ? `poly ${pad.polyphony}` : "poly");

  if (pad.muteGroup !== 0) {
    const others = track.pads.filter((p) => p !== pad && p.muteGroup === pad.muteGroup);
    parts.push(
      `mute group ${pad.muteGroup}${others.length ? ` with ${others.map((p) => padTitle(track, p)).join(", ")}` : ""}`,
    );
  }
  if (pad.muteTargets.length) parts.push(`cuts ${padsText(track, pad.muteTargets)}`);
  const cutBy = track.pads.filter((p) => p.muteTargets.includes(pad.index)).map((p) => p.index);
  if (cutBy.length) parts.push(`cut by ${padsText(track, cutBy)}`);
  if (pad.simultTargets.length) parts.push(`also plays ${padsText(track, pad.simultTargets)} (not counted)`);
  const playedBy = track.pads.filter((p) => p.simultTargets.includes(pad.index)).map((p) => p.index);
  if (playedBy.length) parts.push(`played by ${padsText(track, playedBy)}`);

  const meta = sampleMeta(pad, track);
  if (meta) parts.push(meta);
  return parts.join(" · ");
}

export interface SoundInput {
  track: Track;
  /** All audible notes of the clip, not only the shown ones. */
  notes: readonly Note[];
  /** The notes the result shows for this track (start inside the window). */
  shown: readonly Note[];
  /** The selected pads; without, every pad with a shown note or a hit sounding into the window. */
  focus?: readonly Pad[];
  files: SampleFiles;
  /** Tempo of the sequence the result is shown at. */
  bpm: number;
  window: Window;
  /** Added to the notes' times (clip start in a sequence). */
  offset?: number;
}

/** A hit of unknown end is over when another pad of its mute group, or one that cuts the pad, plays after its start. */
function cutByGroup(track: Track, pad: Pad, notes: readonly Note[], hs: Hit[], offset: number): void {
  const cutters = new Set(
    track.pads
      .filter(
        (p) =>
          p !== pad && ((pad.muteGroup !== 0 && p.muteGroup === pad.muteGroup) || p.muteTargets.includes(pad.index)),
      )
      .map((p) => p.note),
  );
  if (cutters.size === 0) return;
  const times = notes.filter((n) => cutters.has(n.note) && !n.muted).map((n) => offset + n.time);
  for (const h of hs) {
    if (h.end !== "unknown") continue;
    const at = times.filter((t) => t > h.start).reduce((m, t) => Math.min(m, t), Infinity);
    if (at !== Infinity) h.cut = Math.min(h.cut ?? at, at);
  }
}

/** The lines of the "Pad sound" block, `Pad sound:` first; empty when no pad has a line (D2). */
export function soundBlock(i: SoundInput): string[] {
  const shownNotes = new Set(i.shown.map((n) => n.note));
  const lines: string[] = [];
  for (const pad of i.focus ?? i.track.pads) {
    const length = padLength(pad, i.files, i.bpm);
    const hs = hits(pad, i.notes, length, i.offset ?? 0);
    cutByGroup(i.track, pad, i.notes, hs, i.offset ?? 0);
    // Folder missing: a hit whose end is unknown only for that reason is not carried over (every pad would qualify).
    const folderMissing =
      i.files.unavailable !== undefined && !length.pulses && (length.notes[0] ?? NOT_FOUND) === NOT_FOUND;
    const timed = folderMissing ? hs.filter((h) => h.end !== "unknown" || h.unknown !== undefined) : hs;
    if (!i.focus && !shownNotes.has(pad.note) && !soundsIntoWindow(timed, i.window)) continue;
    lines.push(soundLine(pad, i.track, hs, length, i.window, folderMissing));
  }
  return lines.length ? ["Pad sound:", ...lines] : [];
}

/** `with tune -3`, `with tune +0.7`, `with tune -3 to +2`: semitones, at most two decimals. */
function tuneText(t: { min: number; max: number }): string {
  const one = (n: number) => {
    const r = Math.round(n * 100) / 100;
    return r > 0 ? `+${r}` : String(r);
  };
  return t.min === t.max ? `with tune ${one(t.min)}` : `with tune ${one(t.min)} to ${one(t.max)}`;
}
