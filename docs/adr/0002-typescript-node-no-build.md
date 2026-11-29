# 0002 TypeScript on Node 24, no build step

**Status:** Accepted · **Date:** 2026-11-28 · **Spec:** –

## Context

Python was the first idea; JavaScript/TypeScript is preferred. The MCP server needs an official SDK anyway
(`@modelcontextprotocol/sdk` exists for TypeScript).

## Decision

TypeScript, run directly by Node ≥ 24 (type stripping). `tsc` only for type checking (`noEmit`,
`erasableSyntaxOnly`), tests with `node:test`. No runtime dependencies except the MCP SDK.

## Consequences

- No build step; `node src/cli.ts` runs directly.
- Erasable TS syntax only: no `enum`, no parameter properties, imports with a `.ts` extension.
- The Node version is pinned in `.nvmrc`.
- Amended 2026-11-29 (004 design): the MCP SDK is the v2 package `@modelcontextprotocol/server`; it requires `zod`,
  which counts as part of "the MCP SDK" and is also used for the tool input schemas.
- Amended 2026-11-29 (PR #1 review): `commander` for the CLI (subcommands, help, option checks); hand-written
  argument handling was hard to read. It has no dependencies of its own.
- Node strips TypeScript only outside `node_modules`: the CLI is installed with `npm link` from a clone, not from
  the npm registry.
