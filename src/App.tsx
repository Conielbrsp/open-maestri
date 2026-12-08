import React, { useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  AlignLeft,
  Cable,
  GitBranch,
  Grid3X3,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  Minus,
  Moon,
  MoreHorizontal,
  Plus,
  Search,
  Sun,
  Type
} from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  commandPaletteOpenAtom,
  createInitialState,
  defaultsAtom,
  floorOverviewOpenAtom,
  messageFlightsAtom,
  newTerminalModalAtom,
  sidebarOpenAtom,
  tidyFloorNodes,
  toastMessageAtom,
  uid,
  updateActiveFloor
} from './store/canvasStore';
import { AgentPromptComposer } from './components/AgentPromptComposer';
import { CanvasViewport } from './components/CanvasViewport';
import { CommandPalette, PALETTE_ICONS, type PaletteCommand } from './components/CommandPalette';
import { FloorOverviewStage } from './components/FloorOverviewStage';
import { Minimap } from './components/Minimap';
import { NewTerminalModal } from './components/NewTerminalModal';
import { NodeContextMenu } from './components/NodeContextMenu';
import { Sidebar } from './components/Sidebar';
import { TopContextualBar } from './components/TopContextualBar';

export const App: React.FC = () => {
  const [appState, setAppState] = useAtom(appStateAtom);
  const workspace = useAtomValue(activeWorkspaceAtom);
  const floor = useAtomValue(activeFloorAtom);
  const [sidebarOpen, setSidebarOpen] = useAtom(sidebarOpenAtom);
  const setPaletteOpen = useSetAtom(commandPaletteOpenAtom);
  const [defaults, setDefaults] = useAtom(defaultsAtom);
  const setFlights = useSetAtom(messageFlightsAtom);
  const [floorOverviewOpen, setFloorOverviewOpen] = useAtom(floorOverviewOpenAtom);
  const setTerminalModal = useSetAtom(newTerminalModalAtom);
  const toast = useAtomValue(toastMessageAtom);
  const [appMenuOpen, setAppMenuOpen] = useState(false);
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

  const openNewTerminal = () => {
    setTerminalModal({ open: true, editNodeId: null, spawnAt: spawnPosition() });
  };

  const addTextBlock = () => {
    const pos = spawnPosition();
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: [
          ...fl.nodes,
          {
            id: uid('node'),
            zIndex: fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1,
            frame: { x: pos.x, y: pos.y, width: 240, height: 68 },
            content: { kind: 'textBlock', name: 'Texto', text: '', fontSize: 32, color: '#f4f4f5' }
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
              name: `Nota ${fl.nodes.length + 1}`,
              markdown: '',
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

  const attachFiles = async () => {
    const picked = (await window.openMaestri?.dialog.pickFiles?.()) ?? [];
    if (picked.length === 0) return;
    const base = spawnPosition();
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => {
        let maxZ = fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0);
        const created = picked.map((f, idx) => {
          const isXaml = f.ext.toLowerCase() === '.xaml';
          return {
            id: uid('node'),
            zIndex: ++maxZ,
            frame: {
              x: base.x + idx * 32,
              y: base.y + idx * 32,
              width: isXaml ? 740 : 380,
              height: isXaml ? 580 : 280
            },
            content: {
              kind: 'file' as const,
              name: f.name,
              filePath: f.path,
              ext: f.ext,
              size: f.size
            }
          };
        });
        return { ...fl, nodes: [...fl.nodes, ...created] };
      })
    );
  };

  const addFileTree = async () => {
    const picked = await window.openMaestri?.dialog.pickDirectory();
    if (!picked) return;
    const pos = spawnPosition();
    const folderName = picked.split(/[\\/]/).filter(Boolean).pop() || 'Pasta';
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: [
          ...fl.nodes,
          {
            id: uid('node'),
            zIndex: fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1,
            frame: { x: pos.x, y: pos.y, width: 360, height: 420 },
            content: {
              kind: 'fileTree',
              name: folderName,
              rootPath: picked,
              viewMode: 'list',
              showPreview: false
            }
          }
        ]
      }))
    );
  };

  const tidyCanvas = () => {
    setAppState((prev) => updateActiveFloor(prev, (fl) => ({ ...fl, nodes: tidyFloorNodes(fl.nodes) })));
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

  const stepZoom = (delta: number) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => {
        let next = Math.min(2.5, Math.max(0.25, Number((fl.camera.zoom + delta).toFixed(2))));
        if (Math.abs(next - 1) < 0.04) next = 1;
        return { ...fl, camera: { ...fl.camera, zoom: next } };
      })
    );
  };

  const resetZoom = () => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({ ...fl, camera: { x: -60, y: -40, zoom: 1 } }))
    );
  };

  const paletteCommands: PaletteCommand[] = [
    { id: 'add-term', label: 'Novo Terminal...', shortcut: 'T', icon: PALETTE_ICONS.terminal, run: openNewTerminal },
    { id: 'open-xaml', label: 'Abrir Workflow XAML (UiPath)...', icon: <Layers className="h-3.5 w-3.5 text-orange-400" />, run: () => void attachFiles() },
    { id: 'add-text', label: 'Novo Bloco de Texto', icon: <Type className="h-3.5 w-3.5 text-zinc-200" />, run: addTextBlock },
    { id: 'add-note', label: 'Nova Nota Adesiva', shortcut: 'N', icon: PALETTE_ICONS.note, run: addNote },
    { id: 'add-portal', label: 'Novo Portal Web', shortcut: 'P', icon: PALETTE_ICONS.portal, run: addPortal },
    { id: 'floors-3d', label: 'Visão 3D de Andares', icon: <Layers className="h-3.5 w-3.5 text-[#0a84ff]" />, run: () => setFloorOverviewOpen((v) => !v) },
    { id: 'tidy', label: 'Organizar Canvas (Auto-Tidy)', icon: PALETTE_ICONS.tidy, run: tidyCanvas },
    { id: 'rope-mode', label: `Alternar Conexões para ${appState.connectionStyle === 'rope' ? 'Circuit' : 'Verlet Rope'}`, icon: PALETTE_ICONS.draw, run: toggleConnectionStyle },
    { id: 'theme', label: `Alternar para tema ${appState.theme === 'dark' ? 'Claro' : 'Escuro'}`, icon: appState.theme === 'dark' ? PALETTE_ICONS.sun : PALETTE_ICONS.moon, run: toggleTheme },
    { id: 'reset-cam', label: 'Resetar Câmera para 100%', icon: PALETTE_ICONS.tidy, run: resetZoom }
  ];

  // Keep defaults referenced cleanly
  void defaults;

  return (
    <div className="relative flex h-full w-full overflow-hidden">
      <Sidebar />

      <main className="relative flex-1 overflow-hidden">
        <div className="app-drag pointer-events-auto absolute top-0 right-36 left-0 z-20 h-9" />

        {/* Top-Left Floating Pill (≡ | •••) right outside the Sidebar */}
        <div className="app-no-drag glass-pill absolute top-3 left-3 z-40 flex items-center gap-0.5 rounded-full px-1.5 py-1">
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title={sidebarOpen ? 'Ocultar Sidebar' : 'Mostrar Sidebar'}
            className="rounded-full p-1.5 text-zinc-200 hover:bg-white/10"
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setAppMenuOpen((v) => !v)}
              title="Opções do Canvas"
              className="rounded-full p-1.5 text-zinc-200 hover:bg-white/10"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
            {appMenuOpen && (
              <div
                onMouseLeave={() => setAppMenuOpen(false)}
                className="glass-pill absolute top-9 left-0 z-50 w-48 rounded-xl p-1 text-xs text-[var(--foreground)]"
              >
                <button
                  type="button"
                  onClick={() => {
                    tidyCanvas();
                    setAppMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-emerald-400" /> Organizar Canvas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppState((p) => ({ ...p, showGrid: !p.showGrid }));
                    setAppMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                >
                  <Grid3X3 className="h-3.5 w-3.5 text-zinc-300" /> {appState.showGrid ? 'Ocultar Grade' : 'Mostrar Grade'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleTheme();
                    setAppMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                >
                  {appState.theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-indigo-300" />}
                  {appState.theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaletteOpen(true);
                    setAppMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                >
                  <Search className="h-3.5 w-3.5 text-blue-400" /> Paleta (Ctrl+K)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 2-Tier Top Floating Dock & Contextual Sub-Bar */}
        <TopContextualBar
          onNewTerminal={openNewTerminal}
          onNewNote={addNote}
          onAttachFiles={attachFiles}
          onNewFileTree={addFileTree}
          onNewPortal={addPortal}
          onNewTextBlock={addTextBlock}
        />

        {/* Full-Bleed Canvas */}
        <CanvasViewport />

        {/* Bottom-Left Floating Floor Pill */}
        {floor && !floorOverviewOpen && (
          <button
            type="button"
            onClick={() => setFloorOverviewOpen((v) => !v)}
            title="Abrir Visão 3D de Andares"
            className="glass-pill pointer-events-auto absolute bottom-4 left-4 z-30 flex items-center gap-2 rounded-full px-3 py-1.5 text-xs hover:bg-white/10"
          >
            <Layers className="h-3.5 w-3.5 text-[#0a84ff]" />
            <span className="font-semibold text-[var(--foreground)]">{floor.name}</span>
            <span className="flex items-center gap-1 text-[11px] text-[var(--muted)]">
              <GitBranch className="h-3 w-3" /> {floor.branch}
            </span>
          </button>
        )}

        {/* Bottom-Center Floating Composer */}
        {!floorOverviewOpen && <AgentPromptComposer />}

        {/* Bottom-Right Minimap + Round Controls & Zoom Pill */}
        {!floorOverviewOpen && <Minimap />}
        <div className="pointer-events-auto absolute right-4 bottom-4 z-50 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFloorOverviewOpen((v) => !v)}
            title="Visão 3D de Andares (use o scroll do mouse para navegar)"
            className={`glass-pill flex h-8 items-center justify-center gap-1.5 rounded-full transition ${
              floorOverviewOpen
                ? 'px-3 text-xs font-medium text-[#3b9eff] ring-1 ring-[#0a84ff]/70'
                : 'w-8 text-[var(--muted)] hover:text-[var(--foreground)]'
            }`}
          >
            <Layers className="h-4 w-4" />
            {floorOverviewOpen && <span>Andares</span>}
          </button>
          <button
            type="button"
            onClick={toggleConnectionStyle}
            title={`Estilo das cordas: ${appState.connectionStyle === 'rope' ? 'Verlet Rope' : 'Circuit'}`}
            className="glass-pill flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--foreground)]"
          >
            <Cable className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setAppState((p) => ({ ...p, showMinimap: !p.showMinimap }))}
            title="Minimapa"
            className={`glass-pill flex h-8 w-8 items-center justify-center rounded-full ${
              appState.showMinimap ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
            }`}
          >
            <MapIcon className="h-4 w-4" />
          </button>
          <div className="glass-pill flex h-8 items-center gap-0.5 rounded-full px-1.5">
            <button
              type="button"
              onClick={() => stepZoom(-0.12)}
              title="Diminuir zoom"
              className="rounded-full p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={resetZoom}
              title="Resetar zoom para 100%"
              className="min-w-[40px] rounded-full px-1 text-center font-mono text-[11px] font-medium text-[var(--foreground)] hover:bg-white/10"
            >
              {Math.round((floor?.camera.zoom ?? 1) * 100)}%
            </button>
            <button
              type="button"
              onClick={() => stepZoom(0.12)}
              title="Aumentar zoom"
              className="rounded-full p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* 3D Floor Overview inside <main> so Sidebar & top chrome remain visible */}
        <FloorOverviewStage />

        {toast && (
          <div className="glass-pill pointer-events-none fixed top-24 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-medium text-white">
            {toast}
          </div>
        )}
      </main>

      <NewTerminalModal />
      <NodeContextMenu />
      <CommandPalette commands={paletteCommands} />
    </div>
  );
};
