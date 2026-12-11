# 010 Mixdown analysis (v4)

**Area:** code · **Version:** v4 · **Depends on:** –

## Goal

Assess a mixdown: levels, frequency balance, stereo, loudness. Either an exported bounce fetched over SSH, or an
analysis plugin on the master (`../refs/mpc-plugin-builder-sdk`; plugins need no signing).

## Open questions

- **Sounding pitch per track from audio** (stems or a plugin per track), also to detect shifts inside plugins that the
  project file does not show. Reliable for monophonic leads and bass, an estimate for chords, pads and distorted
  sounds. Moved here from [015](../015-sounding-pitch/) on 2026-12-05.

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Analyse a bounce file first (simple); a plugin only if live analysis is needed
