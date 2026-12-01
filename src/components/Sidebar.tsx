import React, { useEffect, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import {
  CircleDashed,
  Info,
  Layers,
  ListChecks,
  Monitor,
  Pencil,
  Plus,
  Search,
  Terminal,
  Trash2,
  X,
  ZapOff
} from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  defaultsAtom,
  sidebarOpenAtom,
  uid
} from '../store/canvasStore';
import type { Floor, FloorStatusState } from '../types';

const WS_COLORS = ['#0a84ff', '#a855f7', '#10b981', '#f59e0b', '#ec4899'];

const STATUS_OPTIONS: { value: FloorStatusState; label: string; dot: string }[] = [
  { value: 'idle', label: 'Ocioso', dot: 'bg-zinc-400' },
  { value: 'working', label: 'Trabalhando', dot: 'bg-sky-400' },
  { value: 'review', label: 'Em revisão', dot: 'bg-violet-400' },
  { value: 'blocked', label: 'Bloqueado', dot: 'bg-amber-400' },
  { value: 'done', label: 'Concluído', dot: 'bg-emerald-400' }
];

interface FloorMenuState {
  x: number;
  y: number;
  wsId: string;
  floorId: string;
  isGround: boolean;
}

export const Sidebar: React.FC = () => {
  const [appState, setAppState] = useAtom(appStateAtom);
  const activeWs = useAtomValue(activeWorkspaceAtom);
  const activeFloor = useAtomValue(activeFloorAtom);
  const defaults = useAtomValue(defaultsAtom);
  const isOpen = useAtomValue(sidebarOpenAtom);
  const [filter, setFilter] = useState('');
  const [editingFloorId, setEditingFloorId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [floorMenu, setFloorMenu] = useState<FloorMenuState | null>(null);
  const [statusModal, setStatusModal] = useState<{ wsId: string; floor: Floor } | null>(null);
  const [statusDraftState, setStatusDraftState] = useState<FloorStatusState>('idle');
  const [statusDraftText, setStatusDraftText] = useState('');
  const [infoModal, setInfoModal] = useState<{ wsName: string; floor: Floor } | null>(null);

  useEffect(() => {
    if (!floorMenu) return;
    const close = () => setFloorMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFloorMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [floorMenu]);

  if (!isOpen || !activeWs) return null;

  const startRenameFloor = (fl: Floor) => {
    setEditingFloorId(fl.id);
    setEditingName(fl.name);
  };

  const commitRenameFloor = (wsId: string, floorId: string) => {
    const trimmed = editingName.trim();
    if (trimmed) {
      setAppState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((w) =>
          w.id === wsId
            ? { ...w, floors: w.floors.map((f) => (f.id === floorId ? { ...f, name: trimmed } : f)) }
            : w
        )
      }));
    }
    setEditingFloorId(null);
  };

  const deleteFloorById = (wsId: string, fl: Floor) => {
    for (const n of fl.nodes) {
      if (n.content.kind === 'terminal') void window.openMaestri?.pty.kill(n.id);
    }
    setAppState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((w) => {
        if (w.id !== wsId) return w;
        if (w.floors[0]?.id === fl.id) return w;
        const remaining = w.floors.filter((x) => x.id !== fl.id);
        const nextActive =
          w.activeFloorId === fl.id ? (remaining[0]?.id ?? w.activeFloorId) : w.activeFloorId;
        return { ...w, activeFloorId: nextActive, floors: remaining };
      })
    }));
  };

  const unloadFloor = (wsId: string, fl: Floor) => {
    for (const n of fl.nodes) {
      if (n.content.kind === 'terminal') void window.openMaestri?.pty.kill(n.id);
    }
    setAppState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((w) =>
        w.id === wsId
          ? {
              ...w,
              floors: w.floors.map((f) =>
                f.id === fl.id ? { ...f, statusState: 'idle', statusText: 'Descarregado' } : f
              )
            }
          : w
      )
    }));
  };

  const createFloorInWorkspace = async (wsId: string) => {
    const ws = appState.workspaces.find((w) => w.id === wsId);
    if (!ws) return;
    const idx = ws.floors.length;
    const name = `${idx + 1}`;
    const slug = `andar-${idx + 1}-${Date.now().toString(36)}`;
    const branch = `feat/${slug}`;
    let cwd = ws.rootDir || defaults.homeDir;

    if (window.openMaestri && ws.rootDir) {
      const wt = await window.openMaestri.floor.createGitWorktree({
        rootDir: ws.rootDir,
        branchName: branch,
        floorSlug: slug
      });
      if (wt.ok && wt.path) cwd = wt.path;
    }

    const flId = uid('fl');
    const newFloor: Floor = {
      id: flId,
      name,
      branch,
      cwd,
      statusState: 'working',
      statusText: 'Novo andar isolado',
      nodes: [],
      connections: [],
      drawings: [],
      camera: { x: -60, y: -40, zoom: 1 }
    };

    setAppState((prev) => ({
      ...prev,
      activeWorkspaceId: wsId,
      workspaces: prev.workspaces.map((w) =>
        w.id === wsId ? { ...w, activeFloorId: flId, floors: [...w.floors, newFloor] } : w
      )
    }));
  };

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
                onContextMenu={(e) => {
                  if (ws.floors.length === 1 && ws.floors[0]) {
                    e.preventDefault();
                    e.stopPropagation();
                    setFloorMenu({
                      x: Math.min(e.clientX, window.innerWidth - 220),
                      y: Math.min(e.clientY, window.innerHeight - 250),
                      wsId: ws.id,
                      floorId: ws.floors[0].id,
                      isGround: true
                    });
                  }
                }}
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
                    const isEditing = editingFloorId === fl.id;
                    const statusDot =
                      fl.statusState === 'working'
                        ? 'bg-sky-400'
                        : fl.statusState === 'review'
                          ? 'bg-violet-400'
                          : fl.statusState === 'blocked'
                            ? 'bg-amber-400'
                            : fl.statusState === 'done'
                              ? 'bg-emerald-400'
                              : '';

                    return (
                      <div
                        key={fl.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setFloorMenu({
                            x: Math.min(e.clientX, window.innerWidth - 220),
                            y: Math.min(e.clientY, window.innerHeight - 250),
                            wsId: ws.id,
                            floorId: fl.id,
                            isGround
                          });
                        }}
                        className={`group relative flex w-full items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition ${
                          isActiveFloor
                            ? 'bg-white/[0.11] font-semibold text-[var(--foreground)]'
                            : 'text-[var(--foreground)]/80 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div
                          onClick={() => {
                            if (isEditing) return;
                            setAppState((prev) => ({
                              ...prev,
                              activeWorkspaceId: ws.id,
                              workspaces: prev.workspaces.map((w) =>
                                w.id === ws.id ? { ...w, activeFloorId: fl.id } : w
                              )
                            }));
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            startRenameFloor(fl);
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                        >
                          <span className="relative z-10 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--surface)]">
                            {isGround ? (
                              <Layers className="h-3.5 w-3.5 text-zinc-300" />
                            ) : (
                              <CircleDashed className="h-3.5 w-3.5 text-zinc-400" />
                            )}
                          </span>
                          {isEditing ? (
                            <input
                              autoFocus
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onFocus={(e) => e.currentTarget.select()}
                              onClick={(e) => e.stopPropagation()}
                              onBlur={() => commitRenameFloor(ws.id, fl.id)}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === 'Enter') commitRenameFloor(ws.id, fl.id);
                                if (e.key === 'Escape') setEditingFloorId(null);
                              }}
                              className="min-w-0 flex-1 rounded bg-white/10 px-1.5 py-0.5 text-[12.5px] text-[var(--foreground)] outline-none ring-1 ring-[#0a84ff]"
                            />
                          ) : (
                            <span className="truncate">{fl.name}</span>
                          )}
                          {!isEditing && statusDot && (
                            <span
                              title={fl.statusText || fl.statusState}
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot}`}
                            />
                          )}
                        </div>
                        {!isEditing && (
                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startRenameFloor(fl);
                              }}
                              title={`Renomear andar ${fl.name}`}
                              className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-[var(--foreground)]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            {!isGround && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteFloorById(ws.id, fl);
                                }}
                                title={`Excluir andar ${fl.name}`}
                                className="rounded p-1 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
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

      {/* Floor Right-Click Context Menu */}
      {floorMenu && (() => {
        const targetWs = appState.workspaces.find((w) => w.id === floorMenu.wsId);
        const targetFl = targetWs?.floors.find((f) => f.id === floorMenu.floorId);
        if (!targetWs || !targetFl) return null;
        return (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: floorMenu.x, top: floorMenu.y }}
            className="fixed z-50 w-52 overflow-hidden rounded-xl border border-white/12 bg-[#252528]/95 py-1 text-[12.5px] text-zinc-100 shadow-2xl backdrop-blur-2xl"
          >
            <button
              type="button"
              onClick={() => {
                setStatusDraftState(targetFl.statusState);
                setStatusDraftText(targetFl.statusText || '');
                setStatusModal({ wsId: targetWs.id, floor: targetFl });
                setFloorMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
            >
              <ListChecks className="h-3.5 w-3.5 text-zinc-400" />
              <span>Definir Status...</span>
            </button>

            <div className="my-1 h-px bg-white/10" />

            <button
              type="button"
              onClick={() => {
                startRenameFloor(targetFl);
                setFloorMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
            >
              <Pencil className="h-3.5 w-3.5 text-zinc-400" />
              <span>Renomear</span>
            </button>

            <button
              type="button"
              onClick={() => {
                unloadFloor(targetWs.id, targetFl);
                setFloorMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
            >
              <ZapOff className="h-3.5 w-3.5 text-zinc-400" />
              <span>Descarregar</span>
            </button>

            <div className="my-1 h-px bg-white/10" />

            <button
              type="button"
              onClick={() => {
                setInfoModal({ wsName: targetWs.name, floor: targetFl });
                setFloorMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
            >
              <Info className="h-3.5 w-3.5 text-zinc-400" />
              <span>Informações do Andar</span>
            </button>

            <div className="my-1 h-px bg-white/10" />

            <button
              type="button"
              disabled={floorMenu.isGround}
              onClick={() => {
                if (!floorMenu.isGround) deleteFloorById(targetWs.id, targetFl);
                setFloorMenu(null);
              }}
              title={floorMenu.isGround ? 'O Térreo não pode ser excluído' : 'Excluir andar'}
              className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left ${
                floorMenu.isGround
                  ? 'cursor-not-allowed text-zinc-500 opacity-50'
                  : 'text-zinc-100 hover:bg-rose-500/20 hover:text-rose-300'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5 text-zinc-400" />
              <span>Excluir Andar</span>
            </button>

            <div className="my-1 h-px bg-white/10" />

            <button
              type="button"
              onClick={() => {
                void createFloorInWorkspace(targetWs.id);
                setFloorMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
            >
              <Layers className="h-3.5 w-3.5 text-zinc-400" />
              <span>Novo Andar</span>
            </button>
          </div>
        );
      })()}

      {/* Definir Status Modal */}
      {statusModal && (
        <div
          onClick={() => setStatusModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-80 rounded-2xl border border-white/12 bg-[#1f1f23] p-4 text-xs text-zinc-100 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-semibold">Status — {statusModal.floor.name}</span>
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-1.5">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusDraftState(opt.value)}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition ${
                    statusDraftState === opt.value
                      ? 'bg-[#0a84ff]/20 text-white ring-1 ring-[#0a84ff]'
                      : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.09]'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${opt.dot}`} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
            <input
              value={statusDraftText}
              onChange={(e) => setStatusDraftText(e.target.value)}
              placeholder="Mensagem de status (opcional)"
              className="mb-3 w-full rounded-lg bg-white/[0.07] px-2.5 py-1.5 text-xs text-zinc-100 outline-none ring-1 ring-white/10 focus:ring-[#0a84ff]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="rounded-lg px-3 py-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setAppState((prev) => ({
                    ...prev,
                    workspaces: prev.workspaces.map((w) =>
                      w.id === statusModal.wsId
                        ? {
                            ...w,
                            floors: w.floors.map((f) =>
                              f.id === statusModal.floor.id
                                ? { ...f, statusState: statusDraftState, statusText: statusDraftText.trim() }
                                : f
                            )
                          }
                        : w
                    )
                  }));
                  setStatusModal(null);
                }}
                className="rounded-lg bg-[#0a84ff] px-3 py-1.5 font-medium text-white hover:bg-[#1e90ff]"
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Informações do Andar Modal */}
      {infoModal && (
        <div
          onClick={() => setInfoModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-96 rounded-2xl border border-white/12 bg-[#1f1f23] p-4 text-xs text-zinc-100 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-semibold">Informações do Andar</span>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2 text-[12px]">
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">Espaço</span>
                <span className="truncate font-medium">{infoModal.wsName}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">Andar</span>
                <span className="truncate font-medium">{infoModal.floor.name}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">Branch</span>
                <span className="truncate font-mono text-sky-400">{infoModal.floor.branch || '—'}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">Diretório</span>
                <span className="truncate font-mono text-zinc-300" title={infoModal.floor.cwd}>
                  {infoModal.floor.cwd || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">Status</span>
                <span className="truncate">
                  {STATUS_OPTIONS.find((o) => o.value === infoModal.floor.statusState)?.label ?? infoModal.floor.statusState}
                  {infoModal.floor.statusText ? ` — ${infoModal.floor.statusText}` : ''}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">Itens no canvas</span>
                <span className="font-mono">
                  {infoModal.floor.nodes.length} nós ({infoModal.floor.nodes.filter((n) => n.content.kind === 'terminal').length} terminais, {infoModal.floor.connections.length} conexões)
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
