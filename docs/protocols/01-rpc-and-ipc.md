# Open-maestri RPC, Daemon NDJSON, and Electron IPC Protocols

- **Protocol Version:** `1`
- **Encoding:** UTF-8 JSON (camelCase keys, discriminated unions tagged by `"type"`)
- **Canonical Definitions:**
  - TypeScript: [`packages/protocol`](../../packages/protocol/src/index.ts)
  - Rust: [`crates/open-maestri-core`](../../crates/open-maestri-core/src/lib.rs)

---

## 1. NDJSON Framing (`RpcFramer`)

Both the **Main <-> Core Daemon** (`stdio`) channel and the **CLI <-> Core Daemon** (Named Pipe / Unix Socket) channel use identical **NDJSON (Newline-Delimited JSON)** framing:

- Each message is serialized as a single compact JSON object with **no unescaped embedded newlines**, terminated by a single `\n` (`0x0A`).
- Readers accept `\r\n` defensively and ignore empty whitespace-only lines.
- Maximum single frame size defaults to `16 MiB` (`16 * 1024 * 1024` bytes) to guard against unbounded memory growth on malformed streams.
- On `--serve` mode, `stdout` is reserved exclusively for `RpcFramer` frames; diagnostics and warnings MUST be emitted on `stderr`.

---

## 2. Main <-> Core Daemon Frames (`DaemonFrame`)

All frames carry a top-level `"type"` discriminator:

### 2.1 `ready` (Daemon -> Main)
Emitted immediately after the daemon creates and begins listening on the local IPC pipe/socket.

```json
{
  "type": "ready",
  "protocolVersion": 1,
  "pid": 12345,
  "envVarName": "OPEN_MAESTRI_PIPE",
  "envVarValue": "\\\\.\\pipe\\open-maestri-12345-a1b2c3d4",
  "transport": "named-pipe",
  "cliPath": "C:\\path\\to\\open-maestri.exe"
}
```

Electron Main's `PTYManager` captures `envVarName` / `envVarValue` and injects:
- `OPEN_MAESTRI_PIPE` = `envVarValue`
- `OPEN_MAESTRI_TERMINAL_ID` = `<terminalNode.id>`
- `OPEN_MAESTRI_WORKSPACE_ID` = `<workspace.id>`
- `OPEN_MAESTRI_CLI` = `<resolved binary path>`

### 2.2 `state` (Main -> Daemon)
Replaces the daemon's in-memory spatial registry with an authoritative snapshot (sent on daemon startup or workspace reload).

```json
{
  "type": "state",
  "activeWorkspaceId": "ws-1",
  "workspaces": [],
  "floors": [],
  "nodes": [],
  "bands": [],
  "connections": []
}
```

### 2.3 `registryUpdate` (Main -> Daemon)
Incremental mutation delta applied atomically to the daemon's in-memory spatial registry.

```json
{
  "type": "registryUpdate",
  "upsertWorkspaces": [],
  "removeWorkspaceIds": [],
  "upsertFloors": [],
  "removeFloorIds": [],
  "upsertNodes": [],
  "removeNodeIds": [],
  "upsertBands": [],
  "removeBandIds": [],
  "upsertConnections": [],
  "removeConnectionIds": []
}
```

### 2.4 `query` (Daemon -> Main) & `queryResult` (Main -> Daemon)
Request/response RPC initiated by the daemon when it needs host-authoritative data or side effects (e.g., persisting note changes or querying live terminal screen state).

```json
{
  "type": "query",
  "requestId": "q-1",
  "method": "note.write",
  "params": { "noteId": "note-1", "content": "# Updated" }
}
```

```json
{
  "type": "queryResult",
  "requestId": "q-1",
  "ok": true,
  "data": { "updated": true }
}
```

### 2.5 `deliverPrompt` (Daemon -> Main)
Requests Electron Main to deliver a structured inter-agent prompt into the target terminal's PTY.

```json
{
  "type": "deliverPrompt",
  "askId": "ask-1",
  "fromTerminalId": "term-1",
  "fromName": "Antigravity",
  "toTerminalId": "term-2",
  "toName": "Antigravity #2",
  "prompt": "Summarize the RPC framing contract.",
  "replyExpected": true,
  "raw": false
}
```

### 2.6 `ptyWrite` (Daemon -> Main)
Writes raw bytes / decoded escape sequences (`\n`, `\t`, `\e`, `\x03`, etc.) directly to a terminal PTY (`open-maestri ask --raw`).

