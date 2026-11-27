import React, { useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  Cable,
  ChevronDown,
  Eraser,
  GitBranch,
  Globe,
  Grid3X3,
  Layers,
  LayoutGrid,
  Link2,
  Map as MapIcon,
  Moon,
  MousePointer2,
  PanelLeft,
  PenTool,
  Search,
  StickyNote,
  Sun,
  Terminal
} from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  commandPaletteOpenAtom,
  createInitialState,
  defaultsAtom,
  messageFlightsAtom,
  sidebarOpenAtom,
  tidyFloorNodes,
  toolModeAtom,
  uid,
  updateActiveFloor
} from './store/canvasStore';
import { AgentPromptComposer } from './components/AgentPromptComposer';
import { CanvasViewport } from './components/CanvasViewport';
import { CommandPalette, PALETTE_ICONS, type PaletteCommand } from './components/CommandPalette';
import { Minimap } from './components/Minimap';
import { Sidebar } from './components/Sidebar';

const AGENT_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

export const App: React.FC = () => {
  const [appState, setAppState] = useAtom(appStateAtom);
  const workspace = useAtomValue(activeWorkspaceAtom);
  const floor = useAtomValue(activeFloorAtom);
  const [toolMode, setToolMode] = useAtom(toolModeAtom);
  const [sidebarOpen, setSidebarOpen] = useAtom(sidebarOpenAtom);
  const setPaletteOpen = useSetAtom(commandPaletteOpenAtom);
  const [defaults, setDefaults] = useAtom(defaultsAtom);
  const setFlights = useSetAtom(messageFlightsAtom);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const hydratedRef = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', appState.theme);
  }, [appState.theme]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const defs = await window.openMaestri?.state.getDefaults();
      if (defs && alive) setDefaults(defs);
      const saved = await window.openMaestri?.state.load();
      if (!alive) return;
      if (saved && saved.workspaces?.length > 0) {
        setAppState(saved);
      } else if (defs) {
        setAppState(createInitialState(defs.homeDir));
      }
      hydratedRef.current = true;
    })();
    return () => {
      alive = false;
    };
  }, [setAppState, setDefaults]);

  useEffect(() => {
    if (!hydratedRef.current || !window.openMaestri) return;
    const t = window.setTimeout(() => {
      void window.openMaestri.state.save(appState);
    }, 350);
    return () => window.clearTimeout(t);
  }, [appState]);

  useEffect(() => {
    if (!window.openMaestri) return;
    return window.openMaestri.cli.onExternalAction((ev) => {
      if (ev.type === 'ask') {
        const fromId = String(ev.payload.fromNodeId || '');
        const toId = String(ev.payload.toNodeId || '');
        const prompt = String(ev.payload.prompt || '');
        if (fromId && toId) {
          setFlights((prev) => [
            ...prev,
            { id: uid('flt'), fromNodeId: fromId, toNodeId: toId, text: prompt, color: '#10b981', startedAt: Date.now() }
          ]);
        }
      } else if (ev.type === 'noteWrite') {
        const name = String(ev.payload.name || '');
        const markdown = String(ev.payload.markdown || '');
        setAppState((prev) =>
          updateActiveFloor(prev, (fl) => ({
            ...fl,
            nodes: fl.nodes.map((n) =>
              n.content.kind === 'stickyNote' && n.content.name.toLowerCase() === name.toLowerCase()
                ? { ...n, content: { ...n.content, markdown } }
                : n
            )
          }))
        );
      } else if (ev.type === 'portalNavigate') {
        const name = String(ev.payload.name || '');
        const url = String(ev.payload.url || '');
        setAppState((prev) =>
          updateActiveFloor(prev, (fl) => ({
            ...fl,
            nodes: fl.nodes.map((n) =>
              n.content.kind === 'portal' && n.content.name.toLowerCase() === name.toLowerCase()
                ? { ...n, content: { ...n.content, url } }
                : n
            )
          }))
        );
      }
    });
  }, [setAppState, setFlights]);

  const spawnPosition = () => {
    const cam = floor?.camera ?? { x: 0, y: 0, zoom: 1 };
    const offset = ((floor?.nodes.length ?? 0) % 5) * 28;
    return { x: Math.round(cam.x + 150 + offset), y: Math.round(cam.y + 110 + offset) };
  };

  const addTerminal = (preset: 'shell' | 'claude' | 'codex' | 'gemini' = 'shell') => {
    setPresetMenuOpen(false);
    const pos = spawnPosition();
    const count = (floor?.nodes.filter((n) => n.content.kind === 'terminal').length ?? 0) + 1;
    const cmdMap = { shell: '', claude: 'claude', codex: 'codex', gemini: 'gemini' };
    const nameMap = { shell: `Shell ${count}`, claude: `Claude ${count}`, codex: `Codex ${count}`, gemini: `Gemini ${count}` };
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: [
          ...fl.nodes,
          {
            id: uid('node'),
            zIndex: fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1,
            frame: { x: pos.x, y: pos.y, width: 520, height: 340 },
            content: {
              kind: 'terminal',
              name: nameMap[preset],
              preset,
              command: cmdMap[preset],
              cwd: fl.cwd || workspace?.rootDir || defaults.homeDir,
              role: '',
              color: AGENT_COLORS[count % AGENT_COLORS.length],
              viewMode: 'terminal',
              chatHistory: []
            }
          }
        ]
      }))
    );
  };

  const addNote = () => {
    const pos = spawnPosition();
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: [
          ...fl.nodes,
          {
            id: uid('node'),
            zIndex: fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1,
            frame: { x: pos.x, y: pos.y, width: 300, height: 220 },
            content: {
              kind: 'stickyNote',
              name: `Note ${fl.nodes.length + 1}`,
              markdown: '# Note\n\n',
              color: 'amber',
              locked: false,
              preview: false
            }
          }
        ]
      }))
    );
  };

  const addPortal = () => {
    const pos = spawnPosition();
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: [
          ...fl.nodes,
          {
            id: uid('node'),
            zIndex: fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1,
            frame: { x: pos.x, y: pos.y, width: 580, height: 380 },
            content: {
              kind: 'portal',
              name: `Portal ${fl.nodes.length + 1}`,
              url: 'https://example.com',
              partition: 'persist:portal-default',
              viewportPreset: 'desktop'
            }
          }
        ]
      }))
    );
  };

  const tidyCanvas = () => {
    setAppState((prev) => updateActiveFloor(prev, (fl) => ({ ...fl, nodes: tidyFloorNodes(fl.nodes) })));
  };

  const clearDrawings = () => {
    setAppState((prev) => updateActiveFloor(prev, (fl) => ({ ...fl, drawings: [] })));
  };

  const toggleTheme = () => {
    setAppState((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  };

  const toggleConnectionStyle = () => {
    setAppState((prev) => ({
      ...prev,
      connectionStyle: prev.connectionStyle === 'rope' ? 'circuit' : 'rope'
    }));
  };

  const resetZoom = () => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({ ...fl, camera: { x: -60, y: -40, zoom: 1 } }))
    );
  };

  const paletteCommands: PaletteCommand[] = [
    { id: 'add-shell', label: 'New Shell Terminal', shortcut: 'T', icon: PALETTE_ICONS.terminal, run: () => addTerminal('shell') },
    { id: 'add-claude', label: 'Recruit Claude Code Terminal', icon: PALETTE_ICONS.terminal, run: () => addTerminal('claude') },
    { id: 'add-codex', label: 'Recruit Codex Terminal', icon: PALETTE_ICONS.terminal, run: () => addTerminal('codex') },
    { id: 'add-gemini', label: 'Recruit Gemini CLI Terminal', icon: PALETTE_ICONS.terminal, run: () => addTerminal('gemini') },
    { id: 'add-note', label: 'New Sticky Note', shortcut: 'N', icon: PALETTE_ICONS.note, run: addNote },
    { id: 'add-portal', label: 'New Web Portal', shortcut: 'P', icon: PALETTE_ICONS.portal, run: addPortal },
    { id: 'tidy', label: 'Auto-Tidy Canvas Layout', icon: PALETTE_ICONS.tidy, run: tidyCanvas },
    { id: 'rope-mode', label: `Switch Connections to ${appState.connectionStyle === 'rope' ? 'Circuit' : 'Verlet Rope'}`, icon: PALETTE_ICONS.draw, run: toggleConnectionStyle },
    { id: 'theme', label: `Switch to ${appState.theme === 'dark' ? 'Light' : 'Dark'} Theme`, icon: appState.theme === 'dark' ? PALETTE_ICONS.sun : PALETTE_ICONS.moon, run: toggleTheme },
    { id: 'reset-cam', label: 'Reset Camera to 100%', icon: PALETTE_ICONS.tidy, run: resetZoom }
  ];

  return (
    <div className="relative flex h-full w-full overflow-hidden">
      {/* Translucent Docked Sidebar */}
      <Sidebar />

      {/* Full-Bleed Canvas Stage with Floating Frosted-Glass Chrome */}
      <main className="relative flex-1 overflow-hidden">
        {/* Invisible top drag strip for frameless window dragging */}
        <div className="app-drag pointer-events-auto absolute top-0 right-36 left-0 z-20 h-9" />

        {/* Top-Left Floating Sidebar Toggle (when collapsed) */}
        {!sidebarOpen && (
          <div className="app-no-drag glass-pill absolute top-3 left-3 z-40 flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              title="Open Sidebar"
              className="rounded-full p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            <span className="text-xs font-semibold text-[var(--foreground)]">{workspace?.name}</span>
          </div>
        )}

        {/* Top-Center Floating Glassmorphic Tool Dock */}
        <div className="app-no-drag glass-pill absolute top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-0.5 rounded-full px-1.5 py-1">
          <button
            type="button"
            onClick={() => setToolMode('select')}
            title="Select & Marquee (Esc)"
            className={`rounded-full p-1.5 transition ${toolMode === 'select' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]'}`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setToolMode(toolMode === 'connect' ? 'select' : 'connect')}
            title="Wire Rope Mode"
            className={`rounded-full p-1.5 transition ${toolMode === 'connect' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]'}`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setToolMode(toolMode === 'draw' ? 'select' : 'draw')}
            title="Freehand Draw"
            className={`rounded-full p-1.5 transition ${toolMode === 'draw' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]'}`}
          >
            <PenTool className="h-3.5 w-3.5" />
          </button>
          {floor && floor.drawings.length > 0 && (
            <button
              type="button"
              onClick={clearDrawings}
              title="Clear Drawings"
              className="rounded-full p-1.5 text-[var(--muted)] hover:bg-rose-500/20 hover:text-rose-400"
            >
              <Eraser className="h-3.5 w-3.5" />
            </button>
          )}

          <div className="mx-1 h-4 w-px bg-white/12" />

          {/* Quick-Start Terminal Dropdown */}
          <div className="relative">
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => addTerminal('shell')}
                className="flex items-center gap-1 rounded-l-full py-1 pr-1 pl-2.5 text-xs font-medium text-[var(--foreground)] hover:bg-white/10"
              >
                <Terminal className="h-3.5 w-3.5 text-blue-400" /> Term
              </button>
              <button
                type="button"
                onClick={() => setPresetMenuOpen((v) => !v)}
                title="Agent Presets"
                className="rounded-r-full py-1 pr-2 pl-0.5 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
              >
                <ChevronDown className="h-3 w-3" />
              </button>
            </div>
            {presetMenuOpen && (
              <div className="glass-pill absolute top-9 left-0 z-50 w-40 rounded-xl p-1 text-xs">
                {(['shell', 'claude', 'codex', 'gemini'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => addTerminal(p)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left capitalize text-[var(--foreground)] hover:bg-white/10"
                  >
                    <Terminal className="h-3 w-3 text-blue-400" /> {p === 'shell' ? 'Plain Shell' : p}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={addNote}
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--foreground)] hover:bg-white/10"
          >
            <StickyNote className="h-3.5 w-3.5 text-amber-400" /> Note
          </button>
          <button
            type="button"
            onClick={addPortal}
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--foreground)] hover:bg-white/10"
          >
            <Globe className="h-3.5 w-3.5 text-sky-400" /> Portal
          </button>

          <div className="mx-1 h-4 w-px bg-white/12" />

          <button
            type="button"
            onClick={toggleConnectionStyle}
            title="Toggle Verlet Rope / Circuit"
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            <Cable className="h-3.5 w-3.5" />
            {appState.connectionStyle === 'rope' ? 'Rope' : 'Circuit'}
          </button>
          <button
            type="button"
            onClick={tidyCanvas}
            title="Auto-Tidy Nodes"
            className="rounded-full p-1.5 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Full-bleed Spatial Canvas */}
        <CanvasViewport />

        {/* Bottom-Left Floating Floor Indicator Pill */}
        {floor && (
          <div className="glass-pill pointer-events-auto absolute bottom-4 left-4 z-30 flex items-center gap-2 rounded-full px-3 py-1.5 text-xs">
            <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="font-semibold text-[var(--foreground)]">{floor.name}</span>
            <span className="flex items-center gap-1 text-[11px] text-[var(--muted)]">
              <GitBranch className="h-3 w-3" /> {floor.branch}
            </span>
          </div>
        )}

        {/* Bottom-Center Floating Composer */}
        <AgentPromptComposer />

        {/* Bottom-Right Minimap + Floating Utility Pill */}
        <Minimap />
        <div className="glass-pill pointer-events-auto absolute right-4 bottom-4 z-30 flex items-center gap-0.5 rounded-full px-1.5 py-1">
          <button
            type="button"
            onClick={resetZoom}
            title="Reset Zoom to 100%"
            className="rounded-full px-2 py-0.5 font-mono text-[11px] text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            {Math.round((floor?.camera.zoom ?? 1) * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setAppState((p) => ({ ...p, showGrid: !p.showGrid }))}
            title="Toggle Grid"
            className={`rounded-full p-1.5 ${appState.showGrid ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'} hover:bg-white/10`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setAppState((p) => ({ ...p, showMinimap: !p.showMinimap }))}
            title="Toggle Minimap"
            className={`rounded-full p-1.5 ${appState.showMinimap ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'} hover:bg-white/10`}
          >
            <MapIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            title="Toggle Theme"
            className="rounded-full p-1.5 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            {appState.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            title="Command Palette (Ctrl+K)"
            className="rounded-full p-1.5 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        </div>
      </main>

      <CommandPalette commands={paletteCommands} />
    </div>
  );
};
