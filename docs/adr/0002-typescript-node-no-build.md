# 0002 TypeScript on Node 24, no build step

**Status:** Accepted · **Date:** 2026-11-28 · **Ticket:** –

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
