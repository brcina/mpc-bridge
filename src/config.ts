import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { FetchFailure } from "./errors.ts";

export interface Config {
  host: string;
  extraProjectDirs: string[];
  connectTimeoutSeconds: number;
  /** A copy younger than this is used again; 0 saves on every read. */
  copyMaxAgeSeconds: number;
  /** The open project is read from its saved file, and no copy is asked for. */
  readOnly: boolean;
  /** The answer of the script to `ping`, `state`, `write`, `takeback` and `reload`. */
  answerSeconds: number;
  /** The answer of the script to `save`. */
  saveSeconds: number;
  /** `ready` of the new script after `reload` and `deploy --restart`. */
  reloadSeconds: number;
  /** Every SSH call as a whole. */
  sshSeconds: number;
  /** How long one SSH connection stays open for the next call; 0 opens a new one every time. */
  sshKeepSeconds: number;
  /** Where the shared SSH connection keeps its socket; set from the environment, no key of the config file. */
  controlDir?: string;
}

export const DEFAULT_CONFIG: Config = {
  host: "root@mpc-live-iii.local",
  extraProjectDirs: [],
  connectTimeoutSeconds: 5,
  copyMaxAgeSeconds: 30,
  readOnly: false,
  answerSeconds: 2,
  saveSeconds: 60,
  reloadSeconds: 30,
  sshSeconds: 30,
  sshKeepSeconds: 60,
};

type Env = Record<string, string | undefined>;

/** `root@mpc.local` → `mpc.local` */
export function hostName(host: string): string {
  return host.slice(host.lastIndexOf("@") + 1);
}

export function configFile(env: Env): string {
  return join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "mpc-mate", "config.json");
}

export function cacheDir(env: Env): string {
  return join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "mpc-mate");
}

export function loadConfig(env: Env): Config {
  const file = configFile(env);
  const bad = (problem: string): never => {
    throw new FetchFailure({ kind: "config", file, problem });
  };

  const config: Config = { ...DEFAULT_CONFIG };
  let text: string | undefined;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") bad((err as Error).message);
  }

  if (text !== undefined) {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      bad(`invalid JSON: ${(err as Error).message}`);
    }
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) bad("must be a JSON object");
    const obj = raw as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (!Object.hasOwn(DEFAULT_CONFIG, key)) bad(`unknown key "${key}"`);
    }
    if (obj.host !== undefined) {
      if (typeof obj.host !== "string" || !obj.host.trim()) bad(`"host" must be a non-empty string`);
      config.host = (obj.host as string).trim();
    }
    if (obj.extraProjectDirs !== undefined) {
      const dirs = obj.extraProjectDirs;
      if (!Array.isArray(dirs) || !dirs.every((d) => typeof d === "string" && d.startsWith("/"))) {
        bad(`"extraProjectDirs" must be an array of absolute paths`);
      }
      config.extraProjectDirs = dirs as string[];
    }
    const timeout = obj.connectTimeoutSeconds;
    if (timeout !== undefined) {
      if (typeof timeout !== "number" || !Number.isInteger(timeout) || timeout < 1) {
        bad(`"connectTimeoutSeconds" must be a positive integer`);
      }
      config.connectTimeoutSeconds = timeout as number;
    }
    const age = obj.copyMaxAgeSeconds;
    if (age !== undefined) {
      if (typeof age !== "number" || !Number.isInteger(age) || age < 0) {
        bad(`"copyMaxAgeSeconds" must be an integer from 0`);
      }
      config.copyMaxAgeSeconds = age as number;
    }
    for (const [key, min] of [
      ["answerSeconds", 1],
      ["saveSeconds", 1],
      ["reloadSeconds", 1],
      ["sshSeconds", 1],
      ["sshKeepSeconds", 0],
    ] as const) {
      const value = obj[key];
      if (value === undefined) continue;
      if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
        bad(min === 0 ? `"${key}" must be an integer from 0` : `"${key}" must be a positive integer`);
      }
      config[key] = value as number;
    }
    if (obj.readOnly !== undefined) {
      if (typeof obj.readOnly !== "boolean") bad(`"readOnly" must be true or false`);
      config.readOnly = obj.readOnly as boolean;
    }
  }

  config.controlDir = cacheDir(env);
  const envHost = env.MPC_HOST?.trim();
  if (envHost) config.host = envHost;
  return config;
}
