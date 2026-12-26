# Setup

Everything to do once: install the tool, connect an assistant, prepare the MPC and the connection.

## Requirements

- **Node.js ≥ 24** (runs TypeScript directly, no build step)
- To access the MPC: MPC OS ≥ 3.10.1 with **developer mode**, MPC and computer on the same network
  (not a guest Wi-Fi; client isolation blocks SSH there)

## Installation

```sh
git clone https://github.com/brcina/mpc-mate.git && cd mpc-mate
npm install
```

With nvm: `nvm use` (the version is in `.nvmrc`); `nvm alias default 24` once makes it the default in every new
shell.

## Preparing the MPC (developer mode)

Preferences → Info, then tap: the **Version** value 3×, the **Serial number** value 2×, the **Firmware version**
value 1×. Then `ssh root@<MPC-IP>` (IP under Preferences → Wi-Fi). Note: root SSH **without a password**; use it only
on your own network and switch it off before travelling ([spec 001](../specs/001-secure-ssh/requirements.md)).

## Connecting to the MPC

Only the system `ssh` is used (`~/.ssh/config`, keys and known hosts apply). The default host is
`root@mpc-live-iii.local` (the MPC answers mDNS). Once per computer, under that name:

```sh
ssh root@mpc-live-iii.local        # confirm the host key
ssh-copy-id root@mpc-live-iii.local
```

SSH stores the host key per name. If it was confirmed only for the IP (`ssh root@<MPC-IP>`), the tool stops with
"SSH does not know the host key of mpc-live-iii.local yet". Either confirm it once under the name as above, or connect
by IP in `~/.config/mpc-mate/config.json` (for a single call: `MPC_HOST=root@<MPC-IP>`):

```json
{ "host": "root@<MPC-IP>" }
```

The IP can change when the router assigns a new one; the name stays.

Optional configuration in `~/.config/mpc-mate/config.json`; every key has a default, `MPC_HOST` overrides `host`:

| Key                     | Default                   | Meaning                                           |
| ----------------------- | ------------------------- | ------------------------------------------------- |
| `host`                  | `root@mpc-live-iii.local` | SSH destination, also a `~/.ssh/config` alias     |
| `extraProjectDirs`      | `[]`                      | Additional absolute folders on the MPC to search  |
| `connectTimeoutSeconds` | `5`                       | SSH connect timeout                               |
| `copyMaxAgeSeconds`     | `30`                      | How long a copy is used again; `0` saves always   |
| `readOnly`              | `false`                   | Read the open project from its file (no copy)     |
| `answerSeconds`         | `2`                       | Wait for the answer of the script over USB MIDI   |
| `saveSeconds`           | `60`                      | Wait for the save of the copy; also the port wait |
| `reloadSeconds`         | `30`                      | Wait for `ready` after a reload or restart        |
| `sshSeconds`            | `30`                      | Limit for every SSH call                          |
| `sshKeepSeconds`        | `60`                      | How long the shared SSH connection stays open     |

Projects are searched in `Projects/` on every mounted drive and in `/nvme/MPC Documents`. The tool reads
only when a command runs (no polling). It writes with `script install` and `script remove`, and reading the open
project has the script save a copy to `/nvme/mpc-mate` (the internal SSD of the MPC, not its memory); the file is deleted right after the fetch; the folder stays. Commands go over USB MIDI, not over files. SSH calls share one connection (`ControlMaster`, socket in `$XDG_RUNTIME_DIR`, else in a folder `mpc-mate-<uid>` under the temp folder that only the user may use, closed after `sshKeepSeconds`; `0` turns sharing off).

## Use with an AI assistant

`mpc-mate mcp` starts a local MCP server on stdio. Set it up once, with `mpc-mate` on the `PATH` (`npm link` in
the clone):

```sh
claude mcp add mpc-mate -- mpc-mate mcp
# without npm link:
claude mcp add mpc-mate -- node <path-to-clone>/src/cli.ts mcp
```

The `mpc-mate` command starts with `#!/usr/bin/env node`, so `node` must be on the `PATH` of the program that
starts the server. Claude Code started from a shell has it. A GUI client such as Claude Desktop often has no `node`
(with nvm it is not on the system `PATH`); use the absolute path to `node` there, and for Claude Code as a robust
alternative:

```sh
claude mcp add mpc-mate -- "$(nvm which 24)" <path-to-clone>/src/cli.ts mcp
```

In the configuration of Claude Desktop (and other MCP clients) the same as JSON:

```json
{
  "mcpServers": {
    "mpc-mate": { "command": "<absolute path to node>", "args": ["<path-to-clone>/src/cli.ts", "mcp"] }
  }
}
```
