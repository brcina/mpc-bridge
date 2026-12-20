# 033 Copy without samples

**Area:** device · **Version:** v2 · **Depends on:** [007](../007-message-channel-to-script/requirements.md) · **Design:** –

## Goal

The copy that [007](../007-message-channel-to-script/requirements.md) takes of the open project holds all samples of the
project, though the tool reads only the `.xpj` (about 250 KB) and the headers of the WAV files. For large projects this
costs time (the screen is blocked while `Save` copies) and memory (`/tmp` lies in memory, and the app already holds the
samples of the project there). The aim is a copy that does not copy the samples, or only once. Raised by the user
during the manual test of 007 (2026-12-13, 2026-12-20): the system should not be burdened, or not at all.

## Facts (2026-12-20, firmware 3.10.1.12)

- `project.Save(path)` saves "with its samples"; no option leaves them out
  ([Lua API](../../docs/lua-api/reference.md#mpcproject)). Samples go into `<name>_[ProjectData]` next to the target file.
- A second `Save` to the same path did not write the samples again, their dates stayed (006, on the SSD). Whether the app
  looks at the file system or remembers the path was not tried. In 007 the folder was deleted between two saves, and the
  samples were written again each time (32 of 32).
- `/tmp` is a RAM disk of 3.9 GB, 5.8 GB of memory were free with the app running. The internal SSD (`/nvme`, ext4) has
  70 GB free; the external drive is exFAT mounted with `nosymfollow`, so links on it are not followed.
- Sizes (the user's projects): sample folders of 100 to 470 MB. From the forums (anecdotal): 250 MB to several GB, long
  audio tracks add a lot, and the MPC keeps the samples of the project in memory. There is no statistic. The user has no
  large project, see [031](../031-load-test/requirements.md).
- `SaveTrack(track, path)` saves one track; whether that holds the notes without samples is not known, and its format
  is not known either.

## Open questions

- Does `Save` skip samples that are already in the target folder, tested with a folder that stays between two saves?
- Does it skip them when the folder is a link to the original sample folder, and does it write through the link into
  the original? To try only with a throwaway copy of a sample folder, never with the user's own samples. The link would
  lie on `/nvme`, so the exFAT limit does not matter.
- Where does a folder that stays belong, and what cleans it up when the project changes, and how large may it grow?
- Does `SaveTrack` give the notes of a track without its samples, in a format that can be read?
- MIDI export instead of a copy (user, 2026-12-20): a clip can be saved as a MIDI pattern, and all clips too, but there
  seems to be no such function for a whole sequence. That would give notes without samples. Is there a way to start it
  without the screen (script, command, a file the app writes)? What does a MIDI file lack against the `.xpj` (pad
  mapping, probability, ratchet, modifiers)? Asked of the manuals; an own spec only if a way to start it exists.
- A first save at the start of the app, so that the samples are there before the first question (user, 2026-12-20, later).

## Requirements

_Open: research first (CONTRIBUTING.md, "Research")._

## Acceptance criteria

_Open._
