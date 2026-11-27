import React from 'react';
import { useAtom, useAtomValue } from 'jotai';
import {
  FolderKanban,
  GitBranch,
  Layers,
  PanelLeftClose,
  Plus,
  Terminal
} from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  defaultsAtom,
  sidebarOpenAtom,
  uid
} from '../store/canvasStore';
import type { FloorStatusState } from '../types';

const STATUS_DOT: Record<FloorStatusState, string> = {
  idle: 'bg-zinc-400',
  working: 'bg-blue-400 animate-pulse',
  blocked: 'bg-amber-400',
  review: 'bg-sky-400',
  done: 'bg-emerald-400'
};

export const Sidebar: React.FC = () => {
  const [appState, setAppState] = useAtom(appStateAtom);
  const activeWs = useAtomValue(activeWorkspaceAtom);
  const activeFloor = useAtomValue(activeFloorAtom);
  const defaults = useAtomValue(defaultsAtom);
  const [isOpen, setIsOpen] = useAtom(sidebarOpenAtom);

  if (!isOpen || !activeWs) return null;

  const createWorkspace = async () => {
    const picked = (await window.openMaestri?.dialog.pickDirectory()) || defaults.homeDir;
    const name = picked.split(/[\\/]/).filter(Boolean).pop() || `Workspace ${appState.workspaces.length + 1}`;
    const wsId = uid('ws');
    const flId = uid('fl');
    setAppState((prev) => ({
      ...prev,
      activeWorkspaceId: wsId,
      workspaces: [
        ...prev.workspaces,
        {
          id: wsId,
          name,
          rootDir: picked,
          activeFloorId: flId,
          floors: [
            {
              id: flId,
              name: 'Ground',
              branch: 'main',
              cwd: picked,
              statusState: 'idle',
              statusText: '',
              nodes: [],
              connections: [],
              drawings: [],
              camera: { x: -60, y: -40, zoom: 1 }
            }
          ]
        }
      ]
    }));
  };

  const createFloor = async () => {
    const idx = activeWs.floors.length;
    const name = `Floor ${idx}`;
    const slug = `floor-${idx}-${Date.now().toString(36)}`;
    const branch = `feat/${slug}`;
    let cwd = activeWs.rootDir || defaults.homeDir;

    if (window.openMaestri && activeWs.rootDir) {
      const wt = await window.openMaestri.floor.createGitWorktree({
        rootDir: activeWs.rootDir,
        branchName: branch,
        floorSlug: slug
      });
      if (wt.ok && wt.path) cwd = wt.path;
    }

    const flId = uid('fl');
    setAppState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((ws) =>
        ws.id === activeWs.id
          ? {
              ...ws,
              activeFloorId: flId,
              floors: [
                ...ws.floors,
                {
                  id: flId,
                  name,
                  branch,
                  cwd,
                  statusState: 'working',
                  statusText: 'Isolated floor',
                  nodes: [],
                  connections: [],
                  drawings: [],
                  camera: { x: -60, y: -40, zoom: 1 }
                }
              ]
            }
          : ws
      )
    }));
  };

  return (
    <aside
      className="z-30 flex h-full w-60 shrink-0 flex-col backdrop-blur-2xl"
      style={{
        background: 'var(--sidebar-bg)',
        borderRight: '0.5px solid var(--border)'
      }}
    >
      {/* Top Drag Strip */}
      <div className="app-drag flex h-10 items-center justify-between px-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
          <span className="text-xs font-semibold tracking-tight text-[var(--foreground)]">OpenMaestri</span>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          title="Collapse Sidebar"
          className="app-no-drag rounded-lg p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Workspaces */}
      <div className="flex items-center justify-between px-3 pt-2 pb-1">
        <span className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wider text-[var(--muted)] uppercase">
          <FolderKanban className="h-3 w-3" /> Workspaces
        </span>
        <button
          type="button"
          onClick={createWorkspace}
          title="New Workspace"
          className="rounded-md p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-0.5 px-2 pb-3">
        {appState.workspaces.map((ws) => {
          const active = ws.id === activeWs.id;
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => setAppState((prev) => ({ ...prev, activeWorkspaceId: ws.id }))}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                active
                  ? 'bg-white/12 font-semibold text-[var(--foreground)]'
                  : 'text-[var(--muted)] hover:bg-white/6 hover:text-[var(--foreground)]'
              }`}
            >
              <span className="truncate">{ws.name}</span>
              <span className="text-[10px] opacity-60">{ws.floors.length}F</span>
            </button>
          );
        })}
      </div>

      {/* Floors */}
      <div
        className="flex items-center justify-between px-3 pt-3 pb-1"
        style={{ borderTop: '0.5px solid var(--border)' }}
      >
        <span className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wider text-[var(--muted)] uppercase">
          <Layers className="h-3 w-3" /> Floors
        </span>
        <button
          type="button"
          onClick={createFloor}
          title="New Floor (git worktree)"
          className="rounded-md p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-2">
        {activeWs.floors.map((fl) => {
          const active = fl.id === activeFloor?.id;
          const termCount = fl.nodes.filter((n) => n.content.kind === 'terminal').length;
          return (
            <button
              key={fl.id}
              type="button"
              onClick={() =>
                setAppState((prev) => ({
                  ...prev,
                  workspaces: prev.workspaces.map((w) =>
                    w.id === activeWs.id ? { ...w, activeFloorId: fl.id } : w
                  )
                }))
              }
              className={`flex w-full flex-col gap-0.5 rounded-xl px-2.5 py-2 text-left transition ${
                active
                  ? 'bg-white/12 text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted)] hover:bg-white/6'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate text-xs font-medium text-[var(--foreground)]">
                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[fl.statusState]}`} />
                  {fl.name}
                </span>
                <span className="flex items-center gap-0.5 text-[10px] opacity-65">
                  <Terminal className="h-2.5 w-2.5" /> {termCount}
                </span>
              </div>
              <div className="flex items-center gap-1 truncate text-[10px] opacity-65">
                <GitBranch className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{fl.branch}</span>
              </div>
              {fl.statusText && <div className="truncate text-[10px] opacity-55">{fl.statusText}</div>}
            </button>
          );
        })}
      </div>

      <div
        className="px-3 py-2 text-[10px] text-[var(--muted)]"
        style={{ borderTop: '0.5px solid var(--border)' }}
      >
        <div className="flex items-center justify-between">
          <span>IPC :{defaults.ipcPort || '—'}</span>
          <kbd className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[9.5px]">Ctrl+K</kbd>
        </div>
      </div>
    </aside>
  );
};
