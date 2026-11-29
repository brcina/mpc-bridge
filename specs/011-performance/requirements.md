# 011 Performance on the device

**Area:** code · **Version:** later · **Depends on:** 003

## Goal

Touch the MPC as little as possible while it runs: faster answers, no load on a real-time audio device. Only after
003/004 work and can be measured.

## Open questions

- How long does discovery (003) take on a real SSD with many projects? Measure before optimising.

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- Current project without any search: `CurrentProject` holds the full path; `stat` the file and its
  `NAME_[AutoSave]/NAME.xpj` sibling. Search only for `list` and project names. Needs a message for "open project
  path no longer exists" (drive removed, project moved).
- Do not descend into `NAME_[ProjectData]/` folders (sample WAVs) during discovery (`find -prune`).
- Config `projectDirs` that **replaces** the default search folders (no fallback): fewer folders to scan; projects
  elsewhere (e.g. a USB stick) are then not listed.

## Background

2026-11-29: polling `find` over all of `/media` and `/nvme` every 30 s while MPC was running caused
`libinput … event processing lagging behind by 30ms, your system is too slow` in the MPC log.

## Acceptance criteria

- …
