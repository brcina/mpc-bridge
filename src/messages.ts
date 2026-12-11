import { hostName } from "./config.ts";
import type { FetchError } from "./errors.ts";
import { MAX_SIMILAR } from "./projects.ts";

const WIFI_HINT = "Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?";
const MCP_WIFI_HINT = "Is the MPC on, on the same Wi-Fi, with developer mode enabled?";

const similarList = (names: string[]) =>
  names.length > MAX_SIMILAR ? `${names.slice(0, MAX_SIMILAR).join(", ")} …` : names.join(", ");

interface Described {
  message: string;
  /** CLI exit code. */
  code: number;
}

/** Message and exit code of an error; the MCP variant names no CLI commands. */
export function describeError(e: FetchError, target: "cli" | "mcp"): Described {
  const cli = target === "cli";
  switch (e.kind) {
    case "config":
      return { code: 2, message: cli ? `${e.file}: ${e.problem}` : `Invalid config file ${e.file}: ${e.problem}` };
    case "notFound": {
      const hint =
        e.similar.length > 0
          ? ` Similar: ${similarList(e.similar)}`
          : cli
            ? " mpc-bridge list shows all projects."
            : "";
      return { code: 1, message: `Project "${e.name}" not found.${hint}` };
    }
    case "noCurrentProject":
      return {
        code: 1,
        message: cli
          ? "No open project detected (new and not saved yet?).\nName a project: mpc-bridge overview <name> · all projects: mpc-bridge list"
          : "No open project detected on the MPC (new and not saved yet?). Ask the user to save it once.",
      };
    case "openNotFound":
      return { code: 1, message: `Open project "${e.name}" not found on the drives (drive removed?).` };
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
      // a changed key may also be another device posing as the MPC: the hint keeps that condition (020/D4)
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
