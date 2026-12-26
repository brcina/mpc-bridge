import type { NoCopy } from "./channel.ts";
import { hostName } from "./config.ts";
import type { FetchError, WriteRefusal } from "./errors.ts";
import { stateText } from "./state.ts";
import { MAX_SIMILAR } from "./projects.ts";

const WIFI_HINT = "Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?";
const MCP_WIFI_HINT = "Is the MPC on, on the same Wi-Fi, with developer mode enabled?";

const similarList = (names: string[]) =>
  names.length > MAX_SIMILAR ? `${names.slice(0, MAX_SIMILAR).join(", ")} …` : names.join(", ");

const CONFIG_HINT = "~/.config/mpc-mate/config.json";

/** What helps against each reason, as a sentence for the CLI and one for the assistant. */
const NO_COPY_HELP: Record<NoCopy, { cli: string; mcp: string }> = {
  "MPC is playing": { cli: "Stop playback and ask again,", mcp: "Playback must stop first." },
  "MPC is recording": { cli: "Stop recording and ask again,", mcp: "Recording must stop first." },
  "a dialog or menu is open on the MPC": {
    cli: "Close the dialog or menu on the MPC and ask again,",
    mcp: "The dialog or menu on the MPC must be closed first.",
  },
  "script not installed": {
    cli: "Install the script with: mpc-mate script install <file> --restart,",
    mcp: "The script must be installed on the MPC first.",
  },
  "script does not answer": {
    cli: "The script on the MPC does not answer over USB MIDI. Is the MPC app running, are Enable Enhancements and Unverified Controller Scripts on, and is the script version 4? Install it with: mpc-mate script install <file> --restart,",
    mcp: "The script on the MPC does not answer over USB MIDI: the MPC app must run with Enable Enhancements and Unverified Controller Scripts on and the script of version 4 (the user installs it with: mpc-mate script install <file> --restart).",
  },
  "answer cut": {
    cli: "Part of the answer of the script was lost on the way. Ask again,",
    mcp: "Part of the answer of the script was lost. Asking again may help.",
  },
  "script is outdated": {
    cli: "Install the current script with: mpc-mate script install <file> --restart,",
    mcp: "The script on the MPC must be replaced by the current one (the user runs: mpc-mate script install <file> --restart).",
  },
  "saving failed": { cli: "Ask again,", mcp: "Asking again may help." },
};

/** The help for the CLI as a sentence of its own. */
export const cliHelp = (reason: NoCopy) => NO_COPY_HELP[reason].cli.replace(/,$/, ".");

const list = (names: string[]) => names.join(", ");

/** What else a silent script may mean, for a command that may have run (008/D17) and for one that never reached it. */
const NO_ANSWER_CAUSES =
  "If the script does not answer at all (MPC app not running, script not loaded, or older than version 4), install it with: mpc-mate script install <file> --restart";

