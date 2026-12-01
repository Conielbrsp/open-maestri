import React, { useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { Maximize2, Palette, Trash2 } from 'lucide-react';
import { appStateAtom, BAND_COLORS, fitBandToMembers, nodesInsideBand, updateActiveFloor } from '../store/canvasStore';
import type { Band, CanvasNode } from '../types';

interface Props {
  band: Band;
  nodes: CanvasNode[];
  zoom: number;
}

/**
 * Band: a titled, colored region that groups canvas nodes. Dragging the header
 * moves the band together with all its member nodes; on drop it also adopts
 * any node whose center now lies inside its bounds. The corner handle resizes.
 */
export const BandContainer: React.FC<Props> = ({ band, nodes, zoom }) => {
  const setAppState = useSetAtom(appStateAtom);
  const dragRef = useRef<{ x: number; y: number; mode: 'move' | 'resize' } | null>(null);
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(band.title);

  const patchBand = (mapper: (b: Band, floorNodes: CanvasNode[]) => Band) =>
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        bands: (fl.bands ?? []).map((b) => (b.id === band.id ? mapper(b, fl.nodes) : b))
      }))
    );

  const onPointerDown = (mode: 'move' | 'resize') => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragRef.current = { x: e.clientX, y: e.clientY, mode };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.x) / zoom;
    const dy = (e.clientY - drag.y) / zoom;
    if (dx === 0 && dy === 0) return;
    dragRef.current = { ...drag, x: e.clientX, y: e.clientY };

    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => {
        const current = (fl.bands ?? []).find((b) => b.id === band.id);
        if (!current) return fl;
        if (drag.mode === 'resize') {
          return {
            ...fl,
            bands: (fl.bands ?? []).map((b) =>
              b.id === band.id
                ? { ...b, width: Math.max(220, b.width + dx), height: Math.max(140, b.height + dy) }
                : b
            )
          };
        }
        const members = new Set(current.memberNodeIds);
        return {
          ...fl,
          bands: (fl.bands ?? []).map((b) => (b.id === band.id ? { ...b, x: b.x + dx, y: b.y + dy } : b)),
          nodes: fl.nodes.map((n) =>
            members.has(n.id) && !n.isLocked ? { ...n, frame: { ...n.frame, x: n.frame.x + dx, y: n.frame.y + dy } } : n
          )
        };
      })
    );
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    // Adopt nodes now lying inside the band; keep existing members.
    patchBand((b, floorNodes) => ({
      ...b,
      memberNodeIds: Array.from(new Set([...b.memberNodeIds, ...nodesInsideBand(b, floorNodes)]))
    }));
  };

  const commitTitle = () => {
    setEditing(false);
    const t = titleDraft.trim();
    if (t) patchBand((b) => ({ ...b, title: t }));
  };

  const cycleColor = () =>
    patchBand((b) => ({ ...b, color: BAND_COLORS[(BAND_COLORS.indexOf(b.color) + 1) % BAND_COLORS.length] }));

  const autoFit = () =>
    patchBand((b, floorNodes) => {
      const adopted = { ...b, memberNodeIds: Array.from(new Set([...b.memberNodeIds, ...nodesInsideBand(b, floorNodes)])) };
      return fitBandToMembers(adopted, floorNodes);
    });

  const removeBand = () =>
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({ ...fl, bands: (fl.bands ?? []).filter((b) => b.id !== band.id) }))
    );

  const memberCount = band.memberNodeIds.filter((id) => nodes.some((n) => n.id === id)).length;

  return (
    <div
      className="absolute rounded-2xl"
      style={{
        left: band.x,
        top: band.y,
        width: band.width,
        height: band.height,
        zIndex: 0,
        background: `${band.color}12`,
        border: `1.5px dashed ${band.color}70`
      }}
    >
      <div
        onPointerDown={onPointerDown('move')}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={() => {
          setTitleDraft(band.title);
          setEditing(true);
        }}
        className="group flex h-[34px] cursor-grab items-center justify-between gap-2 rounded-t-2xl px-3 active:cursor-grabbing"
        style={{ background: `${band.color}26` }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: band.color }} />
          {editing ? (
            <input
              autoFocus
              value={titleDraft}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') setEditing(false);
              }}
              className="min-w-0 rounded bg-black/30 px-1.5 py-0.5 text-xs font-semibold text-white outline-none"
            />
          ) : (
            <span className="truncate text-xs font-semibold text-[var(--foreground)]" title="Duplo clique para renomear">
              {band.title}
            </span>
          )}
          <span className="text-[10px] text-[var(--muted)]">{memberCount} nós</span>
        </div>
        <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
          {[
            { icon: <Maximize2 className="h-3 w-3" />, title: 'Ajustar aos nós (auto-fit)', run: autoFit },
            { icon: <Palette className="h-3 w-3" />, title: 'Trocar cor', run: cycleColor },
            { icon: <Trash2 className="h-3 w-3" />, title: 'Remover banda (mantém os nós)', run: removeBand }
          ].map((btn) => (
            <button
              key={btn.title}
              type="button"
              title={btn.title}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={btn.run}
              className="rounded-md p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
            >
              {btn.icon}
            </button>
          ))}
        </div>
      </div>
      <div
        onPointerDown={onPointerDown('resize')}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        title="Redimensionar"
        className="absolute right-0 bottom-0 h-4 w-4 cursor-se-resize rounded-br-2xl"
        style={{ background: `linear-gradient(135deg, transparent 50%, ${band.color}90 50%)` }}
      />
    </div>
  );
};
