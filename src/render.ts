/**
 * Song model → compact text for an AI assistant (and humans in the terminal).
 */
import {
  MUSICAL_KINDS,
  DEFAULT_TIME_SIGNATURE,
  PPQ,
  audibleNotes,
  clipBars,
  effectiveBpm,
  formatPosition,
  isDrumTrack,
  noteName,
  pitchShift,
  playRange,
  playedSpan,
  type PlayRange,
  pulsesPerBar,
  shiftNotes,
  type BarRange,
  type Clip,
  type Note,
  type PadPerform,
  type Project,
  type Scene,
  type Sequence,
  type TimeSignature,
  type Pad,
  type Track,
} from "./model.ts";
import { sameNotes } from "./content.ts";
import { padTitle, rowLabels, type PadFocus } from "./pads.ts";
import { soundBlock } from "./sound.ts";
import { WHOLE_SEQUENCE_MAX_BARS, barsText, type ChosenRange } from "./range.ts";
import {
  chordName,
  describeKey,
  describeKeyOfClips,
  keyTag,
  scaleNotes,
  estimateKey,
  lengthName,
  usedPitchClasses,
  type KeyFacts,
} from "./theory.ts";

// ---------------------------------------------------------------------------------------------
// Lookup helpers
// ---------------------------------------------------------------------------------------------

export function musicalTracks(p: Project): Track[] {
  return p.tracks.filter((t) => MUSICAL_KINDS.has(t.kind));
}

export function trackList(p: Project): string {
  return musicalTracks(p)
    .map((t) => `${t.index + 1} ${t.name}`)
    .join(", ");
}

/** Find a musical track by 1-based number or by name (exact, then prefix, then substring; case-insensitive). */
export function resolveTrack(p: Project, ref: string | number): Track | undefined {
  const tracks = musicalTracks(p);
  const num = typeof ref === "number" ? ref : /^\d+$/.test(ref.trim()) ? Number(ref) : NaN;
  // only musical tracks count: buses and outputs have no notes
  if (!Number.isNaN(num)) return tracks.find((t) => t.index === num - 1);
  const q = String(ref).trim().toLowerCase();
  if (!q) return undefined;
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
  if (!q) return undefined;
  return (
    p.sequences.find((s) => s.name.toLowerCase() === q) ?? p.sequences.find((s) => s.name.toLowerCase().includes(q))
  );
}

/** The time signature the material views use: the one of the selected sequence. */
export function materialSignature(p: Project): TimeSignature {
  return ts(resolveSequence(p));
}

/** Find a scene by number (1-based) or by name, case-insensitive. */
export function resolveScene(p: Project, ref: string | number): Scene | undefined {
  const text = String(ref).trim();
  if (!text) return undefined;
  if (/^\d+$/.test(text)) return p.scenes.find((s) => s.number === Number(text));
  return p.scenes.find((s) => s.name.toLowerCase() === text.toLowerCase());
}

function ts(seq?: Sequence): TimeSignature {
  return seq?.timeSignatures[0] ?? DEFAULT_TIME_SIGNATURE;
}

function trackDescription(t: Track): string {
  if (t.plugin) {
    const preset = t.plugin.preset ? ` · preset "${t.plugin.preset}"` : "";
    return `Plugin ${t.plugin.name}${preset}`;
  }
  if (t.kind === "drum") return `Drum kit, ${t.pads.length} pads`;
  const names: Record<string, string> = { keygroup: "Keygroup", midi: "MIDI", cv: "CV", audio: "Audio" };
  return names[t.kind] ?? t.kind;
}

/** What a track is made of (plugin and preset, program, kit), for the track block of the overview. */
function trackDetails(t: Track): string {
  if (t.kind === "keygroup") return t.programName ? `Keygroup "${t.programName}"` : "Keygroup";
  if (t.kind === "drum") return `Drum kit${t.programName ? ` "${t.programName}"` : ""}, ${t.pads.length} pads`;
  const base = trackDescription(t);
  return isDrumTrack(t) ? `${base} · drum machine` : base;
}

/** Every track with music, also those without notes: the assistant needs the exact names. */
function tracks(p: Project): string[] {
  const music = musicalTracks(p);
  if (music.length === 0) return [];
  return [
    "Tracks (all, also without notes):",
    ...music.map((t) => `  ${t.name} · ${trackDetails(t)}${t.mute ? " · MUTED" : ""}`),
  ];
}

function noteRange(notes: readonly Note[]): string {
  if (notes.length === 0) return "";
  const lo = Math.min(...notes.map((n) => n.note));
  const hi = Math.max(...notes.map((n) => n.note));
  return lo === hi ? noteName(lo) : `${noteName(lo)}–${noteName(hi)}`;
}

/** The notes that start inside the bar range. */
function inBars(notes: readonly Note[], w: BarRange, sig: TimeSignature): Note[] {
  const ppb = pulsesPerBar(sig);
  return notes.filter((n) => n.time >= (w.fromBar - 1) * ppb && n.time < w.toBar * ppb);
}

// ---------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

