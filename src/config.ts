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
}

export const DEFAULT_CONFIG: Config = {
  host: "root@mpc-live-iii.local",
  extraProjectDirs: [],
  connectTimeoutSeconds: 5,
  copyMaxAgeSeconds: 30,
  readOnly: false,
};

type Env = Record<string, string | undefined>;

/** `root@mpc.local` → `mpc.local` */
export function hostName(host: string): string {
  return host.slice(host.lastIndexOf("@") + 1);
}

export function configFile(env: Env): string {
  return join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "mpc-bridge", "config.json");
}

export function cacheDir(env: Env): string {
  return join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "mpc-bridge");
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
    if (obj.readOnly !== undefined) {
      if (typeof obj.readOnly !== "boolean") bad(`"readOnly" must be true or false`);
      config.readOnly = obj.readOnly as boolean;
    }
  }

  const envHost = env.MPC_HOST?.trim();
  if (envHost) config.host = envHost;
  return config;
}
