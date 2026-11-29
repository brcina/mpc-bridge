import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { FetchFailure } from "./errors.ts";

export interface Config {
  host: string;
  extraProjectDirs: string[];
  cacheVersions: number;
  connectTimeoutSeconds: number;
}

export const DEFAULT_CONFIG: Config = {
  host: "root@mpc-live-iii.local",
  extraProjectDirs: [],
  cacheVersions: 20,
  connectTimeoutSeconds: 5,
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
    for (const key of ["cacheVersions", "connectTimeoutSeconds"] as const) {
      const v = obj[key];
      if (v === undefined) continue;
      if (typeof v !== "number" || !Number.isInteger(v) || v < 1) bad(`"${key}" must be a positive integer`);
      config[key] = v as number;
    }
  }

  const envHost = env.MPC_HOST?.trim();
  if (envHost) config.host = envHost;
  return config;
}