function trackTag(t: Track, seq?: Sequence): string {
  const preset = t.plugin?.preset ? `preset "${t.plugin.preset}"` : "";
  const what = isDrumTrack(t) ? "drums" : (t.plugin?.name ?? t.programName);
  const shift = pitchShift(t, seq).semitones;
  const parts = [
    isDrumTrack(t) || what !== t.name ? what : "",
    preset,
    shift !== 0 ? `transpose ${signed(shift)}` : "",
    t.mute ? "MUTED" : "",
  ].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

/**
 * Tracks of an arrangement or scene that have audible notes, in track order.
 * Audio tracks have no notes; how their clips are stored is not known yet (no sample project has one).
 */
function tracksWithNotes(p: Project, clips: readonly Clip[]): Track[] {
  const seen = new Set<number>();
  for (const c of clips) if (c.trackIndex >= 0 && audibleNotes(c).length > 0) seen.add(c.trackIndex);
  return musicalTracks(p).filter((t) => seen.has(t.index));
}

/** Default names like "5" are quoted so they are visibly names. */
function locatorText(l: { name: string; bar: number }): string {
  return `${/^\d+$/.test(l.name) ? `"${l.name}"` : l.name} @${l.bar}`;
}

/** ", but transpose -12 vs -13" when two tracks with the same notes are shifted differently, else "". */
function shiftDiff(p: Project, seq: Sequence | undefined, track: Track | string, first: string): string {
  const shiftOf = (ref: Track | string) => {
    const t = typeof ref === "string" ? p.tracks.find((x) => x.name === ref) : ref;
    return t ? pitchShift(t, seq).semitones : 0;
  };
  const a = shiftOf(track),
    b = shiftOf(first);
  return a === b ? "" : `, but transpose ${signed(a)} vs ${signed(b)}`;
}

/** "Sub: same notes as Bass", for layered tracks. */
function sameNotesText(p: Project, seq: Sequence | undefined, same: ReadonlyMap<string, string>): string {
  return [...same]
    .map(([track, first]) => `${track}: same notes as ${first}${shiftDiff(p, seq, track, first)}`)
    .join(", ");
}

const UNREAD_LABELS = [
  ["plugin", "shifts inside plugins"],
  ["keygroup", "keygroup tuning"],
  ["external", "external gear"],
] as const;

/** One line naming the tracks whose pitch is not fully read, by kind; undefined if there are none. */
function pitchNotRead(tracks: readonly Track[], seq?: Sequence): string | undefined {
  const parts: string[] = [];
  const seen = [...new Set(tracks)].sort((a, b) => a.index - b.index);
  for (const [kind, label] of UNREAD_LABELS) {
    const names = seen.filter((t) => pitchShift(t, seq).unread === kind).map((t) => t.name);
    if (names.length) parts.push(`${label} (${names.join(", ")})`);
  }
  return parts.length ? `Pitch not read: ${parts.join(" · ")}` : undefined;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function percent(share: number): string {
  const v = Math.round(share * 100);
  return v === 0 ? "<1%" : `${v}%`;
}

const FITS_SHOWN = 5;

function keyLine(facts: KeyFacts): string {
  const parts: string[] = [];
  if (facts.declared && !facts.rootKnown)
    parts.push(`root "${facts.declared.root}" is not recognised, notes not checked against the scale`);
  else if (facts.declared && !facts.scaleKnown)
    parts.push(`scale "${facts.declared.scale}" is not known, notes not checked against it`);
  else if (facts.declared && facts.outside.length === 0) parts.push("no notes outside the scale");
  else if (facts.declared) {
    const list = facts.outside.map((o) => {
      const bars = o.bars.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
      return `${o.pitchClass} ${percent(o.share)} (bars ${bars}; ${o.tracks.join(", ")})`;
    });
    parts.push(`outside the scale: ${list.join(" · ")}`);
  }
  parts.push(
    facts.estimate
      ? `estimate from notes: ${facts.estimate.name} (alternative ${facts.estimate.alternative}, fit ${facts.estimate.score.toFixed(2)})`
      : "too few notes for an estimate",
  );
  if (facts.fits)
    parts.push(
      facts.fits.length === 0
        ? "notes fit no scale in the table"
        : `notes fit: ${facts.fits.slice(0, FITS_SHOWN).join(", ")}${facts.fits.length > FITS_SHOWN ? ` (+${facts.fits.length - FITS_SHOWN} more)` : ""}`,
    );
  return parts.join(" · ");
}

const LOST_SCALES = "Blues, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop and Whole Tone";

/** `key D# Hungarian Gypsy (scene name: D# F F# A A# B D)`: the source, and the scale's notes when it is known. */
function keyText(key: PadPerform, source: string): string {
  const notes = scaleNotes(key);
  return `key ${key.root} ${key.scale} (${source}${notes ? `: ${notes}` : ""})`;
}

function padPerformKey(p: Project): string {
  if (p.padPerform) return keyText(p.padPerform, "Pad Perform");
  if (p.padPerformMissing) return "key unknown: Pad Perform settings missing in the file";
  // the parser leaves only Chromatic here: the MPC writes it for seven scales it does not save
  return `key unknown: Pad Perform saved as Chromatic, which the MPC also stores for ${LOST_SCALES}`;
}

/** The key a sequence or scene line uses and its text: a tag in its name, else Pad Perform. */
function declaredKey(
  p: Project,
  tagged?: { name: string; kind: "scene" | "sequence" },
): { key?: PadPerform; text: string } {
  const tag = tagged ? keyTag(tagged.name) : undefined;
  if (tag && "key" in tag) return { key: tag.key, text: keyText(tag.key, `${tagged!.kind} name`) };
  const text = padPerformKey(p);
  return { key: p.padPerform, text: tag ? `${tag.error} · ${text}` : text };
}

export function renderOverview(p: Project): string {
  const selected = resolveSequence(p);
  const out: string[] = [];
  const sig = ts(selected);
  const key = padPerformKey(p);
  out.push(
    `Project ${p.name ?? "(unnamed)"} · ${p.bpm} BPM · ${sig.beatsPerBar}/${(4 * PPQ) / sig.beatLength} · ${key}`,
  );
  const unread = pitchNotRead(
    tracksWithNotes(p, [...p.sequences.flatMap((s) => s.arrangement), ...p.scenes.flatMap((s) => s.clips)]),
    selected,
  );

  const sampleKeys = new Map<string, number>();
  for (const t of p.tracks)
    for (const s of t.samples)
      if (s.key && s.key !== "C Major") sampleKeys.set(s.key, (sampleKeys.get(s.key) ?? 0) + 1);
  if (sampleKeys.size) {
    const list = [...sampleKeys].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n}×)`);
    out.push(
      `  key in sample metadata: ${list.slice(0, 3).join(", ")}${list.length > 3 ? ` (+${list.length - 3} more)` : ""}`,
    );
  }

  if (unread) out.push(unread);

  out.push(...tracks(p));

  out.push("Sequences (building blocks of the song; order unknown, song mode not used):");
  if (p.sequences.length === 0) out.push("  none");
  for (const seq of p.sequences) {
    const locators = seq.locators.length ? seq.locators.map(locatorText).join(" · ") : "none";
    const tempo = effectiveBpm(p, seq) !== p.bpm ? ` · ${effectiveBpm(p, seq)} BPM` : "";
    const flag = seq.index === selected?.index ? " · selected on the MPC" : "";
    out.push(
      `  ${seq.index + 1} "${seq.name}" · ${seq.lengthBars} bars${sequenceLoopText(seq, ts(seq))}${tempo} · locators: ${locators}${flag}`,
    );
    const tracks = tracksWithNotes(p, seq.arrangement);
    out.push(
      `     tracks with notes: ${tracks.length ? tracks.map((t) => t.name + trackTag(t, seq)).join(", ") : "none"}`,
    );
    const same = sameNotes(seq.arrangement);
    if (same.size) out.push(`     ${sameNotesText(p, seq, same)}`);
    // a tag in the sequence's name sets its key here as in its own result; Pad Perform is named in the project line
    const tag = keyTag(seq.name);
    const tagText = !tag ? "" : "key" in tag ? `${keyText(tag.key, "sequence name")} · ` : `${tag.error} · `;
    const declared = tag && "key" in tag ? tag.key : p.padPerform;
    out.push(`     ${tagText}${keyLine(describeKey(p, seq, declared))}`);
    for (const n of seq.locatorNotices) out.push(`     notice: ${n}`);
  }

  out.push("Material (clip matrix, shared by all sequences, not part of the song until recorded):");
  if (p.scenes.length === 0) out.push("  none");
  const nameW = Math.max(0, ...p.scenes.map((s) => s.name.length + 2));
  for (const sc of p.scenes) {
    const same = sameNotes(sc.clips);
    const onTracks = [...new Map(sc.clips.map((c) => [c.trackIndex, c.trackName])).entries()]
      .sort((a, b) => a[0] - b[0])
      .map((e) => e[1]);
    out.push(
      `  scene ${sc.number} ${`"${sc.name}"`.padEnd(nameW)} · ${plural(sc.clips.length, "clip")} on ${onTracks.join(", ")} · longest clip ${sc.lengthBars} bars` +
        (same.size ? ` · ${sameNotesText(p, selected, same)}` : ""),
    );
  }
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Sequence and material
// ---------------------------------------------------------------------------------------------

export interface RenderOptions {
  /** Grid resolution for drums: steps per bar (16 or 32). Default: automatic. */
  steps?: 16 | 32;
  /** The sequence whose transpose applies to the tracks. */
  seq?: Sequence;
  /** Pads of one drum kit to show instead of the whole kit. */
  focus?: PadFocus;
  /** Bar range of the clips in `renderMaterial`, cut to each clip's shown bars. */
  bars?: { startBar: number; endBar: number };
}

interface Entry {
  name: string;
  track?: Track;
  clip: Clip;
}

export function entriesFor(p: Project, clips: readonly Clip[], only?: readonly Track[]): Entry[] {
  const entries: Entry[] = [];
  for (const clip of clips) {
    const track = p.tracks[clip.trackIndex];
    if (track && !MUSICAL_KINDS.has(track.kind)) continue;
    if (only && (!track || !only.includes(track))) continue;
    entries.push({ name: track?.name ?? clip.trackName, track, clip });
  }
  return entries;
}

/**
 * One track's block. `sameAs` is the line for a track shown above with the same notes (layering): then only the
 * header is given, not the notes again.
 */
function renderEntry(
  e: Entry,
  notes: readonly Note[],
  w: BarRange,
  sig: TimeSignature,
  opts: RenderOptions,
  extra: string[] = [],
  sameAs?: string,
  /** Notes the drum grid resolution is chosen from; default: `notes`. */
  basis?: readonly Note[],
  /** Only the header and `extra`: no pad lines and no notes. */
  headerOnly = false,
  /** The "Pad sound" block of a drum kit (empty: none). */
  sound: readonly string[] = [],
): string[] {
  const focus = opts.focus && e.track === opts.focus.track ? opts.focus : undefined;
  const padsText = focus ? ` · pads ${focus.pads.map((p) => padTitle(focus.track, p)).join(", ")}` : "";
  const head = e.track ? `${trackDescription(e.track)}${e.track.mute ? " · MUTED" : ""}` : "unknown track";
  const shift = e.track ? pitchShift(e.track, opts.seq).semitones : 0;
  const shiftText = shift !== 0 ? ` · transpose ${signed(shift)} (chords and key include it)` : "";
  const velocityText =
    e.track && Math.round(e.track.velocityScale * 100) !== 100
      ? ` · velocity ${Math.round(e.track.velocityScale * 100)}%`
      : "";
  const mutedCount = notes.filter((n) => n.muted).length;
  // past a loop end (header only) a count would read as silence
  const countText = headerOnly ? "" : ` · ${plural(notes.length, "note")}${mutedCount ? ` (${mutedCount} muted)` : ""}`;
  const out = [`### ${e.name} · ${head}${shiftText}${velocityText}${padsText}${countText}`];
  out.push(...extra);
  if (sameAs) out.push(sameAs);
  if (headerOnly) return out;
  if (focus && !sameAs) out.push(...focusLines(focus, notes, w));
  else if (!focus && !sameAs && e.track?.kind === "drum") out.push(...sharedNoteLines(e.track, notes));
  if (notes.length > 0 && !sameAs) {
    out.push(
      e.track && isDrumTrack(e.track)
        ? renderDrumGrid(e.track, notes, sig, w, opts, basis)
        : renderMelodic(notes, sig, shift),
    );
  }
  out.push(...sound);
  return out;
}

/**
 * The "Pad sound" block of a drum kit for the bars shown (D2). `timelineEnd` is where the sequence or the clip's
 * played part ends. Note times are already on the
 * timeline of the window.
 */
function soundFor(
  p: Project,
  e: Entry,
  shown: readonly Note[],
  w: BarRange,
  sig: TimeSignature,
  opts: RenderOptions,
  timelineEnd: number,
): string[] {
  if (e.track?.kind !== "drum" || e.track.pads.length === 0) return [];
  const ppb = pulsesPerBar(sig);
  return soundBlock({
    track: e.track,
    notes: audibleNotes(e.clip),
    shown,
    ...(opts.focus && e.track === opts.focus.track && { focus: opts.focus.pads }),
    files: p.sampleFiles,
    bpm: effectiveBpm(p, opts.seq),
    window: { start: (w.fromBar - 1) * ppb, end: w.toBar * ppb, timelineEnd, ts: sig },
  });
}

/** One line per note that several pads play: they cannot be told apart. */
function sharedLine(track: Track, shared: ReadonlyMap<number, readonly Pad[]>): string[] {
  return [...shared].map(([note, pads]) => {
    const titles = pads.map((p) => padTitle(track, p));
    const last = titles.pop()!;
    return `${titles.join(", ")} and ${last} are on the same note (${noteName(note)}) and cannot be told apart.`;
  });
}

/** Without a selection of pads: the shared-note lines of the notes that are shown. */
function sharedNoteLines(track: Track, notes: readonly Note[]): string[] {
  const shown = new Set(notes.map((n) => n.note));
  const shared = new Map<number, Pad[]>();
  for (const note of [...shown].sort((a, b) => a - b)) {
    const onNote = track.pads.filter((p) => p.note === note);
    if (onNote.length > 1) shared.set(note, onNote);
  }
  return sharedLine(track, shared);
}

/** Lines for a selection of pads: notes shared by several pads, then pads without notes in the window. */
function focusLines(focus: PadFocus, notes: readonly Note[], w: BarRange): string[] {
  const out = sharedLine(focus.track, focus.shared);
  const played = new Set(notes.map((n) => n.note));
  for (const p of focus.pads) {
    if (!played.has(p.note)) out.push(`${padTitle(focus.track, p)}: no notes in ${barsText(w.fromBar, w.toBar)}`);
  }
  return out;
}

function octaveWarning(p: Project, e: Entry, seq?: Sequence): string[] {
  const shift = e.track ? pitchShift(e.track, seq).semitones : 0;
  return p.padPerform && shift % 12 !== 0
    ? [`Transpose ${signed(shift)} is not whole octaves: pads in the Pad Perform scale sound outside it.`]
    : [];
}

function sameAsText(p: Project, seq: Sequence | undefined, e: Entry, first: string, where: string): string {
  return `Same notes as ${first} (${where})${shiftDiff(p, seq, e.track ?? e.clip.trackName, first)}.`;
}

/** The notes of a clip that play and, with a selection of pads, are on those pads. */
function focusedNotes(clip: Clip, e: Entry, opts: RenderOptions): Note[] {
  const focus = opts.focus && e.track === opts.focus.track ? opts.focus : undefined;
  return focus ? audibleNotes(clip).filter((n) => focus.notes.has(n.note)) : audibleNotes(clip);
}

/** Bars from a start position to an end position, e.g. "bars 3–8". */
function spanText(start: number, end: number, sig: TimeSignature): string {
  const ppb = pulsesPerBar(sig);
  const from = Math.floor(start / ppb) + 1;
  return barsText(from, Math.max(from, Math.ceil(end / ppb)));
}

const UNKNOWN_LINE = "Played part unknown: notes shown in full.";

/** What a clip plays, for the clip line. */
function clipRangeText(r: PlayRange, sig: TimeSignature): string {
  if (r.kind === "unknown") return `bars unknown (${r.reason})`;
  if (r.kind === "once") return `${spanText(r.start, r.end, sig)} once`;
  if (r.start === r.loopStart) return `${spanText(r.loopStart, r.loopEnd, sig)} looped`;
  const ppb = pulsesPerBar(sig);
  // a start inside the loop start's bar would read "bars 1–8 once, then 1–8 looped": name the position
  const first =
    Math.floor(r.start / ppb) === Math.floor(r.loopStart / ppb)
      ? `from ${formatPosition(r.start, sig)}`
      : spanText(r.start, r.loopEnd, sig);
  return `${first} once, then ${spanText(r.loopStart, r.loopEnd, sig).replace(/^bars? /, "")} looped`;
}

/** " · sequence loop bars 1–4" when the sequence loop is on, else "". */
function sequenceLoopText(seq: Sequence, sig: TimeSignature): string {
  const { enabled, startPulses: start, endPulses: end } = seq.loop;
  // a loop over the whole sequence says nothing
  const whole = start === 0 && end >= seq.lengthPulses;
  return enabled && end > start && !whole ? ` · sequence loop ${spanText(start, end, sig)}` : "";
}

function hiddenText(
  clip: Clip,
  e: Entry,
  opts: RenderOptions,
  window?: { win: BarRange; sig: TimeSignature },
): string[] {
  const focus = opts.focus && e.track === opts.focus.track ? opts.focus : undefined;
  const cut = (notes: Note[]) => (window ? inBars(notes, window.win, window.sig) : notes);
  const all = focus ? clip.notes.filter((n) => focus.notes.has(n.note)) : clip.notes;
  const hidden = cut(all).length - cut(focusedNotes(clip, e, opts)).length;
  return hidden ? [`${plural(hidden, "more note")} outside the played bars (not played)`] : [];
}

export function renderSequence(
  p: Project,
  seq: Sequence,
  sel: ChosenRange,
  tracks?: readonly Track[],
  opts: RenderOptions = {},
): string {
  const sig = ts(seq);
  const title = `## Sequence ${seq.index + 1} "${seq.name}"`;
  const out: string[] = [];
  if (sel.kind === "choose") {
    out.push(`${title} · ${seq.lengthBars} bars · ${effectiveBpm(p, seq)} BPM`);
    out.push(`Too long to show whole (limit ${WHOLE_SEQUENCE_MAX_BARS} bars). Choose a locator or a bar range.`);
    out.push(
      seq.locators.length
        ? "Locators: " +
            seq.locators
              .map((l, i) => {
                const end = seq.locators[i + 1] ? seq.locators[i + 1]!.bar - 1 : seq.lengthBars;
                return `${l.slot} "${l.name}" (${barsText(l.bar, end)})`;
              })
              .join(" · ")
        : "No locators; choose a bar range, e.g. 1-16.",
    );
    for (const n of seq.locatorNotices) out.push(`notice: ${n}`);
    return out.join("\n");
  }

  const w: BarRange = { fromBar: sel.startBar, toBar: sel.endBar };
  const label = sel.label ? `${sel.label} · ` : "";
  out.push(
    `${title} · ${label}${barsText(w.fromBar, w.toBar)}${sequenceLoopText(seq, sig)} · ${effectiveBpm(p, seq)} BPM`,
  );
  const seqKey = declaredKey(p, { name: seq.name, kind: "sequence" });
  out.push(`Whole sequence: ${seqKey.text} · ${keyLine(describeKey(p, seq, seqKey.key))}`);
  if (sel.notice) out.push(`notice: ${sel.notice}`);
  const entries = entriesFor(p, seq.arrangement, tracks);
  const same = sameNotes(seq.arrangement);
  const silent: string[] = [];
  const blocks: string[][] = [];
  const shown = new Set<string>();
  const shownTracks: Track[] = [];
  let soundBlocks = 0;
  const o: RenderOptions = { ...opts, seq };
  for (const e of entries) {
    const inWindow = inBars(audibleNotes(e.clip), w, sig);
    const notes = inBars(focusedNotes(e.clip, e, o), w, sig);
    const focused = o.focus !== undefined && e.track === o.focus.track;
    const sound = soundFor(p, e, notes, w, sig, o, seq.lengthPulses);
    if (notes.length === 0 && !focused && sound.length === 0) {
      silent.push(e.name);
      continue;
    }
    if (sound.length) soundBlocks++;
    if (e.track) shownTracks.push(e.track);
    const first = same.get(e.clip.trackName);
    const sameAs = first !== undefined && shown.has(first) ? sameAsText(p, seq, e, first, "shown above") : undefined;
    const range = playRange(e.clip, sig);
    const extra = [
      ...octaveWarning(p, e, seq),
      ...(range.kind === "unknown" ? [`Clip "${e.clip.name}" · ${clipRangeText(range, sig)}`, UNKNOWN_LINE] : []),
      ...hiddenText(e.clip, e, o),
      ...(first !== undefined && !sameAs ? [sameAsText(p, seq, e, first, "not selected")] : []),
    ];
    blocks.push(renderEntry(e, notes, w, sig, o, extra, sameAs, inWindow, false, sound));
    shown.add(e.clip.trackName);
  }
  const unread = pitchNotRead(shownTracks, seq);
  if (unread) out.splice(2, 0, unread);
  if (p.sampleFiles.unavailable && soundBlocks > 0) out.splice(1, 0, p.sampleFiles.unavailable);
  const headerEnd = out.length;
  for (const b of blocks) out.push("", ...b);
  hoistLegends(out, headerEnd);
  if (blocks.length === 0) out.push("No notes in this range.");
  else if (silent.length) out.push("", `No notes in this range: ${silent.join(", ")}`);
  return out.join("\n");
}

export function renderMaterial(p: Project, scene: Scene, tracks?: readonly Track[], opts: RenderOptions = {}): string {
  const seq = resolveSequence(p);
  const sig = ts(seq);
  const bars = opts.bars;
  const length = bars ? barsText(bars.startBar, bars.endBar) : `longest clip ${scene.lengthBars} bars`;
  const sceneKey = declaredKey(p, { name: scene.name, kind: "scene" });
  const out: string[] = [
    `## Scene ${scene.number} "${scene.name}" · ${plural(scene.clips.length, "clip")} · ${length} · ${effectiveBpm(p, seq)} BPM · material`,
    `Whole scene: ${sceneKey.text} · ${keyLine(describeKeyOfClips(p, scene.clips, sig, seq, sceneKey.key))}`,
  ];
  const same = sameNotes(scene.clips);
  const entries = entriesFor(p, scene.clips, tracks);
  if (entries.length === 0) out.push("No clips for the selected tracks.");
  const o: RenderOptions = { ...opts, seq };
  const shown = new Set<string>();
  const silent: string[] = [];
  const shownTracks: Track[] = [];
  let blocks = 0;
  let soundBlocks = 0;
  const headerEnd = out.length;
  for (const e of entries) {
    const w = clipBars(e.clip, sig);
    const range = playRange(e.clip, sig);
    // the bars the entry shows: the clip's, cut to the asked range
    const win: BarRange = bars
      ? { fromBar: Math.max(w.fromBar, bars.startBar), toBar: Math.min(w.toBar, bars.endBar) }
      : w;
    const clipLine = `Clip "${e.clip.name}" · ${clipRangeText(range, sig)}`;
    // with bars, the loop is named when later bars repeat it or when it starts before the first pass
    const loopLine =
      bars && range.kind === "looped" && (bars.endBar > w.toBar || range.start !== range.loopStart)
        ? `Clip loops ${spanText(range.loopStart, range.loopEnd, sig)}${bars.endBar > w.toBar ? "; later bars repeat them" : ""}.`
        : undefined;
    const unknownLine = range.kind === "unknown" ? [UNKNOWN_LINE] : [];
    if (win.fromBar > win.toBar) {
      if (!loopLine) {
        silent.push(e.name);
        continue;
      }
      out.push(
        "",
        ...renderEntry(e, [], win, sig, o, [clipLine, ...unknownLine, loopLine], undefined, undefined, true),
      );
      blocks++;
      if (e.track) shownTracks.push(e.track);
      continue;
    }
    const notes = inBars(focusedNotes(e.clip, e, o), win, sig);
    const focused = o.focus !== undefined && e.track === o.focus.track;
    const sound = soundFor(p, e, notes, win, sig, o, playedSpan(range)?.end ?? e.clip.endPulses);
    if (bars && notes.length === 0 && !focused && !loopLine && sound.length === 0) {
      silent.push(e.name);
      continue;
    }
    if (sound.length) soundBlocks++;
    const first = same.get(e.clip.trackName);
    const sameAs = first !== undefined && shown.has(first) ? sameAsText(p, seq, e, first, "shown above") : undefined;
    const extra = [
      ...octaveWarning(p, e, seq),
      clipLine,
      ...unknownLine,
      ...(loopLine ? [loopLine] : []),
      ...hiddenText(e.clip, e, o, bars ? { win, sig } : undefined),
    ];
    if (first !== undefined && !sameAs) extra.push(sameAsText(p, seq, e, first, "not selected"));
    if (e.clip.automationEventCount) extra.push(`${e.clip.automationEventCount} automation events`);
    out.push(
      "",
      ...renderEntry(e, notes, win, sig, o, extra, sameAs, inBars(audibleNotes(e.clip), win, sig), false, sound),
    );
    blocks++;
    if (e.track) shownTracks.push(e.track);
    shown.add(e.clip.trackName);
  }
  hoistLegends(out, headerEnd);
  const unread = pitchNotRead(shownTracks, seq);
  if (unread) out.splice(2, 0, unread);
  if (p.sampleFiles.unavailable && soundBlocks > 0) out.splice(1, 0, p.sampleFiles.unavailable);
  if (blocks === 0 && silent.length) out.push("No notes in this range.");
  else if (silent.length) out.push("", `No notes in this range: ${silent.join(", ")}`);
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Melodic: notes per bar, simultaneous notes as chords
// ---------------------------------------------------------------------------------------------

function beatPos(pulses: number, sig: TimeSignature): string {
  const pos = formatPosition(pulses, sig).split(".");
  return pos[2] === "000" ? pos[1]! : `${pos[1]}.${pos[2]}`;
}

/** " cut at loop end, written 1/1" when a note of the group was cut; the written lengths as the length list shows them. */
function cutText(group: readonly Note[]): string {
  if (!group.some((n) => n.writtenLength !== undefined)) return "";
  const written = [...new Set(group.map((n) => lengthName(n.writtenLength ?? n.length)))];
  return ` cut at loop end, written ${written.join(",")}`;
}

function noteFlags(n: Note): string {
  return [n.probability < 100 ? `p${n.probability}%` : "", n.ratchet > 1 ? `r${n.ratchet}` : "", n.muted ? "muted" : ""]
    .filter(Boolean)
    .map((f) => " " + f)
    .join("");
}

const FORMAT_LINE = "Format: beat[.tick] note(s) length vVelocity — beat 1–4, tick 0–959, C3 = MIDI 60";
const GRID_SYMBOLS = "Grid symbols: X = loud (≥100) · x = medium (≥60) · o = soft · r = ratchet · . = rest";

/**
 * Explains the note format and the grid symbols once, at the end of the header (`out[0, headerEnd)`), when a track
 * block after it uses them; the blocks keep only what differs per track (a kit's `Grid:` step line).
 */
function hoistLegends(out: string[], headerEnd: number): void {
  // a note list arrives as one string of several lines
  const body = out.slice(headerEnd).flatMap((l) => l.split("\n"));
  const legends = [
    ...(body.includes(FORMAT_LINE) ? [FORMAT_LINE] : []),
    ...(body.some((l) => l.startsWith("Grid: ")) ? [GRID_SYMBOLS] : []),
  ];
  out.splice(headerEnd, out.length - headerEnd, ...legends, ...body.filter((l) => l !== FORMAT_LINE));
}

export function renderMelodic(notes: readonly Note[], sig: TimeSignature, shift = 0): string {
  const ppb = pulsesPerBar(sig);
  const sounding = notes.filter((n) => !n.muted);
  const heardNotes = shiftNotes(sounding, shift);
  const key = estimateKey(heardNotes);
  const out: string[] = [];
  const range = shift !== 0 ? `${noteRange(sounding)}, sounds ${noteRange(heardNotes)}` : noteRange(sounding);
  out.push(
    sounding.length
      ? `Range ${range} · pitch classes by weight: ${usedPitchClasses(heardNotes).join(" ")}` +
          (key ? ` · sounds like ${key.name}` : "")
      : "All notes muted.",
  );
  out.push(FORMAT_LINE);

  const byTime = new Map<number, Note[]>();
  for (const n of notes) byTime.set(n.time, [...(byTime.get(n.time) ?? []), n]);
  const byBar = new Map<number, string[]>();
  for (const [time, group] of [...byTime].sort((a, b) => a[0] - b[0])) {
    const bar = Math.floor(time / ppb) + 1;
    let item: string;
    if (group.length === 1) {
      const n = group[0]!;
      item = `${beatPos(time, sig)} ${noteName(n.note)} ${lengthName(n.length)} v${n.velocity}${noteFlags(n)}${cutText([n])}`;
    } else {
      const sorted = [...group].sort((a, b) => a.note - b.note);
      const heard = sorted.filter((n) => !n.muted);
      const chord = heard.length > 1 ? chordName(heard.map((n) => n.note + shift)) : "";
      const lens = [...new Set((heard.length ? heard : sorted).map((n) => lengthName(n.length)))];
      const vel = Math.round(
        (heard.length ? heard : sorted).reduce((s, n) => s + n.velocity, 0) / (heard.length || sorted.length),
      );
      item = `${beatPos(time, sig)} [${sorted.map((n) => noteName(n.note) + (noteFlags(n) ? `(${noteFlags(n).trim()})` : "")).join(" ")}]${chord ? " " + chord : ""} ${lens.join(",")} v${vel}${cutText(heard.length ? heard : sorted)}`;
    }
    byBar.set(bar, [...(byBar.get(bar) ?? []), item]);
  }
  for (const [bar, items] of [...byBar].sort((a, b) => a[0] - b[0])) out.push(`Bar ${bar}: ${items.join(" · ")}`);
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Drums: step grid, one row per pad / note
// ---------------------------------------------------------------------------------------------

const ON_GRID_TOLERANCE = 20; // pulses

function chooseSteps(notes: readonly Note[], ppb: number): 16 | 32 {
  const off = (step: number) =>
    notes.filter((n) => {
      const d = n.time % step;
      return Math.min(d, step - d) > ON_GRID_TOLERANCE;
    }).length;
  const s16 = ppb / 16,
    s32 = ppb / 32;
  return off(s16) > notes.length * 0.15 && off(s32) < off(s16) / 2 ? 32 : 16;
}

function cell(v: number): string {
  return v >= 100 ? "X" : v >= 60 ? "x" : "o";
}

/** `basis`: the notes the resolution (16 or 32 steps) is chosen from, when `notes` is only a part of them. */
export function renderDrumGrid(
  track: Track,
  notes: readonly Note[],
  sig: TimeSignature,
  w: BarRange,
  opts: RenderOptions = {},
  basis: readonly Note[] = notes,
): string {
  const ppb = pulsesPerBar(sig);
  const sounding = basis.filter((n) => !n.muted);
  const steps = opts.steps ?? chooseSteps(sounding.length ? sounding : basis, ppb);
  const stepLen = ppb / steps;
  const firstBar = w.fromBar - 1;
  const bars = w.toBar - firstBar;
  const barsPerLine = steps === 32 ? 2 : 4;

  const names = track.kind === "drum" ? rowLabels(track) : new Map<number, string>();
  const rowNotes = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
  const label = (note: number) => names.get(note) ?? noteName(note);
  const labelW = Math.max(...rowNotes.map((n) => label(n).length));

  // grid[note][step] = max velocity, plus markers for ratchets
  const grid = new Map<number, number[]>();
  const ratchet = new Map<number, Set<number>>();
  const muted = new Map<number, Set<number>>();
  const offGrid: Note[] = [];
  for (const n of notes) {
    const rel = n.time - firstBar * ppb;
    const idx = Math.round(rel / stepLen);
    if (!n.muted && Math.abs(rel - idx * stepLen) > ON_GRID_TOLERANCE) offGrid.push(n);
    if (idx < 0 || idx >= bars * steps) continue;
    const row = grid.get(n.note) ?? new Array<number>(bars * steps).fill(0);
    if (!n.muted) row[idx] = Math.max(row[idx]!, n.velocity);
    else muted.set(n.note, (muted.get(n.note) ?? new Set()).add(idx));
    grid.set(n.note, row);
    if (n.ratchet > 1 && !n.muted) ratchet.set(n.note, (ratchet.get(n.note) ?? new Set()).add(idx));
  }

  const out: string[] = [];
  // the symbols are explained once in the result's header (`hoistLegends`); the step and muted notes differ per kit
  out.push(`Grid: ${steps}th notes${notes.some((n) => n.muted) ? " · m = muted (not heard)" : ""}`);
  const perBeat = steps / sig.beatsPerBar;
  const ruler = Array.from({ length: sig.beatsPerBar }, (_, b) => String(b + 1).padEnd(perBeat, ".")).join("");

  for (let lineStart = 0; lineStart < bars; lineStart += barsPerLine) {
    const lineBars = Math.min(barsPerLine, bars - lineStart);
    out.push("");
    out.push(
      " ".repeat(labelW) +
        "  " +
        Array.from({ length: lineBars }, (_, i) => `B${firstBar + lineStart + i + 1}`.padEnd(steps)).join(" "),
    );
    out.push(" ".repeat(labelW) + "  " + Array.from({ length: lineBars }, () => ruler).join(" "));
    for (const note of rowNotes) {
      const row = grid.get(note) ?? [];
      const rs = ratchet.get(note);
      const ms = muted.get(note);
      const cells: string[] = [];
      for (let b = 0; b < lineBars; b++) {
        let s = "";
        for (let i = 0; i < steps; i++) {
          const idx = (lineStart + b) * steps + i;
          const v = row[idx] ?? 0;
          s += v === 0 ? (ms?.has(idx) ? "m" : ".") : rs?.has(idx) ? "r" : cell(v);
        }
        cells.push(s);
      }
      out.push(`${label(note).padEnd(labelW)}  ${cells.join(" ")}`);
    }
  }

  if (offGrid.length) {
    const list = offGrid.slice(0, 10).map((n) => `${formatPosition(n.time, sig)} ${label(n.note)}`);
    out.push(
      "",
      `${plural(offGrid.length, "note")} ${offGrid.length === 1 ? "is" : "are"} off the grid (swing/triplets/free), rounded to the nearest step: ${list.join(", ")}${offGrid.length > 10 ? " …" : ""}`,
    );
  }
  return out.join("\n");
}
