import React, { useEffect } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { GitBranch, Globe, Layers, Plus, Shield, StickyNote, Terminal } from 'lucide-react';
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open || !workspace) return null;

  const selectFloor = (floorId: string) => {
    setAppState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((ws) =>
        ws.id === workspace.id ? { ...ws, activeFloorId: floorId } : ws
      )
    }));
    setOpen(false);
  };

  const createNewFloor = async () => {
    const idx = workspace.floors.length;
    const name = `Andar ${idx}`;
    const slug = `andar-${idx}-${Date.now().toString(36)}`;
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
        ws.id === workspace.id
          ? { ...ws, activeFloorId: flId, floors: [...ws.floors, newFloor] }
          : ws
      )
    }));
  };

  // Display top floors above ground floor in 3D stack
  const floorsTopDown = [...workspace.floors].reverse();

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-40 flex items-center justify-center overflow-hidden"
      style={{ background: 'rgba(10, 10, 12, 0.94)' }}
    >
      {/* 3D Perspective Stage */}
      <div
        className="relative flex flex-col items-center justify-center gap-6"
        style={{ perspective: '1400px' }}
      >
        {floorsTopDown.map((fl) => {
          const isCurrent = fl.id === activeFloor?.id;
          // Normalize node positions into the miniature 3D slab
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
          const slabW = 720;
          const slabH = 420;
          const scale = Math.min(slabW / Math.max(1, maxX - minX), slabH / Math.max(1, maxY - minY));

          return (
            <div
              key={fl.id}
              onClick={(e) => {
                e.stopPropagation();
                selectFloor(fl.id);
              }}
              className="group relative cursor-pointer transition-all duration-300 hover:scale-[1.02]"
              style={{
                width: slabW,
                height: slabH,
                transform: 'rotateX(54deg)',
                transformStyle: 'preserve-3d',
                borderRadius: 14,
                backgroundColor: '#1d1d20',
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.055) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
                boxShadow: isCurrent
                  ? '0 30px 70px rgba(0,0,0,0.75), 0 0 0 1.5px rgba(10,132,255,0.75)'
                  : '0 26px 60px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.1)'
              }}
            >
              {/* Miniature Node Cards on the 3D Floor Plane */}
              {fl.nodes.map((n) => {
                const bg =
                  n.content.kind === 'stickyNote'
                    ? '#FFE27A'
                    : n.content.kind === 'textBlock'
                      ? 'transparent'
                      : '#2a2a2f';
                return (
                  <div
                    key={n.id}
                    className="absolute flex flex-col overflow-hidden rounded-md border border-white/12 px-2 py-1 text-[10px] shadow-md"
                    style={{
                      left: (n.frame.x - minX) * scale,
                      top: (n.frame.y - minY) * scale,
                      width: Math.max(48, n.frame.width * scale),
                      height: Math.max(32, n.frame.height * scale),
                      backgroundColor: bg,
                      color: n.content.kind === 'stickyNote' ? '#2c2510' : '#d4d4d8'
                    }}
                  >
                    <div className="flex items-center gap-1 truncate font-medium opacity-85">
                      {n.content.kind === 'terminal' && <Terminal className="h-2.5 w-2.5 shrink-0" />}
                      {n.content.kind === 'portal' && <Globe className="h-2.5 w-2.5 shrink-0" />}
                      {n.content.kind === 'stickyNote' && <StickyNote className="h-2.5 w-2.5 shrink-0" />}
                      <span className="truncate">{n.content.name}</span>
                    </div>
                  </div>
                );
              })}

              {fl.nodes.length === 0 && (
                <div className="flex h-full items-center justify-center text-sm text-zinc-500">
                  Andar vazio — clique para entrar
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom-Right Floating Floor Stack Pills (+ Novo Andar & Térreo) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="fixed right-6 bottom-16 z-50 flex flex-col items-end gap-2"
      >
        <button
          type="button"
          onClick={createNewFloor}
          className="flex items-center gap-1.5 rounded-full border border-dashed border-[#0a84ff]/70 bg-[#0a84ff]/10 px-4 py-1.5 text-xs font-medium text-[#3b9eff] transition hover:bg-[#0a84ff]/20"
        >
          <Plus className="h-3.5 w-3.5" /> Novo Andar
        </button>

        {floorsTopDown.map((fl, idx) => {
          const isCurrent = fl.id === activeFloor?.id;
          const isGround = idx === floorsTopDown.length - 1;
          return (
            <button
              key={fl.id}
              type="button"
              onClick={() => selectFloor(fl.id)}
              className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold shadow-lg transition ${
                isCurrent
                  ? 'bg-[#0a84ff] text-white'
                  : 'bg-[#26262a] text-zinc-200 ring-1 ring-white/12 hover:bg-[#323237]'
              }`}
            >
              {isGround ? <Shield className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
              <span>{fl.name}</span>
              <span className="flex items-center gap-0.5 text-[10px] opacity-75">
                <GitBranch className="h-2.5 w-2.5" /> {fl.branch}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
