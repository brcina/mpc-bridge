/** What is in front of the user on the MPC right now, in words. */
import { sendState, CHANNEL_ROOTS, type ChannelRoots, type StateAnswer, type CurrentState } from "./channel.ts";
import { loadConfig, type Config } from "./config.ts";
import { FetchFailure } from "./errors.ts";
import type { Deps } from "./source.ts";

/** The most a reading may add to the overview; after that the overview comes without it. */
export const STATE_BUDGET_MS = 3000;

/** The state for `get_current_state` and `mpc-mate state`; the answer is all the user asked for, so it waits its time. */
export async function readCurrentState(deps: Deps, roots: ChannelRoots = CHANNEL_ROOTS): Promise<string> {
  const config = loadConfig(deps.env);
  // read-only mode works without the script (007/D14)
  if (config.readOnly) throw new FetchFailure({ kind: "noState", reason: "read-only mode is on" });
  const answer = await sendState(deps.run, config, roots);
  if (answer.kind === "none") throw new FetchFailure({ kind: "noState", reason: answer.reason });
  return stateText(answer);
}

/** The state for an overview that rests on an earlier copy: it never fails and never takes longer than the budget. */
export async function stateForOverview(deps: Deps, config: Config, budgetMs = STATE_BUDGET_MS): Promise<StateAnswer> {
  const signal = AbortSignal.timeout(budgetMs);
  try {
    return await sendState(deps.run, config, CHANNEL_ROOTS, signal);
  } catch {
    return { kind: "none", reason: signal.aborted ? "no answer in time" : "script does not answer" };
  }
}

/** One line for the head of the overview: the state, or why there is none. */
export function stateText(answer: StateAnswer): string {
  return answer.kind === "state" ? describeState(answer.state) : `Current state not available: ${answer.reason}.`;
}

/** Track types of the master section: they have no column in the matrix. */
const MASTER_TYPES = new Set(["Output", "Send", "Submix"]);

const pad2 = (n: number) => String(n).padStart(2, "0");

function clock(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** A name in quotes, on one line whatever it holds. */
const quoted = (name: string) => `"${name.replace(/[\r\n]+/g, "↵")}"`;

function selectedTrack(s: CurrentState): string | undefined {
  if (s.trackName === undefined) return undefined;
  const details = [s.trackType, s.preset && `preset ${quoted(s.preset)}`].filter(Boolean).join(", ");
  return `track ${quoted(s.trackName)}${details && ` (${details})`}`;
}

/** The selected clip and track. Tracks are counted from 1, as everywhere in the tools. */
function selection(s: CurrentState): string | undefined {
  const track = selectedTrack(s);
  if (s.trackType !== undefined && MASTER_TYPES.has(s.trackType)) return track && `${track}, not a track of the matrix`;
  if (!s.slot) return track;
  const { column, row } = s.slot;
  const clip = s.clipName ? `clip ${quoted(s.clipName)}` : s.clipName === "" ? "clip without a name" : "clip";
  const what =
    row === 0
      ? "arrangement"
      : s.hasClip === undefined
        ? `slot in scene ${row}`
        : `${s.hasClip ? clip : "empty slot"} in scene ${row}`;
  // in the matrix the track follows the clip; whether it does everywhere was not seen on the device
  if (track && s.track === column) return `${what} of ${track}`;
  return `${what} of track number ${column + 1}${track ? `; selected track: ${track}` : ""}`;
}

export function describeState(s: CurrentState): string {
  const parts = [
    selection(s),
    s.playing === undefined ? undefined : s.playing ? "the MPC plays" : "the MPC stands still",
    s.record === "waiting" ? "recording is armed" : s.record === "running" ? "the MPC records" : undefined,
    s.mode && `screen ${s.mode}`,
    s.popup && s.popup !== "No Popup" ? `open dialog or menu: ${s.popup}` : undefined,
    s.tempo !== undefined ? `project tempo ${Math.round(s.tempo * 100) / 100}` : undefined,
    s.started &&
      (s.started.length === 0
        ? "no clip started"
        : `started clips${s.playing === false ? " (silent while the MPC stands still)" : ""}: ` +
          s.started
            .map((c) => `${c.trackName ? quoted(c.trackName) : `track number ${c.column + 1}`} scene ${c.row}`)
            .join(", ")),
  ].filter(Boolean);
  const master = s.trackType !== undefined && MASTER_TYPES.has(s.trackType);
  const unread = [
    !s.slot && !master && "selected clip",
    s.slot && s.slot.row > 0 && s.hasClip === undefined && "whether the slot holds a clip",
    s.hasClip && s.clipName === undefined && "name of the clip",
    s.trackName === undefined ? "selected track" : s.track === undefined && "number of the selected track",
    s.trackName !== undefined && s.trackType === undefined && "type of the track",
    // only a plugin track has a preset to read
    s.trackType === "Plugin" && s.preset === undefined && "preset",
    s.mode === undefined && "screen",
    s.popup === undefined && "dialog",
    s.playing === undefined && "playback",
    s.record === undefined && "recording",
    s.tempo === undefined && "tempo",
    !s.started && "started clips",
  ].filter(Boolean);
  return (
    `In front of you (read ${clock(s.at)}): ${parts.join("; ") || "nothing could be read"}.` +
    (unread.length > 0 ? ` Unknown: ${unread.join(", ")}.` : "") +
    (s.playing ? " Which sequence is selected is not known while the MPC plays; stop it to find out." : "")
  );
}