/** What a refused write or take-back says; `cli` and `mcp` differ only in the hint for a missing copy. */
export function describeRefusal(r: WriteRefusal, target: "cli" | "mcp"): string {
  switch (r.code) {
    case "readOnly":
      return `Not done: read-only mode is on ("readOnly": true in ${CONFIG_HINT}). Nothing on the MPC was changed.`;
    case "invalid":
      return `Not written: ${r.problem}. Nothing on the MPC was changed.`;
    case "trackUnknown":
      return `Not written: no track "${r.track}". Tracks: ${list(r.known)}.`;
    case "sceneUnknown":
      return `Not written: scene ${r.scene} does not exist (scenes 1 to ${r.scenes}; no scenes are added).`;
    case "occupied": {
      const free =
        r.free.length > 0 ? `Free in ${r.track}: scenes ${list(r.free.map(String))}.` : `${r.track} has no free scene.`;
      const ours = r.ours ? " It is the clip written last by this tool; take it back first if it should go." : "";
      return `Not written: ${r.track}, scene ${r.scene} holds a clip.${ours} ${free}`;
    }
    case "trackType":
      return `Not written: ${r.track} is not a plugin track${r.type ? ` (it is a ${r.type} track)` : ""}; only plugin tracks are written to so far.`;
    case "sourceMissing":
      return `Not written: there is no clip to copy in ${r.track}, scene ${r.scene}.`;
    case "state": {
      const help = target === "cli" ? cliHelp(r.reason) : NO_COPY_HELP[r.reason].mcp;
      return `Not done: ${r.reason}. ${help} Nothing on the MPC was changed.`;
    }
    case "late":
      if (r.takeBack)
        return `No answer in time. The clip may have been taken back after all: look at the matrix on the MPC before asking again. ${NO_ANSWER_CAUSES}`;
      return `No answer in time. The clip may have been written after all: look at the matrix on the MPC before asking again. ${NO_ANSWER_CAUSES}`;
    case "failed": {
      const said = r.detail ? ` The MPC says: ${r.detail}` : "";
      return r.rolledBack
        ? `Not written: the MPC did not do all steps; the clip was taken out again, the state is as before.${said}`
        : `The MPC did not do all steps and the part could not be taken out again. Look at the matrix on the MPC and delete the clip by hand.${said}`;
    }
    case "takeBack":
      return {
        nothing: "Not taken back: there is nothing to take back (the script knows no write since the app started).",
        history:
          "Not taken back: the history changed since the write (Undo or another change), or the clip is not as written. Undo it on the MPC or delete the clip by hand.",
        failed: `Not taken back: the MPC did not do it. Look at the matrix on the MPC.${r.detail ? ` The MPC says: ${r.detail}` : ""}`,
      }[r.why];
  }
}

interface Described {
  message: string;
  /** CLI exit code. */
  code: number;
}

/** Message and exit code of an error; the MCP variant names no CLI commands. */
export function describeError(e: FetchError, target: "cli" | "mcp"): Described {
  const described = describe(e, target);
  // a refused overview still says what is in front of the user; the same reason is not told twice
  if (e.kind !== "noCopy" || !e.state || (e.state.kind === "none" && e.state.reason === e.reason)) return described;
  return { ...described, message: `${described.message}\n${stateText(e.state)}` };
}

