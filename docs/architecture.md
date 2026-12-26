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

  mate <-- "USB MIDI (SysEx):<br/>request and answer,<br/>about 50 ms" --> script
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
  as SysEx: about 50 ms instead of one to two seconds ([ADR 0012](adr/0012-commands-over-usb-midi-files-over-ssh.md)).
  The port is opened per command and locked; commands of one computer take turns.
- **Files** go over SSH: the saved `.xpj`, the copy of the open project (so the notes), sample headers and the files of
  the script on install. All SSH calls share one connection.
- **Without the cable** there are no commands and the tool says so. Reading saved projects over SSH still works.
- **Without the script**, `mpc-mate` reads only what the MPC has saved (the `.xpj`), over SSH. That is version 1
  ([ADR 0001](adr/0001-read-xpj-over-ssh.md)).
- **Linux only**: the port is found in `/proc/asound` and opened as a device file ([ADR 0012](adr/0012-commands-over-usb-midi-files-over-ssh.md)).

## What each command does

The CLI and the MCP server are two entrances to the same functions.

| CLI                        | MCP tool                       | USB MIDI (command to the script) | SSH (files)                   | Changes the MPC                     |
| -------------------------- | ------------------------------ | -------------------------------- | ----------------------------- | ----------------------------------- |
| `list`                     | –                              | –                                | find projects                 | no                                  |
| `overview`                 | `get_overview`                 | `state`, then `save`             | find projects, fetch the copy | no                                  |
| `sequence`, `material`     | `get_sequence`, `get_material` | `ping`, then `save`              | find projects, fetch the copy | no                                  |
| `fetch`                    | –                              | `ping`, then `save`              | find projects, fetch the copy | no                                  |
| the same with a project    | –                              | –                                | find projects, fetch the file | no                                  |
| `state`                    | `get_current_state`            | `state`                          | –                             | no                                  |
| `write`                    | `write_clip`                   | `write`                          | –                             | new clip in an empty slot           |
| `take-back`                | `take_back_clip`               | `takeback`                       | –                             | removes that clip                   |
| `ping`                     | –                              | `ping`                           | –                             | no                                  |
| `script install`           | –                              | `ping`, then `reload`            | copy the script               | installs, loads it again            |
| `script install --restart` | –                              | waits for `ready`                | copy the script, restart      | closes the open project             |
| `script reload`            | –                              | `reload`                         | look for other scripts        | loads the script again              |
| `script remove`            | –                              | –                                | delete the script             | removes it                          |
| `script remove --restart`  | –                              | –                                | delete the script, restart    | removes it, closes the open project |

With a copy younger than `copyMaxAgeSeconds`, reading takes no new one: no `save` and no fetch. A project that is named but
open on the MPC is read like the open one.

## What comes from the project file, what from the API

The **project file** (`.xpj`: a saved project or the copy of the open one) holds the music. The **Lua API** knows what is
happening right now, and it is the only way to change something.

```mermaid
flowchart LR
  file[("Project file<br/>.xpj, over SSH")]
  api["Lua API<br/>by the script, over USB MIDI"]

  subgraph music["Only in the file: the music"]
    notes["Notes and automation"]
    form["Sequences, which one is selected,<br/>locators, time signature, lengths"]
    key["Key from Pad Perform"]
    sound["Plugins, drum pads,<br/>samples, tuning"]
  end

  subgraph both["In both"]
    names["Names of tracks and clips,<br/>preset, tempo"]
    where["Selected track, screen"]
  end

  subgraph now["Only in the API: right now"]
    sel["Selected clip"]
    play["Playing, recording,<br/>started clips"]
    screen["Open dialog"]
    act["Actions: write a clip, take it back,<br/>save a copy, reload"]
  end

  file --> music
  file --> both
  api --> both
  api --> now

  classDef device fill:#22c55e,stroke:#14532d,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  class file,api device
  class notes,form,key,sound,names,where,sel,play,screen,act ai
```

- **In both:** the overview takes these from the file, `state` and `write` from the API, because there it counts what is on
  the MPC at this moment. The file knows it as of the last save.
- **Why notes need the file:** the API can add notes to a clip but does not give them back in a form the script can read.
- **From neither:** the name of the open project comes from the settings file `CurrentProject`, the length of a sample from
  its WAV header, both over SSH. Estimated key, chords and note lengths are worked out by `mpc-mate` (`theory.ts`).

## The modules on the computer

