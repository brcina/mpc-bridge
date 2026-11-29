export type FetchError =
  | { kind: "config"; file: string; problem: string }
  | { kind: "notFound"; name: string; similar: string[] }
  | { kind: "noCurrentProject" }
  | { kind: "openNotFound"; name: string }
  | { kind: "offline"; host: string; notCached?: { name: string; similar: string[] } }
  | { kind: "hostKey"; host: string }
  | { kind: "loginRefused"; host: string }
  | { kind: "connectionRefused"; host: string }
  | { kind: "device"; stderr: string }
  | { kind: "fileNotFound"; path: string }
  | { kind: "invalidFile"; path: string; problem: string };

export class FetchFailure extends Error {
  readonly error: FetchError;
  constructor(error: FetchError) {
    super(error.kind);
    this.error = error;
  }
}
