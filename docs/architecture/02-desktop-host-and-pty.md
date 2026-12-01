# Open-maestri Desktop Host (Layer 2) & PTY Specification

- **Package:** `@open-maestri/desktop` (`apps/desktop`)
- **Version:** `0.1.0`
- **Role:** Electron Main Process, Sandboxed Context-Isolated Preload, `CoreDaemonSupervisor`, `PTYManager`, and Local JSON/Markdown `StorageService`.

---

## 1. Architecture Overview

`apps/desktop` implements **Layer 2** of Open-maestri's 4-layer clean-room architecture, connecting `apps/canvas` (Layer 1 Spatial Canvas UI) to the dual-mode Rust `open-maestri --serve` Core Daemon (Layer 3) and OS terminals (`node-pty` / ConPTY):

```text
apps/canvas (Renderer: React 19 + xterm.js)
   │  window.__OPEN_MAESTRI_BRIDGE__  (100% apps/canvas OpenMaestriBridge)
   │  window.openMaestri              (12-domain @open-maestri/protocol IPC)
   ▼
apps/desktop/src/preload/index.ts     (Sandboxed CommonJS, contextIsolation: true)
   │  Electron ipcRenderer <-> ipcMain
   ▼
apps/desktop/src/main/
   ├── index.ts                       (BrowserWindow, CSP, persist:portal-*, custom schemes)
   ├── ipcHandlers.ts                 (DesktopHostController: dual IPC + reverse RPC)
   ├── stateMapper.ts                 (Lossless Canvas UI <-> Protocol SpatialSnapshot)
   ├── storage/storageService.ts      (~/.open-maestri/ JSON + Markdown atomic persistence)
   ├── pty/
   │   ├── ptyManager.ts              (node-pty ConPTY + child_process fallback, OPEN_MAESTRI_* env)
   │   └── idleDetector.ts            (FNV-1a 32-bit visible-content TUI settling detector)
   └── daemon/
       ├── rpcFramer.ts               (Fault-tolerant NDJSON stream framer over @open-maestri/protocol)
       └── coreDaemonSupervisor.ts    (Supervises `open-maestri --serve` + in-memory fallback)
```

---

## 2. Security & Isolation Model

1. **Main Window Hardening**:
   - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
   - The preload bundle (`dist/preload/index.cjs`) is verified at build time to contain **zero relative runtime `require()` calls**, importing only `"electron"` so Electron's sandboxed preload environment loads cleanly.
2. **Strict Content-Security-Policy (CSP)**:
   - Production (`apps/canvas/dist/index.html`): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: open-maestri-asset: open-maestri-portal:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`.
   - Development (`http://127.0.0.1:5173`): scopes script/connect allowances strictly to localhost Vite HMR (`http://127.0.0.1:5173`, `ws://127.0.0.1:5173`).
3. **Browser Portal Isolation (`persist:portal-*`)**:
   - Every `<webview>` attached via `will-attach-webview` is stripped of any `preload`, forced into `nodeIntegration: false, contextIsolation: true, sandbox: true`, constrained to `persist:portal-*` partitions (defaulting to `persist:portal-global`), and restricted to `https:`, `http:`, or `open-maestri-portal:` URLs.
   - All `persist:portal-*` sessions install deny-by-default permission request and check handlers.
4. **Custom URI Schemes**:
   - `open-maestri-asset://<workspaceId>/<relativePath>`: serves workspace-scoped files with strict `path.resolve` containment checks rejecting directory traversal.
   - `open-maestri-portal://<portalId>/<route>`: serves isolated built-in portal preview pages.

---

## 3. CoreDaemonSupervisor & NDJSON Stdio Protocol

- **Binary Resolution Order**:
  1. Explicit `options.binaryPath`
  2. `OPEN_MAESTRI_CORE_BIN` environment variable
  3. Packaged `resources/cli/open-maestri(.exe)`
  4. Monorepo Rust outputs: `target/release/open-maestri(.exe)`, `target/debug/open-maestri(.exe)`, `crates/target/release/open-maestri(.exe)`, `crates/target/debug/open-maestri(.exe)`, `crates/open-maestri-cli/target/{release,debug}/open-maestri(.exe)`
- **Handshake & Sync**:
  - Spawns `<bin> --serve` with `stdio: ['pipe', 'pipe', 'pipe']`.
  - Consumes `ready` frame (`envVarName`, `envVarValue`, `transport`, `pid`, `cliPath`) and immediately updates `PTYManager.setInterAgentTransport(...)` and flushes an authoritative `state` frame (`StateFrame`).
  - Streams incremental `registryUpdate` and `ptyOutput` frames to the daemon.
- **Reverse RPC Handling (Daemon -> Main)**:
  - `query`: fulfills `getState`, `workspace.info`, `terminal.snapshot`, `note.create`, `note.read`, `note.write`, `note.edit`, `note.delete` and replies with `queryResult`.
  - `deliverPrompt` / `ptyWrite`: writes to target terminal PTY via `PTYManager`, emits `rope:pulse` and `agent:status` events to the canvas.
  - `connect` / `ropeCut` / `placeNode`: mutates spatial state, persists via `StorageService`, and broadcasts `state:external-sync` to the renderer.
  - `asksInFlight`: tracks active asks and notifies renderer listeners.
- **Graceful Fallback**:
  - If the Rust binary is not yet built or fails to start, transitions cleanly to `in-memory-fallback` mode with local ask/output brokerage so the desktop app remains usable during incremental development.

---

## 4. PTYManager & FNV-1a Idle/Settling Detector

- **Dual Backend**:
  - Loads `node-pty` lazily for native ConPTY (Windows) / POSIX PTY support.
  - Automatically falls back to `node:child_process` piped shell execution when native PTY bindings are unavailable.
- **Environment Injection**:
  - Injects `OPEN_MAESTRI_PIPE` (plus daemon-advertised `envVarName`), `OPEN_MAESTRI_TERMINAL_ID`, `OPEN_MAESTRI_WORKSPACE_ID`, `OPEN_MAESTRI_CLI`, `TERM=xterm-256color`, and `COLORTERM=truecolor`.
- **Scrollback & Settling**:
  - Retains a bounded UTF-8 rolling scrollback buffer (default `256 KiB` per session), replayed automatically when `onPtyData` attaches after a floor switch.
  - `TerminalIdleDetector` strips ANSI CSI/OSC escape codes, hashes the last 48 visible lines with 32-bit **FNV-1a**, and emits `busy` -> `idle` transitions once the visible fingerprint remains unchanged for `idleThresholdMs` (default `600 ms`).

---

## 5. Local Storage Layout (`~/.open-maestri/`)

All persistence uses atomic temp-file writes (`writeFile` + `rename` with safe Windows copy fallback):

```text
~/.open-maestri/
├── app-settings.json                 # AppSettings (schemaVersion: 1)
├── canvas-index.json                 # Spaces, active workspace/floor, UI extensions
└── workspaces/
    └── <workspace-id>/
        ├── workspace.json            # WorkspaceFile (schemaVersion: 1)
        ├── routines.json             # RoutinesFile (schemaVersion: 1)
        └── floors/
            └── <floor-id>/
                ├── floor.json        # FloorFile (schemaVersion: 1) + canvasData
                └── notes/
                    └── <note-id>.md  # Markdown note with YAML frontmatter
```