An arrow means "uses". Only the main paths are drawn; what each file does is in the
[project structure](development.md#project-structure).

```mermaid
flowchart TB
  cli["cli.ts, mcp.ts<br/>entrances"]
  views["views.ts, render.ts<br/>text for the reader"]
  current["current.ts<br/>the open project"]
  parse["xpj.ts, parse.ts, model.ts<br/>file to song model"]
  source["source.ts<br/>which file, new copy or not"]
  state["state.ts<br/>what is in front of you"]
  write["write.ts<br/>write, take back"]
  install["install.ts<br/>install, reload"]
  channel["channel.ts<br/>commands and answers"]
  midi["midi.ts<br/>port, SysEx"]
  ssh["device.ts, ssh.ts<br/>files"]
  mpc[("MPC")]

  cli --> views
  cli --> current
  cli --> state
  cli --> write
  cli --> install
  current --> parse
  current --> source
  source --> ssh
  source --> channel
  state --> channel
  write --> channel
  install --> channel
  install --> ssh
  channel --> midi
  channel -- "fetch the copy" --> ssh
  midi -- "USB" --> mpc
  ssh -- "Wi-Fi" --> mpc

  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef device fill:#22c55e,stroke:#14532d,color:#000
  class cli,views,current,parse,source,state,write,install,channel,midi,ssh ai
  class mpc device
```

## Reading the open project

`get_overview`, from the question to the text.

```mermaid
sequenceDiagram
  participant A as AI assistant
  participant M as mpc-mate
  participant S as Lua script
  participant F as Files on the MPC

  A->>M: get_overview
  M->>F: SSH: which projects, which one is open?
  F-->>M: list
  M->>S: MIDI: state
  S-->>M: selected clip, track, playback …
  alt a young copy is on the computer
    Note over M: use it again
  else
    M->>S: MIDI: save
    alt playing, recording or a dialog is open
      S-->>M: refused and why
      M-->>A: no overview, with the reason
    else
      S->>F: project.Save, into its own folder
      S-->>M: saved
      M->>F: SSH: fetch the copy, then delete it there
      F-->>M: copy.xpj and sample headers
    end
  end
  Note over M: decode, parse, render
  M-->>A: overview as text
```

## Inside the Lua script

`mpcmate.lua` does nothing by itself: the MPC app calls it when a message arrives (`HandleMIDISysex`). Every request
gets one answer.

```mermaid
flowchart TB
  msg["SysEx message"] --> parse{"parse_request<br/>for us and readable?"}
  parse -- no --> drop["ignored, no answer"]
  parse -- yes --> handle["handle, answer_to"]
  handle --> read["ping: version<br/>state: current_state"]
  handle --> busy{"busy?<br/>plays, records, dialog"}
  busy -- yes --> refused["refused and why"]
  busy -- no --> save["save<br/>save_copy"]
  busy -- no --> write["write<br/>write_clip"]
  busy -- no --> take["takeback<br/>take_back"]
  busy -- no --> reload["reload<br/>only noted"]
  read --> send["send: the answer,<br/>in parts if long"]
  refused --> send
  save --> send
  write --> send
  take --> send
  reload --> send
  send -- "after a reload" --> timer["10 ms later:<br/>HandleTimer, reload_now"]

  classDef device fill:#22c55e,stroke:#14532d,color:#000
  classDef side fill:#9ca3af,stroke:#374151,color:#000
  class msg,parse,handle,read,busy,save,write,take,reload,send,timer device
  class drop,refused side
```

## Writing a clip

`write_clip` in the script: first all checks, then the changes. A clip of the user is never touched.

```mermaid
flowchart TB
  start["request: track, scene, notes"] --> checks{"MPC quiet, request valid,<br/>plugin track, scene exists,<br/>slot empty?"}
  checks -- no --> refused["refused and why,<br/>nothing changed"]
  checks -- yes --> note["remember the selection and<br/>the position in the undo history"]
  note --> make["make_clip: new clip or a copy,<br/>length, notes"]
  make -- "a call fails" --> back["roll_back: undo,<br/>then failed and why"]
  make -- works --> record["record the write,<br/>for takeback"]
  record --> sel["select again what<br/>the user had selected"]
  sel --> written["written"]
  written -- "later: takeback" --> same{"nothing else<br/>happened since?"}
  same -- yes --> undo["undo: slot empty again"]
  same -- no --> keep["refused, clip stays"]

  classDef device fill:#22c55e,stroke:#14532d,color:#000
  classDef side fill:#9ca3af,stroke:#374151,color:#000
  class start,checks,note,make,record,sel,written,same,undo device
  class refused,back,keep side
```

## Loading a new script

`script install` without `--restart`; the open project stays open.

```mermaid
sequenceDiagram
  participant M as mpc-mate
  participant O as Running script
  participant P as MPC app
  participant N as New script

  M->>O: MIDI: ping
  O-->>M: pong 4
  M->>P: SSH: copy mpcmate.lua and .ini
  M->>O: MIDI: reload
  O-->>M: reloading
  O->>P: Unverified Controller Scripts off
  P->>O: OnUnload
  O->>P: … and on
  P->>N: load the files, OnLoad
  N-->>M: MIDI: ready 4 and build id
  Note over M: is it the build that was copied?
```

If the script does not answer the `ping`, the files are copied and nothing is reloaded. With `--restart` the app is
started again over SSH instead, which closes the open project.

## Where to read the code

One question at a time, in this order:

| Question                                          | Start here                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------- |
| What can the script do, and when does it refuse?  | `src/mpc/mpcmate.lua`: `handle`, `answer_to`, `busy`             |
| Can a write damage something?                     | `src/mpc/mpcmate.lua`: `write_clip`, `make_clip`, `roll_back`    |
| How does a command get to the script and back?    | `src/channel.ts`: `exchange`; then `src/midi.ts`: `openPort`     |
| Where do the notes of the open project come from? | `src/source.ts`: `openSource`; `src/channel.ts`: `takeCopy`      |
| What does the user read when a write is refused?  | `src/write.ts`: `conclude`; `src/messages.ts`: `describeRefusal` |
| How does a new script get onto the MPC?           | `src/install.ts`: `installAndReload`, `restartWithScript`        |
