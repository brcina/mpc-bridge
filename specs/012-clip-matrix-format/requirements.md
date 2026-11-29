# 012 Clip matrix and scenes in the `.xpj`

**Area:** both · **Version:** v1 · **Depends on:** – · **Blocks:** 004, possibly the parser behind 003

## Goal
Understand where the clip matrix (scenes and their clips) lives in the `.xpj` and how it relates to sequences, so
that `mpc-bridge` shows what is actually in the matrix. Scenes and clips are the way songs are built now; sequences as
song parts are the old way (e.g. Thai-11) and come later.

## Background (2026-11-29)
- The parser only reads `sequences[].trackClipMaps` (always one row). The clip matrix with named scenes lives in the
  top-level `sharedClipMatrixData` (rows with `name`, `optionalColour`, `optionalTempo`, `clips[]` keyed by track
  name), plus `currentClipRow`. Example: a project with scenes "Chorus", "Verse", "Intro", "Bridge".
- `docs/xpj-format.md` §6 ("only projects with one row seen") looked at the wrong structure.
- Names are unreliable: scenes are often "1", "2" …; clips on different tracks share names ("Chorus"); renaming is
  often skipped. **Content (notes, automation) is the source of truth** for what a clip is and whether two clips are
  the same.

## Findings from the files (2026-11-29, 4 projects, firmware 3.9/3.10)
- `sharedClipMatrixData` always has **8 rows** (one page?). Row keys: `name`, `optionalColour`, `optionalTempo`,
  `clips[]`, `optionalWhen`, `optionalAction` (follow actions?). Every clip `key` matches a track name.
- Default row names are "1"…"8"; renamed rows exist ("Chorus", "Verse", "Intro", "Bridge").
- A row can be a **copy** of another under a stale name: in two projects row 5 is named "1" and shares colour and
  several identical clips with row 1 (content fingerprints equal); confirmed by the user as a deliberate copy left
  over. Names alone would mislead.
- `sequences[].trackClipMaps` holds **different content** from the matrix (fingerprints mostly differ, a few clips are
  identical). It is a separate layer (the sequence's own track content?); today's parser and CLI only show this layer.
- **Arrange** is a row of its own in the matrix view: the sequence layer (`sequences[].trackClipMaps`). On Play, each
  track plays its clip in the selected scene; a track without a clip there plays its Arrange clip (user, 2026-11-29).
- Row numbering in the UI and in the file: **0 = Arrange, 1–8 = `sharedClipMatrixData[0–7]`**.
  `currentClipRow` = selected row in this numbering (2 = second scene).
- `clipPlayerData.trackClipTransportMap`: per track `[{key: <row, 0 = Arrange>, value: 0}]` = what the track plays.
  Device test (copies of one project, 2026-11-29):
  - A: scene 2 selected and played → only the 5 tracks with a clip in scene 2 listed (`2`); the other tracks are
    missing **and played their Arrange clips**.
  - B: Arrange stopped on one track → the map lists **all** tracks incl. outputs and buses; the tracks playing
    Arrange as `0`; the stopped track is missing.
  - C: Arrange restarted on that track → sparse map again, that track as `0`.
  - So a missing entry means "follows Arrange" in a sparse map and "stopped" in a full map. Unclear rule; not needed
    for v1 (stopped tracks are a live-performance state).
- Content fingerprints (hash over audible notes and automation) reliably find identical clips across rows and tracks.
- **Scenes are the building blocks; the Arrange is the song** (user's workflow: build parts as scenes, record the
  arrangement from them).
- **Recording an arrangement copies notes** into the Arrange clips (`sequences[].trackClipMaps`): device test
  2026-11-29 (empty Arrange → Intro, Bridge, Chorus, Verse recorded): sequence 8 → 70 bars, loop off, Arrange clips
  filled with notes; `track.arrangementClipMap`, `sharedClipMap` and locators stay empty. **No structure is stored.**
- The structure can be **reconstructed from content**: matching each Arrange bar against the bars of the scene clips
  (same track, identical note pattern) gave Intro 1–9, Bridge 10–17, (18 unmatched), Chorus 19–50, Verse 51–70 —
  matching what was recorded. Proof of concept: per-bar votes over tracks, exact pattern match.
- **Locators** (device test 2026-11-29): per sequence exactly **6 slots** (`positions`, `names`, `colours`), the MPC
  allows no more. `bar` is **0-based** (bar 18 = bar 19 on the display), `beat`/`pulse` 0. Unused slots have
  `bar=-1`. Unnamed locators get default names "5", "6". The top-level `locators` stay empty.
- **Song mode:** `songs` has 32 slots (`name`, `ignoreTempo`, `items[]`); `items` is empty in every project so far
  (song mode never used), so its format is unknown.
- Resulting model (user, 2026-11-29): the clip matrix (`sharedClipMatrixData`) is **shared by all sequences** and holds
  the building blocks; each **sequence** has its own Arrange (recorded from clips) and up to 6 locators; **song mode**
  orders sequences into the song.

## Open questions
- What is `sequences[].trackClipMaps` relative to `sharedClipMatrixData` (arranger/linear content? legacy?)
- Why 8 rows: fixed page size or the project's scene count?
- How clips map to tracks (`key` = track name? duplicates?)
- Which fields decide what is audible in a matrix clip (start/end/loop as in ADR 0003)?
- Clip identity by content: which fields form the fingerprint (notes, automation; not name, colour, selection state)?

## Requirements
*Open: outcome of the research and the grill phase.*

## Solution ideas
*Input for the design, not binding.*
- Analyse `sharedClipMatrixData` in all available projects; compare with `../refs/MPC-project-file-definitions`.
- Cross-check on the device: open a project, compare the visible matrix with the file.
- Content fingerprint per clip (hash over the audible events) to detect identical clips across scenes and tracks.
- Update `docs/xpj-format.md`, then the parser and model.

## Acceptance criteria
- For a real project, the scenes and clips `mpc-bridge` reports match what the MPC shows.
