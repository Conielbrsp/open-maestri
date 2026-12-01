import React, { useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { CircleDashed, Layers, Monitor, Plus, Search, Terminal, Trash2 } from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  defaultsAtom,
  sidebarOpenAtom,
  uid
} from '../store/canvasStore';

const WS_COLORS = ['#0a84ff', '#a855f7', '#10b981', '#f59e0b', '#ec4899'];

export const Sidebar: React.FC = () => {
  const [appState, setAppState] = useAtom(appStateAtom);
  const activeWs = useAtomValue(activeWorkspaceAtom);
  const activeFloor = useAtomValue(activeFloorAtom);
  const defaults = useAtomValue(defaultsAtom);
  const isOpen = useAtomValue(sidebarOpenAtom);
  const [filter, setFilter] = useState('');

  if (!isOpen || !activeWs) return null;

  const createWorkspace = async () => {
    const picked = (await window.openMaestri?.dialog.pickDirectory()) || defaults.homeDir;
    const name = picked.split(/[\\/]/).filter(Boolean).pop() || `Espaço ${appState.workspaces.length + 1}`;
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
          color: WS_COLORS[prev.workspaces.length % WS_COLORS.length],
          activeFloorId: flId,
          floors: [
            {
              id: flId,
              name: 'Térreo',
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

  const q = filter.trim().toLowerCase();
  const visibleWorkspaces = appState.workspaces.filter(
    (ws) =>
      !q ||
      ws.name.toLowerCase().includes(q) ||
      ws.floors.some((fl) => fl.name.toLowerCase().includes(q))
  );

  return (
    <aside
      className="z-30 flex h-full w-64 shrink-0 flex-col backdrop-blur-2xl"
      style={{
        background: 'var(--sidebar-bg)',
        borderRight: '0.5px solid var(--border)'
      }}
    >
      {/* Top Filter Pill + Add Workspace */}
      <div className="app-drag flex items-center gap-2 px-3 pt-3 pb-3">
        <div className="app-no-drag flex flex-1 items-center gap-2 rounded-full bg-white/[0.07] px-3 py-1.5 text-xs text-[var(--foreground)] ring-1 ring-white/[0.06] focus-within:ring-[#0a84ff]/60">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filtrar"
            className="min-w-0 flex-1 bg-transparent text-xs text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
          />
        </div>
        <button
          type="button"
          onClick={createWorkspace}
          title="Novo Espaço de Trabalho"
          className="app-no-drag flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Section Title */}
      <div className="px-3.5 pb-1.5 text-[10.5px] font-bold tracking-wider text-[var(--muted)] uppercase">
        ESPAÇOS DE TRABALHO
      </div>

      {/* Workspaces & Nested Vertical Floor Tree */}
      <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {visibleWorkspaces.map((ws, wsIdx) => {
          const isCurrentWs = ws.id === activeWs.id;
          const wsColor = ws.color || WS_COLORS[wsIdx % WS_COLORS.length];
          const totalTerms = ws.floors.reduce(
            (sum, fl) => sum + fl.nodes.filter((n) => n.content.kind === 'terminal').length,
            0
          );
          const floorsTopDown = [...ws.floors].reverse();
          const showFloorTree = isCurrentWs || ws.floors.length > 1;

          return (
            <div key={ws.id} className="space-y-0.5">
              {/* Workspace Row */}
              <button
                type="button"
                onClick={() => setAppState((prev) => ({ ...prev, activeWorkspaceId: ws.id }))}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition ${
                  isCurrentWs && ws.floors.length === 1
                    ? 'bg-white/[0.11] font-semibold text-[var(--foreground)]'
                    : isCurrentWs
                      ? 'font-semibold text-[var(--foreground)] hover:bg-white/[0.06]'
                      : 'text-[var(--foreground)]/85 hover:bg-white/[0.06]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {wsIdx % 2 === 0 ? (
                    <Terminal className="h-4 w-4 shrink-0" style={{ color: wsColor }} />
                  ) : (
                    <Monitor className="h-4 w-4 shrink-0" style={{ color: wsColor }} />
                  )}
                  <span className="truncate">{ws.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--muted)]">
                  {ws.floors.length > 1 && <Layers className="h-3.5 w-3.5 opacity-80" />}
                  {totalTerms > 0 && (
                    <span className="flex items-center gap-0.5 font-mono">
                      <Terminal className="h-3 w-3 opacity-75" />
                      {totalTerms}
                    </span>
                  )}
                </span>
              </button>

              {/* Nested Vertical Floor Tree (exact Maestri hierarchy) */}
              {showFloorTree && ws.floors.length > 1 && (
                <div className="relative space-y-0.5 pl-4">
                  {/* Vertical connecting line */}
                  <div
                    className="pointer-events-none absolute top-3 bottom-3 left-[25px] w-px"
                    style={{ background: 'rgba(255, 255, 255, 0.14)' }}
                  />
                  {floorsTopDown.map((fl, fIdx) => {
                    const isGround = fIdx === floorsTopDown.length - 1;
                    const isActiveFloor = isCurrentWs && fl.id === activeFloor?.id;
                    const deleteFloor = (e: React.MouseEvent) => {
                      e.stopPropagation();
                      for (const n of fl.nodes) {
                        if (n.content.kind === 'terminal') void window.openMaestri?.pty.kill(n.id);
                      }
                      setAppState((prev) => ({
                        ...prev,
                        workspaces: prev.workspaces.map((w) => {
                          if (w.id !== ws.id) return w;
                          const remaining = w.floors.filter((x) => x.id !== fl.id);
                          const nextActive =
                            w.activeFloorId === fl.id ? (remaining[0]?.id ?? w.activeFloorId) : w.activeFloorId;
                          return { ...w, activeFloorId: nextActive, floors: remaining };
                        })
                      }));
                    };
                    return (
                      <div
                        key={fl.id}
                        className={`group relative flex w-full items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition ${
                          isActiveFloor
                            ? 'bg-white/[0.11] font-semibold text-[var(--foreground)]'
                            : 'text-[var(--foreground)]/80 hover:bg-white/[0.06]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setAppState((prev) => ({
                              ...prev,
                              activeWorkspaceId: ws.id,
                              workspaces: prev.workspaces.map((w) =>
                                w.id === ws.id ? { ...w, activeFloorId: fl.id } : w
                              )
                            }))
                          }
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span className="relative z-10 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--surface)]">
                            {isGround ? (
                              <Layers className="h-3.5 w-3.5 text-zinc-300" />
                            ) : (
                              <CircleDashed className="h-3.5 w-3.5 text-zinc-400" />
                            )}
                          </span>
                          <span className="truncate">{fl.name}</span>
                        </button>
                        {!isGround && (
                          <button
                            type="button"
                            onClick={deleteFloor}
                            title={`Excluir andar ${fl.name}`}
                            className="rounded p-1 text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-500/20 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer IPC Status */}
      <div
        className="flex items-center justify-between px-3.5 py-2 text-[10px] text-[var(--muted)]"
        style={{ borderTop: '0.5px solid var(--border)' }}
      >
        <span>IPC :{defaults.ipcPort || '—'}</span>
        <kbd className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[9.5px]">Ctrl+K</kbd>
      </div>
    </aside>
  );
};