function describe(e: FetchError, target: "cli" | "mcp"): Described {
  const cli = target === "cli";
  switch (e.kind) {
    case "refused":
      return { code: 1, message: describeRefusal(e.refusal, target) };
    case "config":
      return { code: 2, message: cli ? `${e.file}: ${e.problem}` : `Invalid config file ${e.file}: ${e.problem}` };
    case "notFound": {
      const hint =
        e.similar.length > 0 ? ` Similar: ${similarList(e.similar)}` : cli ? " mpc-mate list shows all projects." : "";
      return { code: 1, message: `Project "${e.name}" not found.${hint}` };
    }
    case "noCopy": {
      const help = NO_COPY_HELP[e.reason];
      if (e.name === undefined)
        return {
          code: 1,
          message: cli
            ? `No copy of the unsaved project: ${e.reason}.`
            : `No copy of the unsaved project: ${e.reason}. Tell the user the reason. ${help.mcp}`,
        };
      const what = `No copy of the open project ${e.name}: ${e.reason}.`;
      return cli
        ? { code: 1, message: `${what}\n${help.cli} or read the saved file: set "readOnly": true in ${CONFIG_HINT}.` }
        : {
            code: 1,
            message: `${what} Tell the user the reason. ${help.mcp} Or the user can switch to read-only mode ("readOnly": true in ${CONFIG_HINT}): then the saved file is read, unsaved changes stay invisible and no clips can be written.`,
          };
    }
    case "noState": {
      const what = `Current state not available: ${e.reason}.`;
      if (e.reason === "read-only mode is on")
        return {
          code: 1,
          message: `${what} It comes from the script on the MPC, which "readOnly": true in ${CONFIG_HINT} leaves out.`,
        };
      // nothing answered, so the script may not be there at all: the causes, not "ask again"
      if (e.reason === "no answer in time") return { code: 1, message: `${what} ${NO_ANSWER_CAUSES}` };
      if (e.reason === "the script could not read it") return { code: 1, message: `${what} Asking again may help.` };
      const help = NO_COPY_HELP[e.reason];
      return { code: 1, message: `${what} ${cli ? help.cli.replace(/,$/, ".") : help.mcp}` };
    }
    case "noCurrentProject":
      return {
        code: 1,
        message: cli
          ? "No open project detected (new and not saved yet?).\nName a project: mpc-mate overview <name> · all projects: mpc-mate list"
          : "No open project detected on the MPC (new and not saved yet?). Ask the user to save it once.",
      };
    case "openNotFound":
      return { code: 1, message: `Open project "${e.name}" not found on the drives (drive removed?).` };
    case "noCable":
      return {
        code: 3,
        message: cli
          ? "No USB MIDI connection to the MPC: plug in the USB cable (MPC Live III MIDI 1 not found)."
          : "No USB MIDI connection to the MPC: the user must plug in the USB cable (MPC Live III MIDI 1 not found).",
      };
    case "noPermission":
      return {
        code: 3,
        message: cli
          ? "No permission to use the USB MIDI port of the MPC.\nAdd your user to the group audio: sudo usermod -aG audio $USER, then log in again."
          : "No permission to use the USB MIDI port of the MPC. The user must be in the group audio (sudo usermod -aG audio $USER, then log in again).",
      };
    case "portBusy":
      return {
        code: 3,
        message: `Another program, or another command of mpc-mate, is still using the USB MIDI port of the MPC${e.pid === undefined ? "" : ` (pid ${e.pid})`}.`,
      };
    case "portUnreadable":
      return {
        code: 3,
        message: `Cannot read ${e.path} (${e.problem}). Without it mpc-mate cannot tell whether the USB MIDI port of the MPC is its own.`,
      };
    case "requestTooLarge":
      return {
        code: 1,
        message: `Not sent: the request has ${Math.ceil(e.bytes / 1024)} KB, at most ${e.limit / 1024} KB fit into one message. Write fewer notes at once.`,
      };
    case "offline": {
      const host = hostName(e.host);
      return {
        code: 3,
        message: cli
          ? `Offline: ${host} not reachable.\n${WIFI_HINT}`
          : `Offline: ${host} not reachable. ${MCP_WIFI_HINT}`,
      };
    }
    case "hostKey":
      return {
        code: 3,
        message: cli
          ? `SSH does not know the host key of ${hostName(e.host)} yet.\nConnect once by hand and confirm: ssh ${e.host}`
          : `SSH does not know the host key of ${hostName(e.host)} yet. The user must connect once by hand: ssh ${e.host}`,
      };
    case "hostKeyChanged": {
      // a changed key may also be another device posing as the MPC: the hint keeps that condition
      const name = hostName(e.host);
      return {
        code: 3,
        message: cli
          ? `The host key of ${name} has changed.\nIf the MPC was reflashed: ssh-keygen -R ${name}, then connect once by hand: ssh ${e.host}\nOtherwise do not connect: another device may pose as the MPC.`
          : `The host key of ${name} has changed. If the MPC was reflashed, the user must remove the old key (ssh-keygen -R ${name}) and connect once by hand; otherwise do not connect, another device may pose as the MPC.`,
      };
    }
    case "loginRefused":
      return {
        code: 3,
        message: cli
          ? `SSH login to ${e.host} refused: no matching key.\nCopy your key once: ssh-copy-id ${e.host}`
          : `SSH login to ${e.host} refused: no matching key. The user must set up an SSH key.`,
      };
    case "connectionRefused":
      return { code: 3, message: `${hostName(e.host)} refuses SSH connections. Is developer mode enabled?` };
    case "device":
      return {
        code: 3,
        message: cli
          ? e.stderr || "Command on the MPC failed."
          : `Command on the MPC failed${e.stderr ? `: ${e.stderr}` : "."}`,
      };
    case "fileNotFound":
      return { code: 1, message: `File not found: ${e.path}` };
    case "local":
      return {
        code: 5,
        message: cli
          ? `Local error: ${e.path ? `${e.path}: ` : ""}${e.problem}`
          : `A file on this computer cannot be read or written (${e.problem}). The user should check disk space and file permissions.`,
      };
    case "invalidFile":
      return { code: 4, message: cli ? `${e.path}: ${e.problem}` : `Project file is not valid: ${e.problem}` };
  }
}
