# 035 Faster commands

**Area:** both · **Version:** v2 · **Depends on:** 007, 008 · **Design:** –

## Goal

A command to the MPC (a read of the open project, a write of a clip) answers in well under the 3 to 5 seconds it takes
today. The wait disturbs the user (2026-12-20, during the manual test of 008): ideas should land on the MPC without the
conversation stalling. Not urgent; this spec only keeps what is known so that it can be worked on later.

## What is known

Measured on the device during the manual test of 008 (firmware 3.10.1.12, journal time stamps, 2026-12-20):

| Notes in the clip | Writing inside the script | Whole `mpc-bridge write` call |
| ----------------- | ------------------------- | ----------------------------- |
| 4 and 16          | 0.07 s                    | 3.5 to 3.7 s                  |
| 64                | 0.13 s                    | 5.0 s                         |
| 200               | 0.25 s                    | 4.3 s                         |

So the clip is not the bottleneck: about 1 ms per note. The rest of the call is communication. Parts that can add up
(not yet measured one by one):

- **Fresh copy before each write** (008/D18): `mpc.project.Save` of the whole project and its transfer over SSH, plus
  the sample headers; it also shows a short modal on the MPC.
- **The script looks only once a second** for a command file (`HandleTimer`): on average half a second of waiting, up to
  one, for the command and again for each step that needs the script (`save`, then `write`).
- **Waiting for the answer** polls the journal (`journalctl`) every 0.5 s over a single SSH call.
- **SSH set-up and flock** per call; one connection per command, none kept open.

## Open questions

- How long does each part take (copy, transfer, wait for the timer, wait for the answer)? Measure with time stamps in
  the script and in the channel script before changing anything.
- Does the write need the full copy? The plan needs the matrix and track names only; a smaller answer from the script
  (the matrix as text) could replace the copy for writing. 008 chose the copy because it is one proven path (D18).
- A shorter timer: how often can `HandleTimer` run before it costs the MPC (spec 031)? Does the app allow a faster
  timer at all?
- Keep one SSH connection open (ControlMaster) for several commands of one conversation?
- Send `save` and `write` as one command, so that the script waits once?

## Requirements

_Idea only; the grill phase has not started._

**Decisions**

- **D1** …

**Non-goals**

- …

## Acceptance criteria

- [ ] …
