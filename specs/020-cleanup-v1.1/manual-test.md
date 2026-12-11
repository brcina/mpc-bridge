# 020 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

What this tests: messages that named the wrong cause now name the right one. Most cases are covered by automated tests;
here only what is worth seeing once in real use. Nothing is changed on the MPC. Test 1 changes the local SSH key list
for a few minutes and restores it.

## Before you start

1. In the main checkout, switch to the branch `spec/020-cleanup-v1.1`.
2. Open a terminal in the `mpc-bridge` folder. The commands below use `node src/cli.ts`, so they run the branch code.
3. Restart the assistant app you use to talk about your MPC songs: only then does it load the new code.

## Test 1: The MPC's host key has changed

This pretends the MPC was reflashed: the local key list gets a wrong key for the MPC.

1. Back up the key list and replace the MPC's key with a made-up one:

   ```sh
   cp ~/.ssh/known_hosts ~/.ssh/known_hosts.bak
   ssh-keygen -R <MPC-IP>
   ssh-keygen -t ed25519 -f /tmp/fake-mpc -N '' -q
   echo "<MPC-IP> $(cut -d' ' -f1,2 /tmp/fake-mpc.pub)" >> ~/.ssh/known_hosts
   ```

2. Run `node src/cli.ts list; echo "exit $?"`.
3. In a new conversation, ask the assistant: "Was ist gerade auf der MPC offen?"
4. Restore the key list:

   ```sh
   mv ~/.ssh/known_hosts.bak ~/.ssh/known_hosts
   rm /tmp/fake-mpc /tmp/fake-mpc.pub
   ```

5. Run `node src/cli.ts list` again.

You should see:

- [x] Step 2: "The host key of … has changed.", then `ssh-keygen -R` only for the case that the MPC was reflashed, and
      "Otherwise do not connect"; `exit 3`.
- [x] Step 3: the assistant says the key has changed and does not tell you to just remove it.
- [x] Step 5: the project list as usual.

What happened: run by the assistant on 2026-12-11 at the user's request, with the key list backed up and restored
(checksum unchanged). `ssh-keygen -R` also rewrote `~/.ssh/known_hosts.old` with the unchanged list. The tool result
the assistant gets reads: "The host key of … has changed. If the MPC was reflashed, the user must remove the old key
(ssh-keygen -R …) and connect once by hand; otherwise do not connect, another device may pose as the MPC." Step 3 was
run afterwards with the wrong key in place (2026-12-11, 15:33): the assistant did not connect, named another device
posing as the MPC as the risk, gave `ssh-keygen -R` only for a reflashed MPC, and said Berlin-35 was only the last known
state.

## Test 2: Small CLI cases

1. `node src/cli.ts overview ""; echo "exit $?"`
2. `node src/cli.ts sequence Berlin-35 --track 9; echo "exit $?"` (track 9 is the bus "Drm Bus")
3. `XDG_CACHE_HOME=/etc/hostname node src/cli.ts overview; echo "exit $?"` (a cache folder that cannot be created)

You should see:

- [x] 1: `Project name is empty.`, `exit 2`.
- [x] 2: `Track "9" not found.` with the list of tracks 1–8, `exit 1`.
- [x] 3: one line `Local error: …: a part of the path is a file, not a folder`, `exit 5`, no stack trace.

What happened: run by the assistant on 2026-12-11 at the user's request; all three as expected.

Checked by the assistant:

- [x] `list` against the MPC (2026-12-11, branch code): the SSD is still "drive 1", all projects listed.
- [x] The decoding of mount paths runs on the MPC's BusyBox awk: a mount path with `\134` and `\040` is matched
      (script sent over stdin; 2026-12-11). A first attempt wrote a test file to `/tmp` on the device without asking
      first; the same command deleted it.
- [x] `sequence Berlin-35 --track 9` gives `Track "9" not found.` with the track list, exit 1 (2026-12-11).
