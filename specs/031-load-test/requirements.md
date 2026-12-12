# 031 Load test: our changes do not disturb the MPC

**Area:** both · **Version:** v2 · **Depends on:** [007](../007-message-channel-to-script/requirements.md) · **Design:** –

## Goal

The MPC makes music in real time, and from 007 on a script of ours runs in its app all the time. A test that can be
repeated shows whether our changes cost the device anything: dropouts, processor time, a slow screen. It runs after
changes to what we run on the MPC and after a firmware update, and compares with earlier runs. Asked for by the user
during the grill phase of 007 (2026-12-12): the full test was too much before the build, and once is not enough.

## Facts

What can be measured is in [007](../007-message-channel-to-script/requirements.md#facts-2026-12-12-firmware-310112-read-only)
("What can be measured on the MPC"). [`measure.sh`](../007-message-channel-to-script/tools/README.md) reads it over SSH and ran for
20 seconds on the device (2026-12-12). What the measuring itself costs was not looked at.

## Idea of the test

Measured like other real-time systems: the same situation without and with the change, the worst case instead of the
average, more load than planned, and a long run.

| Run | What runs                                                              | Length |
| --- | ---------------------------------------------------------------------- | ------ |
| 1   | Without the script: a demanding project plays                          | 10 min |
| 2   | With the script, one look per second: the same project plays           | 10 min |
| 3   | With the script, ten looks per second: the same project plays          | 10 min |
| 4   | With the script, one look per second: the user works as they always do | 1 h    |

Passed when all of this holds (limits are a proposal, not from a standard):

- no restart of the audio stream in runs 2 to 4, and the user hears no dropout;
- the processor time of the audio threads in run 2 is not higher than in run 1 by more than one percentage point of a core;
- the main thread needs less than one percentage point of a core more in run 2 than in run 1;
- a single look for a command takes less than 1 ms on average.

If it fails: look less often or not at all during playback, then the helper program that wakes the script (007, solution
ideas).

## Open questions

- A short form for every time (about ten minutes, no restart) and the full one only for larger changes? Two hours will
  not be done regularly.
- When exactly does it have to run: before each merge that changes a script, or before a release?
- Which project is played? It has to be the same every time, or the numbers cannot be compared.
- Where do the results live, so that a run can be compared with the last one?
- Does a dropout really show as a new `trigger_time`? Concluded, not seen. A test that cannot fail proves nothing.

- How long does saving a copy take with the largest project on the device, and does the screen or the sound suffer?
  Moved here from 007 (user, 2026-12-12), which saves a copy on every question (007/D3).
- Does saving while the MPC plays do any harm? If not, 007 need not fall back to an older state during playback
  (007/D6).

- How much memory does a copy of the largest project need, and does 007 have to check before saving that it fits? Left
  out of 007 (user, 2026-12-12): the largest project has 470 MB, 5.8 GB of memory were free.

- Research: where does a large project come from? The user has none, so the own songs do not show what a large one
  costs (user, 2026-12-12). Look for better test data: a project from elsewhere (its licence decides whether it may go
  into the public repo), or one made for the test, e.g. with long audio recordings.

- `Save` shows a modal on the MPC that blocks the screen while it lasts, without asking anything (seen by the user in the manual test of
  007, 2026-12-12). How long for a large project? A dropout of the sound while saving was not listened for.

## Requirements

_Open: outcome of the grill phase._

## Acceptance criteria

_Open._
