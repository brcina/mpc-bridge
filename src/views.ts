/**
 * The three song views shared by the CLI and the MCP server: argument resolution plus rendering.
 */
import type { Project, Track } from "./model.ts";
import { selectRange } from "./range.ts";
import { renderMaterial, renderOverview, renderSequence, resolveScene, resolveSequence, resolveTrack, trackList } from "./render.ts";

export type ViewResult =
  | { text: string }
  /** Nothing matched; the message names what exists. */
  | { notFound: string }
  | { invalid: string; /** Contradictory arguments (the CLI's usage error). */ usage: boolean };

interface TrackArgs {
  /** Names or 1-based numbers; missing or empty means all tracks. */
  tracks?: readonly (string | number)[];
  steps?: 16 | 32;
}

interface SequenceArgs extends TrackArgs {
  sequence?: string | number;
  locator?: string | number;
  /** `"17"` or `"17-32"`; a number is that bar. */
  bars?: string | number;
}

interface MaterialArgs extends TrackArgs {
  scene: string | number;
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

export function overviewText(project: Project): ViewResult {
  return { text: renderOverview(project) };
}

export function sequenceText(project: Project, args: SequenceArgs = {}): ViewResult {
  const seq = resolveSequence(project, args.sequence);
  if (!seq) {
    const list = project.sequences.map((s) => `${s.index + 1} "${s.name}"`).join(", ");
    return { notFound: `Sequence ${args.sequence} not found. Sequences: ${list}` };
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
  const tracks = pickTracks(project, args.tracks);
  if (tracks && "notFound" in tracks) return tracks;
  return { text: renderSequence(project, seq, sel, tracks, { steps: args.steps }) };
}

export function materialText(project: Project, args: MaterialArgs): ViewResult {
  const scene = resolveScene(project, args.scene);
  if (!scene) {
    const list = project.scenes.map((s) => `${s.number} "${s.name}"`).join(", ") || "none";
    return { notFound: `Scene "${args.scene}" not found. Scenes with content: ${list}` };
  }
  const tracks = pickTracks(project, args.tracks);
  if (tracks && "notFound" in tracks) return tracks;
  return { text: renderMaterial(project, scene, tracks, { steps: args.steps }) };
}
