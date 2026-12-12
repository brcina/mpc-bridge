# 006 Manual test: can a script save to a second file?

`mpc.project.Save(filepath)` takes a path. If it writes the current state to a second file and leaves the project alone,
the assistant can read a song without the user saving first. This run finds out (run 5 of the probe, `tools/save`).

You start every step yourself by setting a **tempo**. The script waits until the tempo has stayed for 10 seconds and no
dialog or menu is open, then it saves and shows a short message on the MPC. Other tempos do nothing.

It takes about 15 minutes and two restarts of the MPC app.

**Done on 2026-12-12**, MPC Live III, firmware 3.10.1.12.

## Before you start

1. Save your own project on the MPC and close it. **Only the copy `probe-copy` is opened during this test.** Its tempo must
   not be 66, 77, 99 or 111.
2. Tell the assistant that it may install the script and restart the app. It does both over SSH.
3. Open `probe-copy` on the MPC when the app is back.

If the app crashes at some point: that is a result too. Do not repeat the step, tell the assistant.

## Test 1: save something that is not saved yet

1. Rename a track to `UNSAVED`. Do not press Save.
2. Make sure nothing is playing. Set the tempo to **77** and wait.

You should see:

- [x] After about 12 seconds the message `Probe 77: true`
- [x] No dialog that asks for anything
- [x] At the top of the screen still the name `probe-copy`

What happened (any other message or dialog, word for word; the project name you see):

If the message says `false` or `error`: set the tempo to **66**, wait for the next message, and stop after that.

## Test 2: which file does the MPC work in now?

1. Set the tempo to **88**. The script does nothing at this tempo.
2. Press Save on the MPC, as always, and look at the name it suggests. Confirm.

You should see:

- [x] The name `probe-copy`, not `probe-save`

What happened: saved while the tempo was still 77, so the copy and `probe-save.xpj` became identical, byte for byte. That
answers the question as well: the date of the copy changed, that of `probe-save.xpj` did not.

## Test 3: save to the same file again

1. Make sure nothing is playing. Set the tempo to **99** and wait.

You should see:

- [x] The message `Probe 99: true` (journal)
- [x] No question whether the file may be replaced (journal: no dialog)

What happened:

## Test 4: save while the music plays

1. Start playback. Set the tempo to **111** while it plays, and listen until the message comes.

You should see and hear:

- [ ] ~~The message `Probe 111: true`~~ not done (user): saving is heavy work, so it will not be done during playback
- [ ] ~~The music goes on without a gap, click or stutter~~ not done, same reason

What happened:

## Afterwards

1. Tell the assistant that it may remove the script and restart the app.
2. Open `probe-save` on the MPC (internal storage, `Projects`) and play it.

You should see:

- [ ] ~~The project opens without a warning about missing samples and sounds like the copy~~ not done: the file is only read,
      not opened again
- [ ] ~~The track is called `UNSAVED`~~ seen in the file instead

What happened:

## Checked by the assistant

`tools/save/check.sh` runs before test 1 and after each test.

- [x] Before: the copy is there, nothing called `probe-save` exists, and there is enough space on the internal storage
- [x] Test 1: `probe-save.xpj` is new and has tempo 77 and the track `UNSAVED`; the copy has the same hash as before
- [x] Test 1: the samples are with the new file (`probe-save_[ProjectData]`), as many as with the copy
- [x] Test 2: the copy was written, `probe-save.xpj` was not
- [x] Test 3: `probe-save.xpj` now has tempo 99, the copy still has 77
- [ ] ~~Test 4: `probe-save.xpj` now has tempo 111~~ not done
- [x] How long each call took (journal)
- [x] The script is removed, the app runs, and no `[probe5]` line comes after the last restart
- [x] The result is written into `requirements.md` on `main` and into `docs/lua-api/notes.json`