```json
{
  "type": "ptyWrite",
  "terminalId": "term-2",
  "data": "2\n",
  "raw": true,
  "sourceTerminalId": "term-1"
}
```

### 2.7 `ptyOutput` (Main -> Daemon)
Streams output chunks from a managed PTY into the daemon's bounded rolling output buffer (used by `open-maestri check`).

```json
{
  "type": "ptyOutput",
  "terminalId": "term-2",
  "chunk": "Compiling open-maestri-core v0.1.0\r\n",
  "timestamp": "2026-11-30T22:25:00Z",
  "sequence": 42
}
```

### 2.8 `asksInFlight` (Daemon -> Main)
Broadcasts the current list of active inter-agent asks whenever an ask starts, resolves, times out, or is cancelled so the Spatial Canvas can animate active ropes.

```json
{
  "type": "asksInFlight",
  "asks": [
    {
      "askId": "ask-1",
      "fromTerminalId": "term-1",
      "toTerminalId": "term-2",
      "startedAt": "2026-11-30T22:25:01Z",
      "promptPreview": "Summarize the RPC framing contract."
    }
  ]
}
```

### 2.9 `connect` (Bidirectional)
Creates a spatial rope/connection between two nodes. When initiated via CLI (`open-maestri connect`), the daemon updates its in-memory graph and emits `connect` to Main for persistence and UI rendering.

```json
{
  "type": "connect",
  "connectionId": "conn-1",
  "sourceId": "term-1",
  "targetId": "note-1",
  "workspaceId": "ws-1",
  "floorId": "floor-1",
  "kind": "note",
  "bidirectional": true
}
```

### 2.10 `ropeCut` (Bidirectional)
Removes an existing connection by `connectionId` or by `(sourceId, targetId)` pair.

```json
{
  "type": "ropeCut",
  "connectionId": "conn-1",
  "sourceId": "term-1",
  "targetId": "note-1"
}
```

### 2.11 `placeNode` (Daemon -> Main)
Requests placement of a daemon-created node (such as a sticky note created via `open-maestri note create`) on the canvas relative to an anchor node.

```json
{
  "type": "placeNode",
  "node": {
    "id": "note-99",
    "kind": "note",
    "workspaceId": "ws-1",
    "floorId": "floor-1",
    "name": "Architecture Notes",
    "position": { "x": 120, "y": 200 },
    "size": { "width": 320, "height": 260 },
    "content": "# Architecture Notes",
    "pinnedName": true,
    "locked": false,
    "createdAt": "2026-11-30T22:25:02Z",
    "updatedAt": "2026-11-30T22:25:02Z"
  },
  "anchorNodeId": "term-1",
  "placement": "left",
  "connectToAnchor": true
}
```

---

## 3. CLI <-> Core Daemon Local Pipe Protocol

### 3.1 Transport & Security
- **Windows:** Win32 Named Pipe (`\\.\pipe\open-maestri-<pid>-<nonce>`) created with `PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS` and unlimited instances (`PIPE_UNLIMITED_INSTANCES`).
- **Linux / macOS:** Unix Domain Socket (`AF_UNIX`, `SOCK_STREAM`) bound in the user runtime/temp directory with `0o600` permissions and unlinked cleanly on shutdown.

### 3.2 Envelope Format
Every CLI invocation opens a local pipe connection, writes one `CliRequestEnvelope` NDJSON line, and reads one `CliResponseEnvelope` NDJSON line:

```json
{
  "id": "req-1",
  "callerTerminalId": "term-3",
  "callerWorkspaceId": "ws-1",
  "command": {
    "type": "list"
  }
}
```

Response:
```json
{
  "id": "req-1",
  "ok": true,
  "data": {
    "you": { "id": "term-3", "name": "Antigravity #3", "workspaceId": "ws-1" },
    "agents": [],
    "notes": [],
    "noteStacks": [],
    "portals": []
  }
}
```

