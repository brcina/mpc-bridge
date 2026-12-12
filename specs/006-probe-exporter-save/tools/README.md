# Trial scripts of 006

Lua scripts that ran on the MPC to answer the questions of [006](../requirements.md). Trial code: not part of
`mpc-bridge`, not covered by `npm test`. Kept because later specs start from them.

| Folder  | What it does                                                                                                       | Kept for                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `save/` | Saves the open project to a second file with `mpc.project.Save(filepath)`, each time the user sets a certain tempo | [007](../../007-message-channel-to-script/requirements.md) |
| `dump/` | Writes all names that a script sees (`mpc` and its own table) to the journal; calls nothing                        | [030](../../030-own-list-of-lua-names/requirements.md)     |

In each folder: `probe.lua` is the script, `probe.ini.in` the template for its `.ini`. In `save/` also `test.lua`, which
runs the script against a made-up MPC, and `check.sh`, which looks at the files on the MPC between the steps.

## Running one

Every restart of the app **closes the open project**: save first. `save/` writes to the MPC, so open only a copy of a
project; the steps are in [manual-test.md](../manual-test.md).

```sh
# 1. Only for save/: try it on the laptop (in the folder save/)
lua5.4 test.lua

# 2. Sign it (from the root of the repo); needs the salt, see 005
node src/cli.ts script build specs/006-probe-exporter-save/tools/save/probe.lua --out build

# 3. Copy it to the MPC and restart the app
ssh root@<MPC-IP> 'mkdir "/nvme/MPC Documents/Devices/mpc-bridge-probe"'
for f in probe.lua probe.ini; do
  ssh root@<MPC-IP> "cat > '/nvme/MPC Documents/Devices/mpc-bridge-probe/$f'" < build/$f
done
ssh root@<MPC-IP> systemctl restart acvs

# 4. Read its output: [probe5] for save/, [dump] for dump/. Save it at once, it is gone after a reboot
ssh root@<MPC-IP> 'journalctl -u acvs --no-pager' | grep -F '[probe5]'

# 5. Remove it and restart the app again
ssh root@<MPC-IP> 'rm -r "/nvme/MPC Documents/Devices/mpc-bridge-probe" && systemctl restart acvs'
```
