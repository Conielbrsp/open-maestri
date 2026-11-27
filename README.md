# OpenMaestri

A clean-room spatial canvas desktop workspace for orchestrating AI coding agents, built with **Electron**, **Vite**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Jotai**, and **xterm.js**.

## Features

- **Infinite Spatial Canvas** — Smooth pan (`Space + Drag` / middle-click), zoom-to-cursor (`Ctrl + Wheel`) with native crisp rendering at `100%` (`transform: none`), HiDPI CSS graph-paper grid, marquee selection, multi-node drag, auto-tidy, minimap, and right-click context menu.
- **21-Vertex Verlet Rope Physics & Circuit Routing** — Live 60 Hz Verlet integration ropes with gravity, damping, and node obstacle avoidance, toggleable with orthogonal rounded Circuit mode, plus animated message flights.
- **Real Interactive Terminals + Chat Mode** — Powered by `@xterm/xterm` (WebGL + Fit addons) and `node-pty` (with automatic pipe fallback), kept alive in a persistent layer across Workspaces and Floors, with per-node Terminal ↔ Chat view toggle.
- **Sticky Notes & Embedded Web Portals** — 6 pastel paper themes with Markdown preview/edit & lock, plus Electron `<webview>` portals with Desktop/Tablet/Mobile viewport presets.
- **Workspaces, Git Worktree Floors & Inter-Agent CLI** — Local HTTP IPC server + `cli/omaestri.mjs` injected into every terminal (`list`, `ask`, `check`, `note read/write`, `portal navigate`).
- **Command Palette (`Ctrl+K`) & Dark/Light Themes** — Frosted-glass floating chrome with automatic JSON persistence.

## Getting Started

```bash
npm install
npm start
```

### Inter-Agent CLI (inside any OpenMaestri terminal)

```powershell
node "$env:OPEN_MAESTRI_CLI" list
node "$env:OPEN_MAESTRI_CLI" ask "Scout" "echo Hello from Maestro!"
node "$env:OPEN_MAESTRI_CLI" check "Scout"
```
