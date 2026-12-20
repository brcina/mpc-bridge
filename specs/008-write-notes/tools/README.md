# Trial scripts of 008

Trial code for the device checks of [008](../requirements.md): not part of `mpc-bridge`, not covered by `npm test`.
Made from the probe of [007](../../007-message-channel-to-script/tools/README.md); install and remove as there
(device folder `mpc-bridge-probe`, journal tag `[probe8]`).

`probe/probe.lua` writes to the open project. **Only use it in a new project that was never saved.** Every writing
command refuses while the MPC plays, records or shows a dialog.

Send commands with `probe/send.sh root@<MPC-IP> 'cmd = "state"'`. Slots are `column=` (track, from 0) and `row=` (from 1).

| Command                                    | What it does                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `state`                                    | Selected slot, number of columns and rows, undo steps                                      |
| `select column=, row=`                     | `SelectClip`; says what was selected before                                                |
| `make column=, row=`                       | Selects the empty slot and creates a clip there                                            |
| `length column=, row=, pulses=`            | `SetClipEnd` and `SetClipLoopEnd` (3840 pulses = one bar of 4/4)                           |
| `notes column=, row=, root=[, keep="1"]`   | Four notes into the empty clip there; with `keep` the old selection is put back afterwards |
| `copy fc=, fr=, tc=, tr=`                  | `CopyClip` into an empty slot                                                              |
| `delete column=, row=`                     | `DeleteClip`                                                                               |
| `undoto index=`                            | `UndoToIndex`, to try whether many notes can be taken back in one step                     |
| `save name=`, `ping`, `stop`, `bench` etc. | As in 007                                                                                  |
