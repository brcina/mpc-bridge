/**
 * The three song views shared by the CLI and the MCP server: argument resolution plus rendering.
 */
import { isDrumTrack, type Project, type Track } from "./model.ts";
import { padList, selectPads, type PadFocus } from "./pads.ts";
import { selectMaterialBars, selectRange } from "./range.ts";
import {
  entriesFor,
  materialSignature,
  renderMaterial,
  renderOverview,
  renderSequence,
  resolveScene,
  resolveSequence,
  resolveTrack,
  trackList,
} from "./render.ts";

export type ViewResult =
  | { text: string }
  /** Nothing matched; the message names what exists. */
  | { notFound: string }
  | { invalid: string; /** Contradictory arguments (the CLI's usage error). */ usage: boolean };

interface TrackArgs {
  /** Names or 1-based numbers; missing or empty means all tracks. */
  tracks?: readonly (string | number)[];
  steps?: 16 | 32;
  /** Pads of one drum kit, by label or exact name; needs exactly one track. Empty means no selection. */
  pads?: readonly string[];
}

interface SequenceArgs extends TrackArgs {
  sequence?: string | number;
  locator?: string | number;
  /** `"17"` or `"17-32"`; a number is that bar. */
  bars?: string | number;
}

interface MaterialArgs extends TrackArgs {
  scene: string | number;
  /** `"3"` or `"3-4"`; a number is that bar. Numbered as the output shows the clips. */
  bars?: string | number;
}

function pickTracks(project: Project, refs?: readonly (string | number)[]): Track[] | { notFound: string } | undefined {
  const wanted = (refs ?? []).map((r) => (typeof r === "string" ? r.trim() : r)).filter((r) => r !== "");
  if (!wanted.length) return undefined;
  const tracks: Track[] = [];
  const missing: string[] = [];
  for (const ref of wanted) {
    const t = resolveTrack(project, ref);
    if (t) tracks.push(t);
    else missing.push(String(ref));
  }
  if (missing.length) return { notFound: `Track "${missing.join('", "')}" not found. Tracks: ${trackList(project)}` };
  return tracks;
}

/** The pads asked for, trimmed; blank entries are ignored. */
function padRefs(args: TrackArgs): string[] {
  return (args.pads ?? []).map((r) => r.trim()).filter((r) => r !== "");
}

/** Checks that `pads` fits the tracks: one drum kit with pads. */
function checkPads(tracks: Track[] | undefined): { invalid: string; usage: boolean } | undefined {
  if (!tracks) return { invalid: "pads needs the drum kit in tracks.", usage: true };
  const distinct = [...new Set(tracks)];
  if (distinct.length > 1)
    return { invalid: `pads works on one drum kit; tracks names ${distinct.length}.`, usage: true };
  const t = distinct[0]!;
  if (isDrumTrack(t) && t.kind !== "drum")
    return { invalid: `${t.name} is a drum plugin and has no pads; ask for the whole track.`, usage: false };
  if (t.kind !== "drum") return { invalid: `${t.name} is not a drum kit; pads work on drum kits only.`, usage: false };
  if (t.pads.length === 0) return { invalid: `${t.name} has no pads with samples.`, usage: false };
  return undefined;
}

/** The selection of pads, or the not-found message naming the unknown ones and the kit's pads. */
function focusFor(track: Track, refs: string[]): PadFocus | { notFound: string } {
  const sel = selectPads(track, refs);
  if ("unknown" in sel) {
    const noun = sel.unknown.length === 1 ? "Pad" : "Pads";
    return { notFound: `${noun} "${sel.unknown.join('", "')}" not found in ${track.name}. Pads: ${padList(track)}` };
  }
  return { track, ...sel };
}

export function overviewText(project: Project): ViewResult {
  return { text: renderOverview(project) };
}

export function sequenceText(project: Project, args: SequenceArgs = {}): ViewResult {
  const seq = resolveSequence(project, args.sequence);
  if (!seq) {
    const list = project.sequences.map((s) => `${s.index + 1} "${s.name}"`).join(", ");
    return { notFound: `Sequence ${args.sequence} not found. Sequences: ${list}` };
  }
  const refs = padRefs(args);
  // with pads the tracks come first, so a wrong call is reported before "choose a range"
  const tracks = pickTracks(project, args.tracks);
  if (refs.length && tracks && "notFound" in tracks) return tracks;
  if (refs.length) {
    const bad = checkPads(tracks as Track[] | undefined);
    if (bad) return bad;
  }
  const locator = String(args.locator ?? "").trim();
  const bars = String(args.bars ?? "").trim();
  const sel = selectRange(seq, {
    ...(locator && { locator }),
    ...(bars && { bars }),
  });
  if (sel.kind === "error") {
    return sel.invalid ? { invalid: sel.message, usage: sel.usage === true } : { notFound: sel.message };
  }
  if (tracks && "notFound" in tracks) return tracks;
  let focus: PadFocus | undefined;
  if (refs.length) {
    const f = focusFor((tracks as Track[])[0]!, refs);
    if ("notFound" in f) return f;
    focus = f;
  }
  return { text: renderSequence(project, seq, sel, tracks, { steps: args.steps, ...(focus && { focus }) }) };
}

export function materialText(project: Project, args: MaterialArgs): ViewResult {
  const scene = resolveScene(project, args.scene);
  if (!scene) {
    const list = project.scenes.map((s) => `${s.number} "${s.name}"`).join(", ") || "none";
    return { notFound: `Scene "${args.scene}" not found. Scenes with content: ${list}` };
  }
  const tracks = pickTracks(project, args.tracks);
  if (tracks && "notFound" in tracks) return tracks;
  const refs = padRefs(args);
  if (refs.length) {
    const bad = checkPads(tracks);
    if (bad) return bad;
  }
  let bars: { startBar: number; endBar: number } | undefined;
  const text = String(args.bars ?? "").trim();
  if (text) {
    const clips = entriesFor(project, scene.clips, tracks).map((e) => e.clip);
    const sel = selectMaterialBars(clips, materialSignature(project), text);
    if (sel.kind === "error")
      return sel.invalid ? { invalid: sel.message, usage: sel.usage === true } : { notFound: sel.message };
    if (sel.kind === "range") bars = { startBar: sel.startBar, endBar: sel.endBar };
  }
  let focus: PadFocus | undefined;
  if (refs.length) {
    const f = focusFor(tracks![0]!, refs);
    if ("notFound" in f) return f;
    focus = f;
  }
  return {
    text: renderMaterial(project, scene, tracks, { steps: args.steps, ...(bars && { bars }), ...(focus && { focus }) }),
  };
}
