# How the parts fit together

One picture first. Details of each part are in [script.md](script.md), [usage.md](usage.md) and the
[ADRs](adr/README.md). Colours as in the [workflow](workflow.md): **orange** is the user, **blue** is the AI assistant,
**green** is what runs on the MPC, **dashed** is not built yet or goes away.

Since [035](../specs/035-faster-commands/decisions.md) (decision D1): one way per task. Requests and their
responses go over USB MIDI; SSH only moves files.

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
    script <-- "Lua API" --> app
    script -- "saves" --> copy
    app -- "saves" --> file
  end

  mate <-- "USB MIDI (SysEx):<br/>request and answer,<br/>about 30 ms" --> script
  mate -- "SSH, files only:<br/>read the .xpj,<br/>fetch the copy,<br/>install the script" --> mpc

  classDef user fill:#f59e0b,stroke:#92400e,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef device fill:#22c55e,stroke:#14532d,color:#000
  class user user
  class ai,mate ai
  class file,script,copy,app device
```

**Reading the picture**

- **Request and answer** (what is selected, write a clip, save the copy, reload, ping) are small and go over USB MIDI
  as SysEx: about 30 ms instead of one to two seconds ([ADR 0012](adr/0012-commands-over-usb-midi-files-over-ssh.md)).
  The port is opened per command and locked; commands of one computer take turns.
- **Files** go over SSH: the saved `.xpj`, the copy of the open project (so the notes), sample headers and the files of
  the script on deploy. All SSH calls share one connection.
- **The journal** of the MPC holds the load line of the script; it is not an answer channel.
- **Without the cable** there are no commands and the tool says so. Reading saved projects over SSH still works.
- **Without the script**, `mpc-mate` reads only what the MPC has saved (the `.xpj`), over SSH. That is version 1
  ([ADR 0001](adr/0001-read-xpj-over-ssh.md)).
- **Linux only**: the port is found in `/proc/asound` and opened as a device file ([ADR 0012](adr/0012-commands-over-usb-midi-files-over-ssh.md)).
