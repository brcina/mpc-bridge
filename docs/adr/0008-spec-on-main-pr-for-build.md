# 0008 Specs are written on `main`, only the build gets a pull request

**Status:** Accepted · **Date:** 2026-12-12 · **Spec:** – · Amends [0007](0007-spec-driven-workflow.md)

## Context

Under ADR 0007 a spec and its code shared one branch and one pull request. Three things got in the way:

- Drafts stayed on their branches (026, 027) and were not visible on `main`; the roadmap could only name the branch.
- The review mixed two questions, "is this what we want?" and "is it built well?". For 028 that was one diff of more
  than 10,000 lines.
- Trial code had no place. 006 is research, but was listed as a build for days.

Two pull requests per spec, one for the text and one for the code, were considered. For a one-person project the first
would only add a merge button: the text is reviewed locally anyway, and the checks run on every push to `main` as well.

## Decision

- Idea, requirements and design are written and approved directly on `main`, without a branch or pull request. The user
  reads and edits them as files.
- `ROADMAP.md` alone says whether a spec is approved ("Ready").
- The build happens on a branch `spec/NNN-…` and ends with one pull request. It starts only on the user's word.
- Research is an optional side trip of the spec phase. Its answer goes into the spec, its code lives on a
  branch `research/NNN-…` that is deleted at the end; scripts worth keeping move to the `tools/` of the spec.

## Consequences

- The code review shows the build; the spec was read before.
- Unfinished specs are public as soon as `main` is pushed. Private notes must not be committed.
- "On `main`" no longer means "approved"; whoever builds has to look at the phase.
- If the build shows that the spec is wrong, the correction is part of the build branch. A change of scope goes back to
  the user first.
- 028 was started before and was finished on its branch. The findings of 006 moved to `main`, with the
  scripts that 007 and 030 can use. 026 is the first spec that follows this from the start.
