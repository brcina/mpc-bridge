import type { NoCopy } from "./channel.ts";

export type FetchError =
  | { kind: "config"; file: string; problem: string }
  | { kind: "notFound"; name: string; similar: string[] }
  /** The open project gives no content without a copy; `name` is missing for a project that was never saved. */
  | { kind: "noCopy"; reason: NoCopy; name?: string }
  | { kind: "noCurrentProject" }
  | { kind: "openNotFound"; name: string }
  | { kind: "offline"; host: string }
  | { kind: "hostKey"; host: string }
  | { kind: "hostKeyChanged"; host: string }
  | { kind: "loginRefused"; host: string }
  | { kind: "connectionRefused"; host: string }
  | { kind: "device"; stderr: string }
  | { kind: "fileNotFound"; path: string }
  | { kind: "invalidFile"; path: string; problem: string }
  | { kind: "local"; path: string; problem: string };

export class FetchFailure extends Error {
  readonly error: FetchError;
  constructor(error: FetchError) {
    super(error.kind);
    this.error = error;
  }
}

const LOCAL_PROBLEMS: Record<string, string> = {
  ENOENT: "not found",
  EACCES: "permission denied",
  EPERM: "permission denied",
  ENOSPC: "disk full",
  EDQUOT: "disk quota exceeded",
  ENOTDIR: "a part of the path is a file, not a folder",
  EISDIR: "is a folder, not a file",
  EROFS: "read-only file system",
};

/** A failed file operation on this computer (cache, local .xpj) as a `local` error; undefined for anything else. */
export function localError(err: unknown): FetchError | undefined {
  const e = err as NodeJS.ErrnoException;
  if (!(err instanceof Error) || typeof e.code !== "string" || typeof e.syscall !== "string") return undefined;
  return { kind: "local", path: e.path ?? "", problem: LOCAL_PROBLEMS[e.code] ?? e.code };
}
