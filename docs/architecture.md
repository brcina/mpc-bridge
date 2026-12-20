# How the parts fit together

One picture first. Details of each part are in [script.md](script.md), [usage.md](usage.md) and the
[ADRs](adr/README.md). Colours as in the [workflow](workflow.md): **orange** is the user, **blue** is the AI assistant,
**green** is what runs on the MPC, **dashed** is not built yet or goes away.

Target after [035](../specs/035-faster-commands/decisions.md) (decision D1): one way per task. Requests and their
responses go over USB MIDI; SSH only moves bulk data.

```mermaid
flowchart LR
  user(["You"]) <--> ai["AI assistant<br/>(e.g. Claude)"]
  ai <-- "MCP" --> mate["mpc-mate<br/>on the computer"]

  subgraph mpc["MPC Live III"]
    direction TB
    file[("Saved project<br/>.xpj")]
    script["Lua script<br/>mpcmate.lua"]
    copy[("Copy of the open<br/>project, on the SSD")]
    app["MPC app"]
    journal[/"Journal<br/>(debugging only)"/]
    script <-- "Lua API" --> app
    script -- "saves" --> copy
    app -- "saves" --> file
    script -. "log lines" .-> journal
  end

  mate <-. "USB MIDI (SysEx):<br/>request and response,<br/>about 30 ms, not built: 035" .-> script
  mate -- "SSH, bulk only:<br/>read the .xpj,<br/>fetch the copy,<br/>install the script" --> mpc
  mate -. "today, goes away with 035:<br/>command file over SSH,<br/>answer read from the journal" .-> script

  classDef user fill:#f59e0b,stroke:#92400e,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef device fill:#22c55e,stroke:#14532d,color:#000
  class user user
  class ai,mate ai
  class file,script,copy,app,journal device
```

**Reading the picture**

- **Request and response** (what is selected, write a clip, ping) are small and go over USB MIDI as SysEx: about 30 ms
  instead of one to two seconds ([039](../specs/039-script-over-usb-midi/intent.md)). Tried and measured, not built yet.
- **Bulk data** goes over SSH: the saved `.xpj`, the copy of the open project (so the notes) and the files of the script
  on deploy. SSH is not used for requests any more.
- **The journal** of the MPC holds the log lines of the script. It is for debugging, not an answer channel: reading
  answers from it costs a login and a poll per command.
- **Today**, before 035 is built, a command is a file sent over SSH that the script finds on its next look (up to a
  second) and answers with a line in the journal. That path is removed once all commands run over USB MIDI; without the
  cable there are no commands, and the tool says so.
- **Without the script**, `mpc-mate` reads only what the MPC has saved (the `.xpj`), over SSH. That is version 1
  ([ADR 0001](adr/0001-read-xpj-over-ssh.md)).