### 3.3 Supported CLI Commands
| CLI Invocation | Pipe Command `type` | Behavior |
| --- | --- | --- |
| `open-maestri list` | `list` | Resolves caller (`You:`) and directly connected agents, notes (including chained notes and note stacks), and portals |
| `open-maestri ask <target> <prompt>` | `ask` | Validates rope connectivity, registers `AskInFlight`, emits `deliverPrompt`, awaits ask-back reply (or returns immediately with `--no-wait`) |
| `open-maestri ask <target> --raw <seq>` | `ask` (`raw: true`) | Decodes escape sequences (`\n`, `\t`, `\e`, `\xNN`) and emits `ptyWrite` |
| `open-maestri ask --batch '<json>'` | `askBatch` | Dispatches prompts to multiple distinct connected targets in parallel |
| `open-maestri check <target> [--lines N]` | `check` | Returns the target terminal's recent buffered output lines and status |
| `open-maestri note create [content] [--name N] [--stack S] [--color C]` | `noteCreate` | Creates a note (and stack if needed), connects it to caller, emits `placeNode` |
| `open-maestri note read <name> [start] [count]` | `noteRead` | Reads full note or 1-based line range with line numbers |
| `open-maestri note write <name> <content>` | `noteWrite` | Replaces note content (rejects if `locked: true`), auto-updates unpinned name from first line |
| `open-maestri note edit <name> <old> <new>` | `noteEdit` | Replaces substring within an unlocked note |
| `open-maestri note delete <name> [--stack]` | `noteDelete` | Removes a connected note (or stack and its notes when `--stack` is passed) |
| `open-maestri connect <from> <to>` | `connect` | Creates a rope between two nodes and emits `connect` |
| `open-maestri debug` | `debug` | Inspects `OPEN_MAESTRI_*` env vars, tests pipe reachability, and pings daemon health/version |

### 3.4 Ask-Back Resolution Semantics
1. Caller `A` runs `open-maestri ask "B" "task..."`.
2. Daemon records `AskInFlight(askId, from=A, to=B)`, emits `asksInFlight` and `deliverPrompt(replyExpected: true)` to Main, and blocks `A`'s pipe request until resolution or timeout.
3. Resolution happens via either:
   - **Ask-back:** Target `B` runs `open-maestri ask "A" "<result>"`. Daemon matches the open ask `(from=A, to=B)`, completes `A`'s waiting request with `<result>`, removes the ask from `asksInFlight`, and also emits `deliverPrompt` to `A` if `B` requested delivery.
   - **Host queryResult:** Electron Main sends `queryResult` with `requestId == askId` and `data: { output: "..." }`.

---

## 4. Electron Preload Bridge (`OpenMaestriBridge`)

Renderer code interacts with Electron Main via `window.openMaestri`, organized into 12 strictly typed domains. All IPC channel names follow `<domain>:<action>` for invoke calls and `<domain>:event:<name>` for push subscriptions:

| Domain | Invoke Channels | Push Event Channels |
| --- | --- | --- |
| `workspace` | `workspace:list`, `workspace:get`, `workspace:create`, `workspace:update`, `workspace:delete`, `workspace:switch` | `workspace:event:changed` |
| `floor` | `floor:list`, `floor:get`, `floor:create`, `floor:update`, `floor:delete`, `floor:switch`, `floor:setViewport` | `floor:event:changed` |
| `node` | `node:list`, `node:get`, `node:create`, `node:update`, `node:move`, `node:resize`, `node:delete`, `node:arrange` | `node:event:changed` |
| `connection` | `connection:list`, `connection:create`, `connection:delete` | `connection:event:changed` |
| `terminal` | `terminal:spawn`, `terminal:write`, `terminal:resize`, `terminal:kill`, `terminal:getSnapshot` | `terminal:event:data`, `terminal:event:exit`, `terminal:event:status` |
| `note` | `note:list`, `note:read`, `note:create`, `note:write`, `note:edit`, `note:delete`, `note:setLocked` | `note:event:changed` |
| `noteStack` | `noteStack:list`, `noteStack:create`, `noteStack:addNote`, `noteStack:removeNote`, `noteStack:setActiveNote`, `noteStack:delete` | `noteStack:event:changed` |
| `band` | `band:list`, `band:create`, `band:update`, `band:delete`, `band:addNode`, `band:removeNode` | `band:event:changed` |
| `portal` | `portal:list`, `portal:create`, `portal:update`, `portal:navigate`, `portal:delete` | `portal:event:changed` |
| `interAgent` | `interAgent:listConnected`, `interAgent:ask`, `interAgent:check`, `interAgent:getAsksInFlight` | `interAgent:event:asksInFlight`, `interAgent:event:promptDelivered`, `interAgent:event:daemonStatus` |
| `preferences` | `preferences:get`, `preferences:update`, `preferences:reset` | `preferences:event:changed` |
| `app` | `app:getInfo`, `app:getPaths`, `app:openExternal`, `app:notify`, `app:windowControl`, `app:quit` | — |

### Custom URI Schemes
- `open-maestri-asset://<workspaceId>/<relativePath>`: serves workspace-scoped static assets with strict path-traversal rejection.
- `open-maestri-portal://<portalId>/<path>`: isolates portal views and local helper pages inside dedicated session partitions.
