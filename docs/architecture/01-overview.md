# Open-maestri Architecture Overview

- **Version:** 0.1.0 (Phase 1 Baseline)
- **Status:** Active Specification
- **Implementation Model:** Clean-room, open-source spatial workspace for multi-agent development.

---

## 1. System Topology (4-Layer Architecture)

Open-maestri separates visual interaction, desktop host integration, inter-agent message brokerage, and terminal CLI ergonomics into four explicit layers:

```text
+-------------------------------------------------------------------------+
| Layer 1: Renderer Spatial Canvas (apps/canvas)                          |
|   React 19 + Jotai + Tailwind CSS + xterm.js                            |
|   - Infinite pan/zoom canvas, minimap, grid, bands, ropes               |
|   - TerminalNode, NoteNode, NoteStack, PortalNode surfaces              |
+------------------------------------+------------------------------------+
                                     | window.openMaestri (contextBridge)
                                     | Domain-scoped Electron IPC + Schemes
+------------------------------------v------------------------------------+
| Layer 2: Electron Main + Preload (apps/desktop - Phase 2)               |
|   - Domain IPC handlers: workspace, floor, node, connection, terminal,  |
|     note, noteStack, band, portal, interAgent, preferences, app         |
|   - Custom URI schemes (open-maestri-asset://, open-maestri-portal://)  |
|   - PTYManager (node-pty) injecting OPEN_MAESTRI_* environment vars     |
|   - Local JSON/Markdown persistence engine                              |
|   - Spawns & supervises `open-maestri --serve` child process            |
+------------------------------------+------------------------------------+
                                     | NDJSON over stdio (RpcFramer)
                                     | stdout: Daemon -> Main
                                     | stdin:  Main -> Daemon
+------------------------------------v------------------------------------+
| Layer 3: Native Core Daemon — Dual-Mode Rust Binary (`open-maestri`)    |
|   crates/open-maestri-core + crates/open-maestri-cli                    |
|   - Mode `--serve`: headless broker daemon                              |
|   - Maintains live spatial graph snapshot, terminal ring buffers,       |
|     in-flight ask registry, and note/connection routing                 |
|   - Exposes local IPC server (Windows Named Pipe / Unix Domain Socket)  |
+------------------------------------+------------------------------------+
                                     | Local Named Pipe / Unix Socket
                                     | NDJSON request/response envelopes
+------------------------------------v------------------------------------+
| Layer 4: CLI & Connected Agents (`open-maestri <subcommand>`)           |
|   - Invoked inside managed PTYs by AI agents or users                   |
|   - Reads OPEN_MAESTRI_PIPE, OPEN_MAESTRI_TERMINAL_ID,                  |
|     OPEN_MAESTRI_WORKSPACE_ID, OPEN_MAESTRI_CLI                         |
|   - Commands: list, ask, check, note, connect, debug                    |
+-------------------------------------------------------------------------+
```

---

## 2. Responsibility Boundaries

### Layer 1 — Renderer Spatial Canvas (`apps/canvas`)
- Owns canvas rendering, camera pan/zoom, spatial layout interactions, drag-and-drop ropes, note Markdown rendering, and `xterm.js` terminal surfaces.
- Never touches the filesystem, PTYs, or OS pipes directly.
- Communicates exclusively through the typed `OpenMaestriBridge` exposed by Electron Preload (`@open-maestri/protocol`).

