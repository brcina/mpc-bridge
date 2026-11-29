# 0002 TypeScript on Node 24, no build step

**Status:** Accepted · **Date:** 2026-11-28 · **Spec:** –

## Context

Python was the first idea; JavaScript/TypeScript is preferred. The MCP server needs an official SDK anyway
(`@modelcontextprotocol/sdk` exists for TypeScript).

## Decision

TypeScript, run directly by Node ≥ 24 (type stripping). `tsc` only for type checking (`noEmit`,
`erasableSyntaxOnly`), tests with `node:test`. Runtime dependencies are fine where they replace hand-written code
that would be harder to read or maintain; each one is listed with its purpose in `CONTRIBUTING.md`.

## Consequences

- No build step; `node src/cli.ts` runs directly.
- Erasable TS syntax only: no `enum`, no parameter properties, imports with a `.ts` extension.
- The Node version is pinned in `.nvmrc`.
- Amended 2026-11-29 (PR #1 review): the original "no runtime dependencies except the MCP SDK" was never an explicit
  choice and is dropped.
- Node strips TypeScript only outside `node_modules`: the CLI is installed with `npm link` from a clone, not from
  the npm registry.
