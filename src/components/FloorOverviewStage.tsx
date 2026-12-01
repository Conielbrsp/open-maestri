import React, { useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { FileText, Folder, Globe, Layers, Pencil, Plus, Shield, StickyNote, Terminal, Trash2 } from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  defaultsAtom,
  floorOverviewOpenAtom,
  uid
} from '../store/canvasStore';
import type { Floor } from '../types';

export const FloorOverviewStage: React.FC = () => {
  const [open, setOpen] = useAtom(floorOverviewOpenAtom);
  const workspace = useAtomValue(activeWorkspaceAtom);
  const activeFloor = useAtomValue(activeFloorAtom);
  const defaults = useAtomValue(defaultsAtom);
  const setAppState = useSetAtom(appStateAtom);

  // focusedIndex is 0 = Térreo (bottom), 1 = floor 2, 2 = floor 3, etc.
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [editingFloorId, setEditingFloorId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const wheelLockRef = useRef(0);

  useEffect(() => {
    if (!open || !workspace) return;
    const idx = workspace.floors.findIndex((f) => f.id === activeFloor?.id);
    setFocusedIndex(idx >= 0 ? idx : 0);
    setEditingFloorId(null);
  }, [open, workspace, activeFloor?.id]);

  // Keyboard navigation (ArrowUp / ArrowDown / Enter / Escape / F2 / Delete)
  useEffect(() => {
    if (!open || !workspace || editingFloorId) return;
    const maxIdx = workspace.floors.length - 1;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((i) => Math.min(maxIdx, i + 1));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter') {
        const target = workspace.floors[focusedIndex];
        if (target) enterFloor(target.id);
      } else if (e.key === 'F2') {
        e.preventDefault();
        const target = workspace.floors[focusedIndex];
        if (target) {
          setEditingFloorId(target.id);
          setEditingName(target.name);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && focusedIndex > 0) {
        const target = workspace.floors[focusedIndex];
        if (target) deleteFloor(target);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, workspace, focusedIndex, editingFloorId, setOpen]);

  if (!open || !workspace) return null;

  const startRenameFloor = (fl: Floor) => {
    setEditingFloorId(fl.id);
    setEditingName(fl.name);
  };

  const commitRenameFloor = (floorId: string) => {
    const trimmed = editingName.trim();
    if (trimmed) {
      setAppState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((ws) =>
          ws.id === workspace.id
            ? { ...ws, floors: ws.floors.map((f) => (f.id === floorId ? { ...f, name: trimmed } : f)) }
            : ws
        )
      }));
    }
    setEditingFloorId(null);
  };

  const enterFloor = (floorId: string) => {
    setAppState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((ws) =>
        ws.id === workspace.id ? { ...ws, activeFloorId: floorId } : ws
      )
    }));
    setOpen(false);
  };

  const deleteFloor = (fl: Floor) => {
    if (workspace.floors[0]?.id === fl.id) return; // Never delete Térreo
    for (const n of fl.nodes) {
      if (n.content.kind === 'terminal') void window.openMaestri?.pty.kill(n.id);
    }
    setAppState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((ws) => {
        if (ws.id !== workspace.id) return ws;
        const remaining = ws.floors.filter((x) => x.id !== fl.id);
        const nextActive = ws.activeFloorId === fl.id ? (remaining[0]?.id ?? ws.activeFloorId) : ws.activeFloorId;
        return { ...ws, activeFloorId: nextActive, floors: remaining };
      })
    }));
    setFocusedIndex((i) => Math.max(0, Math.min(i, workspace.floors.length - 2)));
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    if (now - wheelLockRef.current < 180) return;
    if (Math.abs(e.deltaY) < 6) return;
    wheelLockRef.current = now;

    const maxIdx = workspace.floors.length - 1;
    if (e.deltaY < 0) {
      // Scroll UP -> go up a floor
      setFocusedIndex((i) => Math.min(maxIdx, i + 1));
    } else {
      // Scroll DOWN -> go down a floor
      setFocusedIndex((i) => Math.max(0, i - 1));
    }
  };

  const createNewFloor = async () => {
    const idx = workspace.floors.length;
    const name = `${idx + 1}`;
    const slug = `andar-${idx + 1}-${Date.now().toString(36)}`;
    const branch = `feat/${slug}`;
    let cwd = workspace.rootDir || defaults.homeDir;

    if (window.openMaestri && workspace.rootDir) {
      const wt = await window.openMaestri.floor.createGitWorktree({
        rootDir: workspace.rootDir,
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
      workspaces: prev.workspaces.map((ws) =>
        ws.id === workspace.id ? { ...ws, floors: [...ws.floors, newFloor] } : ws
      )
    }));
    setFocusedIndex(workspace.floors.length);
  };

  const floors = workspace.floors;
  const floorsTopDown = [...floors].map((fl, origIdx) => ({ fl, origIdx })).reverse();

  return (
    <div
      onWheel={handleWheel}
      onClick={() => setOpen(false)}
      className="absolute inset-0 z-30 flex items-center justify-center overflow-hidden"
      style={{
        background: 'radial-gradient(circle at 50% 55%, rgba(20, 20, 24, 0.92) 0%, rgba(10, 10, 12, 0.98) 75%)'
      }}
    >
      {/* 3D Perspective Elevator Stage */}
      <div
        className="relative flex h-full w-full items-center justify-center"
        style={{ perspective: '1300px', perspectiveOrigin: '50% 42%' }}
      >
        {floors.map((fl, idx) => {
          // delta > 0 means this floor is ABOVE the focused floor; delta < 0 means BELOW
          const delta = idx - focusedIndex;
          const isFocused = delta === 0;
          const absD = Math.abs(delta);

          // Overlapping stacked architectural planes
          const translateY = -delta * 108 + 50;
          const translateZ = -absD * 95;
          const scale = Math.max(0.74, 1 - absD * 0.065);
          const opacity = isFocused ? 1 : Math.max(0.14, 0.42 - (absD - 1) * 0.14);

          // Normalize node bounds onto the 3D slab
          let minX = 0;
          let minY = 0;
          let maxX = 1280;
          let maxY = 760;
          for (const n of fl.nodes) {
            minX = Math.min(minX, n.frame.x - 40);
            minY = Math.min(minY, n.frame.y - 40);
            maxX = Math.max(maxX, n.frame.x + n.frame.width + 60);
            maxY = Math.max(maxY, n.frame.y + n.frame.height + 60);
          }
          const slabW = 860;
          const slabH = 500;
          const nodeScale = Math.min(slabW / Math.max(1, maxX - minX), slabH / Math.max(1, maxY - minY));
          const nodeMap = new Map(fl.nodes.map((n) => [n.id, n]));

          return (
            <div
              key={fl.id}
              onClick={(e) => {
                e.stopPropagation();
                if (isFocused) enterFloor(fl.id);
                else setFocusedIndex(idx);
              }}
              className="absolute cursor-pointer"
              style={{
                width: slabW,
                height: slabH,
                opacity,
                zIndex: isFocused ? 30 : 20 - absD,
                transform: `translateY(${translateY}px) translateZ(${translateZ}px) rotateX(55deg) scale(${scale})`,
                transformStyle: 'preserve-3d',
                transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease',
                borderRadius: 12,
                backgroundColor: isFocused ? '#1c1c1f' : '#19191c',
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.055) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
                boxShadow: isFocused
                  ? '0 36px 90px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.14)'
                  : '0 24px 60px rgba(0,0,0,0.65), 0 0 0 0.5px rgba(255,255,255,0.08)'
              }}
            >
              {/* Subtle Floor Number Watermark */}
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 font-mono text-[10px] tracking-widest text-zinc-500 uppercase">
                {fl.name}
              </div>

              {/* Dashed Ropes on the 3D Plane */}
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                {fl.connections.map((c) => {
                  const a = nodeMap.get(c.fromNodeId);
                  const b = nodeMap.get(c.toNodeId);
                  if (!a || !b) return null;
                  const x1 = (a.frame.x + a.frame.width / 2 - minX) * nodeScale;
                  const y1 = (a.frame.y + a.frame.height / 2 - minY) * nodeScale;
                  const x2 = (b.frame.x + b.frame.width / 2 - minX) * nodeScale;
                  const y2 = (b.frame.y + b.frame.height / 2 - minY) * nodeScale;
                  const midX = (x1 + x2) / 2;
                  const midY = Math.max(y1, y2) + 45;
                  return (
                    <path
                      key={c.id}
                      d={`M ${x1} ${y1} Q ${midX} ${midY} ${x2} ${y2}`}
                      fill="none"
                      stroke="rgba(228, 228, 231, 0.4)"
                      strokeWidth={1.4}
                      strokeDasharray="5 4"
                    />
                  );
                })}
              </svg>

              {/* Miniature Node Cards */}
              {fl.nodes.map((n) => {
                const isNote = n.content.kind === 'stickyNote';
                const isText = n.content.kind === 'textBlock';
                const isTerm = n.content.kind === 'terminal';
                return (
                  <div
                    key={n.id}
                    className="absolute flex flex-col overflow-hidden rounded-lg border border-white/12 px-2.5 py-1.5 text-[10px] shadow-xl"
                    style={{
                      left: (n.frame.x - minX) * nodeScale,
                      top: (n.frame.y - minY) * nodeScale,
                      width: Math.max(54, n.frame.width * nodeScale),
                      height: Math.max(36, n.frame.height * nodeScale),
                      backgroundColor: isNote ? '#EFE5A8' : isText ? 'transparent' : isTerm ? '#141418' : '#242429',
                      color: isNote ? '#2c2510' : '#e4e4e7'
                    }}
                  >
                    <div className="flex items-center gap-1 truncate font-semibold opacity-90">
                      {n.content.kind === 'terminal' && <Terminal className="h-2.5 w-2.5 shrink-0 text-blue-400" />}
                      {n.content.kind === 'portal' && <Globe className="h-2.5 w-2.5 shrink-0 text-sky-400" />}
                      {n.content.kind === 'stickyNote' && <StickyNote className="h-2.5 w-2.5 shrink-0" />}
                      {n.content.kind === 'fileTree' && <Folder className="h-2.5 w-2.5 shrink-0 text-amber-400" />}
                      {n.content.kind === 'file' && <FileText className="h-2.5 w-2.5 shrink-0" />}
                      <span className="truncate">{n.content.name}</span>
                    </div>
                    {isNote && n.content.kind === 'stickyNote' && (
                      <div className="mt-1 line-clamp-4 font-mono text-[8.5px] leading-tight opacity-75">
                        {n.content.markdown}
                      </div>
                    )}
                    {isTerm && (
                      <div className="mt-1 space-y-0.5 font-mono text-[8px] opacity-65">
                        <div className="text-emerald-400">$ {n.content.kind === 'terminal' ? n.content.command || 'shell' : ''}</div>
                        <div className="truncate text-zinc-400">{n.content.kind === 'terminal' ? n.content.role : ''}</div>
                      </div>
                    )}
                  </div>
                );
              })}

              {fl.nodes.length === 0 && (
                <div className="flex h-full items-center justify-center text-xs text-zinc-600">
                  Andar vazio — clique para entrar
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom-Right Floating Floor Stack Pills (+ Novo Andar, 3, 2, Térreo) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-6 bottom-16 z-40 flex flex-col items-end gap-1.5"
      >
        <button
          type="button"
          onClick={createNewFloor}
          className="flex items-center gap-1.5 rounded-full border border-dashed border-[#0a84ff]/75 bg-[#0a84ff]/10 px-3.5 py-1 text-[11.5px] font-medium text-[#3b9eff] transition hover:bg-[#0a84ff]/20"
        >
          <Plus className="h-3.5 w-3.5" /> Novo Andar
        </button>

        {floorsTopDown.map(({ fl, origIdx }) => {
          const isFocused = origIdx === focusedIndex;
          const isGround = origIdx === 0;
          const isEditing = editingFloorId === fl.id;
          return (
            <div key={fl.id} className="group flex items-center gap-1.5">
              {!isEditing && (
                <>
                  {!isGround && (
                    <button
                      type="button"
                      onClick={() => deleteFloor(fl)}
                      title={`Excluir andar ${fl.name}`}
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-[#26262a] text-zinc-400 opacity-0 ring-1 ring-white/10 transition group-hover:opacity-100 hover:bg-rose-500/20 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startRenameFloor(fl)}
                    title={`Renomear andar ${fl.name}`}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-[#26262a] text-zinc-400 opacity-0 ring-1 ring-white/10 transition group-hover:opacity-100 hover:bg-white/15 hover:text-white"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </>
              )}
              {isEditing ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1.5 rounded-full bg-[#26262a] px-3 py-1 ring-1 ring-[#0a84ff]"
                >
                  {isGround && <Shield className="h-3 w-3 text-[#3b9eff]" />}
                  <input
                    autoFocus
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={() => commitRenameFloor(fl.id)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') commitRenameFloor(fl.id);
                      if (e.key === 'Escape') setEditingFloorId(null);
                    }}
                    className="w-24 bg-transparent text-xs font-semibold text-white outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (isFocused) enterFloor(fl.id);
                    else setFocusedIndex(origIdx);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startRenameFloor(fl);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-full text-xs font-semibold shadow-lg transition ${
                    isFocused
                      ? 'bg-[#0a84ff] px-3.5 py-1 text-white'
                      : isGround
                        ? 'bg-[#26262a] px-3.5 py-1 text-zinc-200 ring-1 ring-white/12 hover:bg-[#323237]'
                        : 'h-7 min-w-[28px] bg-[#26262a] px-2.5 text-zinc-200 ring-1 ring-white/12 hover:bg-[#323237]'
                  }`}
                >
                  {isGround && <Shield className="h-3 w-3" />}
                  {!isGround && isFocused && <Layers className="h-3 w-3" />}
                  <span>{fl.name}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