### Layer 2 — Electron Main & Preload (`apps/desktop`, Phase 2)
- Owns native desktop windows, menus, OS notifications, custom protocol schemes, and security isolation (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- Runs `PTYManager` backed by `node-pty`. When spawning a terminal process for a `TerminalNode`, `PTYManager` injects:
  - `OPEN_MAESTRI_PIPE`: exact pipe/socket address advertised by the Core Daemon's `ready` frame.
  - `OPEN_MAESTRI_TERMINAL_ID`: the spawned `TerminalNode.id`.
  - `OPEN_MAESTRI_WORKSPACE_ID`: the owning `Workspace.id`.
  - `OPEN_MAESTRI_CLI`: absolute path to the dual-mode `open-maestri` executable.
- Streams PTY output chunks to both the Renderer (for `xterm.js`) and the Core Daemon (`ptyOutput` NDJSON frame, so `open-maestri check` works reliably).
- Syncs graph mutations (`state`, `registryUpdate`) to the Core Daemon and fulfills daemon requests (`deliverPrompt`, `ptyWrite`, `placeNode`, `connect`, `ropeCut`, `query`).

### Layer 3 — Native Core Daemon (`open-maestri --serve`)
- Compiled as a single zero-runtime-dependency native Rust binary (dual-mode CLI + daemon).
- Startup sequence:
  1. Binds a local-only IPC endpoint:
     - **Windows:** `\\.\pipe\open-maestri-<pid>-<nonce>` (`PIPE_REJECT_REMOTE_CLIENTS`).
     - **Linux/macOS:** `<runtime_dir>/open-maestri-<pid>-<nonce>.sock` (`chmod 0600`).
  2. Emits a `ready` NDJSON frame on `stdout` containing `envVarName: "OPEN_MAESTRI_PIPE"` and `envVarValue: "<endpoint>"`.
  3. Starts the `stdin` NDJSON reader loop (consuming `state`, `registryUpdate`, `ptyOutput`, `queryResult`, `connect`, `ropeCut`) and the pipe/socket acceptor loop in parallel.
- Keeps all diagnostic logging strictly on `stderr` so `stdout` remains a clean NDJSON stream.
- Acts as the low-latency routing fabric for inter-agent commands, tracking connected neighbors via the active `Connection` (rope) graph, buffering recent terminal output per terminal node, and coordinating `asksInFlight`.

### Layer 4 — Agent CLI (`open-maestri <command>`)
- Same compiled binary invoked without `--serve`.
- Discovers the daemon endpoint via `OPEN_MAESTRI_PIPE` (or explicit `--pipe` flag for diagnostics/testing) and identifies the caller via `OPEN_MAESTRI_TERMINAL_ID` and `OPEN_MAESTRI_WORKSPACE_ID`.
- Exposes script-friendly, predictable subcommands (`list`, `ask`, `check`, `note`, `connect`, `debug`) with optional `--json` structured output.

---

## 3. Clean Local Storage Layout

All persistent state is stored as human-readable JSON and Markdown files so workspaces remain inspectable, diffable, and portable across machines.

```text
<data-root>/
├── app-settings.json                 # Global UI/terminal/keybinding preferences
├── workspaces/
│   └── <workspace-id>/
│       ├── workspace.json            # Workspace metadata, activeFloorId, floorIds
│       ├── routines.json             # Scheduled routines targeting nodes in workspace
│       └── floors/
│           └── <floor-id>/
│               ├── floor.json        # Floor viewport, nodes, bands, connections
│               └── notes/
│                   └── <note-id>.md  # Markdown note with YAML frontmatter metadata
```

### File Contracts
| File | Format | Purpose |
| --- | --- | --- |
| `app-settings.json` | JSON (`schemaVersion: 1`) | Theme, typography, shell defaults, canvas grid/snap, notifications |
| `workspace.json` | JSON (`schemaVersion: 1`) | Workspace identity, root working directory, sidebar space, floor ordering |
| `floor.json` | JSON (`schemaVersion: 1`) | Spatial canvas state: viewport, `TerminalNode`, `NoteNode` metadata, `NoteStack`, `PortalNode`, `Band`, `Connection` |
| `note.md` (`<note-id>.md`) | Markdown + YAML frontmatter | Portable note content with metadata (`id`, `name`, `pinnedName`, `locked`, `color`, `stackId`, `updatedAt`) |
| `routines.json` | JSON (`schemaVersion: 1`) | Cron/interval scheduled prompts and commands targeting workspace nodes |

---

## 4. Monorepo Package & Crate Map

| Path | Language | Role |
| --- | --- | --- |
| `packages/protocol` (`@open-maestri/protocol`) | TypeScript | Canonical spatial domain types, `OpenMaestriBridge` IPC contracts, NDJSON daemon & CLI schemas, `RpcFramer` |
| `crates/open-maestri-core` | Rust | Wire-compatible protocol structs, `RpcFramer`, spatial graph broker, ring buffers, JSON/Markdown storage, Named Pipe / Unix Socket transport, daemon runtime |
| `crates/open-maestri-cli` | Rust | Dual-mode `open-maestri` executable (`--serve` daemon + agent CLI subcommands + end-to-end integration tests) |
| `apps/canvas` (`@open-maestri/canvas`) | TypeScript / React 19 | Spatial Canvas UI & UX frontend |
| `apps/desktop` *(Phase 2)* | TypeScript / Electron | Electron Main + Preload + `PTYManager` |
