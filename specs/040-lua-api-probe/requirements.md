# 040 Research: open questions about the Lua API

**Area:** device · **Version:** v2 · **Depends on:** 037 · **Design:** –

## Goal

Settle the open questions about the Lua API that a follow-up waits for, in one device session instead of one each. Idea
of the user (2026-12-25), from the question what `GetSampleMetadata` returns.

**Answered when** every open question below has a result from the device, or it is clear why there is none.

## Questions

A question gets in only when a feature, a follow-up or the user waits for the answer. Checked against the SDK and our own
specs on 2026-12-25; the numbers stay, answered ones are listed below.

Reading only, together with the device test of [041](../041-script-install/intent.md), where a script is installed anyway:

- **Q1 Sample key live.** Which fields does `mpc.samples.GetSampleMetadata(name)` return, is the key among them, is it the
  same as in the project file, and does it change at once when the key is changed on the device? The user wants to know
  whether `state` could give it without a copy and without Wi-Fi (2026-12-25). At most the key per **sample**: no known
  function says which sample lies on which pad, or gives the tune; the last copy could fill in the pads.
- **Q2 Reading a file.** Does `mpc.filesystem.Read(path)` really drop spaces, tabs and line breaks, as the SDK says, and how
  long does it take for 500 KB? ([Overview with less SSH](../../FOLLOW-UPS.md#overview-of-the-open-project-with-less-ssh-or-none))
- **Q4 Undo steps.** Does `mpc.commandManager.NumCommands()` count changes of mixer, plugin knob, pad settings, tempo and
  names, and has the list a limit? The script only reads; the user makes the changes by hand, in a test project. Clip steps
  are known ([008](../008-write-notes/requirements.md), [033](../033-copy-without-samples/requirements.md)).
  ([Save a copy only when something changed](../../FOLLOW-UPS.md#save-a-copy-only-when-something-changed))

Parked, changes the project, needs a separate yes of the user:

- **Q6** Does `project.Load` take a `.mpcpattern` or a `.mid`? The SDK describes loading them by the file browser only.
  ([Follow-up](../../FOLLOW-UPS.md#sdk-does-projectload-take-mpcpattern-or-mid))

Answered without the device (2026-12-25):

- **Q3** `project.BPM` is the tempo of the sequencer, `currentSequence.GetBPM()` that of the current sequence (SDK, API
  reference; not measured).
- **Q5** `DeleteClip` works and is one undo step (008, device check 2026-12-20). When it may delete is a decision.

## Trial

- A script of its own, not part of `mpcmate.lua`, on the branch `research/040-lua-api-probe`; the probe of
  [006](../006-probe-exporter-save/tools/README.md) is the template. Removed after the session.
- It logs each question before the call, so that a crash names its cause (`pcall` does not catch one).
- The output is saved off the device right away.

## Outcome

_After the session: answers with date and firmware. They also go into `docs/lua-api/notes.json` and the follow-ups._
