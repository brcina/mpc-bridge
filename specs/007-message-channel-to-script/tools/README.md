# Trial scripts of 007

Trial code for the [research question and the load test](../requirements.md#research-question): not part of `mpc-bridge`,
not covered by `npm test`.

| File in `mailbox/` | What it does                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| `probe.lua`        | The script: looks for `/tmp/mpc-bridge/command.lua`, runs the command once, answers in the journal   |
| `test.lua`         | Runs the script against a made-up MPC: `lua5.4 test.lua`                                             |
| `send.sh`          | Sends one command and waits for the answer: `./send.sh root@<MPC-IP> 'cmd = "ping"'`                 |
| `measure.sh`       | Watches sound streams and processor time, reads only: `./measure.sh root@<MPC-IP> <seconds> <label>` |

Install and remove as in [006](../../006-probe-exporter-save/tools/README.md#running-one), with
`specs/007-message-channel-to-script/tools/mailbox/probe.lua`. Each restart of the app closes the open project.

## The short check before the build

About ten minutes, one restart. The load test is [031](../../031-load-test/requirements.md).

1. The user saves their project. Install, restart of the app.
2. The user opens a project that they know. `ping` twice: the research question. `bench` with `n = 1000`.
3. `save` with that project. Check: files in `/tmp/mpc-bridge`, hash of the original before and after.
4. The user makes a **new, empty project**, loads an instrument on a track and selects an empty slot in the clip matrix.
   `clip`, then `notes` with `root = 60`. The user looks and listens, then presses Undo once: how many notes go?
5. `save` with this project that was never saved. The notes in the file show the scale of the velocity.
6. `report`, `stop`. Save the journal lines. Delete the script and `/tmp/mpc-bridge`. After the next start of the MPC:
   no `[probe7]` line.
