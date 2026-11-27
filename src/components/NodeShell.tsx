import React, { useRef } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { Link2, Trash2 } from 'lucide-react';
import {
  activeFloorAtom,
  appStateAtom,
  connectingFromNodeIdAtom,
  selectedNodeIdsAtom,
  toolModeAtom,
  uid,
  updateActiveFloor
} from '../store/canvasStore';
import type { CanvasNode } from '../types';

interface Props {
  node: CanvasNode;
  zoom: number;
  isSelected: boolean;
  headerLeft: React.ReactNode;
  headerRight?: React.ReactNode;
  contextualToolbar?: React.ReactNode;
  surfaceStyle?: React.CSSProperties;
  headerStyle?: React.CSSProperties;
  children: React.ReactNode;
}

export const NodeShell: React.FC<Props> = ({
  node,
  zoom,
  isSelected,
  headerLeft,
  headerRight,
  contextualToolbar,
  surfaceStyle,
  headerStyle,
  children
}) => {
  const [, setAppState] = useAtom(appStateAtom);
  const floor = useAtomValue(activeFloorAtom);
  const [selectedIds, setSelectedIds] = useAtom(selectedNodeIdsAtom);
  const toolMode = useAtomValue(toolModeAtom);
  const [connectingFrom, setConnectingFrom] = useAtom(connectingFromNodeIdAtom);
  const setToolMode = useSetAtom(toolModeAtom);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origins: Map<string, { x: number; y: number }>;
  } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);

  const bringToFront = () => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => {
        const maxZ = fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0);
        if (node.zIndex >= maxZ && maxZ > 0) return fl;
        return {
          ...fl,
          nodes: fl.nodes.map((n) => (n.id === node.id ? { ...n, zIndex: maxZ + 1 } : n))
        };
      })
    );
  };

  const handleSelectOrConnect = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (toolMode === 'connect') {
      if (!connectingFrom) {
        setConnectingFrom(node.id);
      } else if (connectingFrom !== node.id) {
        const fromId = connectingFrom;
        setAppState((prev) =>
          updateActiveFloor(prev, (fl) => {
            const exists = fl.connections.some(
              (c) =>
                (c.fromNodeId === fromId && c.toNodeId === node.id) ||
                (c.fromNodeId === node.id && c.toNodeId === fromId)
            );
            if (exists) return fl;
            return {
              ...fl,
              connections: [...fl.connections, { id: uid('rope'), fromNodeId: fromId, toNodeId: node.id }]
            };
          })
        );
        setConnectingFrom(null);
        setToolMode('select');
      }
      return;
    }

    bringToFront();
    if (e.shiftKey) {
      const next = new Set(selectedIds);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      setSelectedIds(next);
    } else if (!selectedIds.has(node.id)) {
      setSelectedIds(new Set([node.id]));
    }
  };

  const onHeaderPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || toolMode !== 'select') return;
    e.stopPropagation();

    let dragIds = selectedIds;
    if (!selectedIds.has(node.id)) {
      dragIds = new Set([node.id]);
      setSelectedIds(dragIds);
      bringToFront();
    } else {
      bringToFront();
    }

    const origins = new Map<string, { x: number; y: number }>();
    for (const n of floor?.nodes ?? []) {
      if (dragIds.has(n.id)) origins.set(n.id, { x: n.frame.x, y: n.frame.y });
    }
    if (!origins.has(node.id)) origins.set(node.id, { x: node.frame.x, y: node.frame.y });

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origins };
  };

  const onHeaderPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = (e.clientX - dragRef.current.startX) / zoom;
    const dy = (e.clientY - dragRef.current.startY) / zoom;
    const origins = dragRef.current.origins;

    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) => {
          const orig = origins.get(n.id);
          if (!orig) return n;
          return {
            ...n,
            frame: {
              ...n.frame,
              x: Math.round((orig.x + dx) / 4) * 4,
              y: Math.round((orig.y + dy) / 4) * 4
            }
          };
        })
      }))
    );
  };

  const onHeaderPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  };

  const onResizePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    resizeRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origW: node.frame.width,
      origH: node.frame.height
    };
  };

  const onResizePointerMove = (e: React.PointerEvent) => {
    if (!resizeRef.current) return;
    const dw = (e.clientX - resizeRef.current.startX) / zoom;
    const dh = (e.clientY - resizeRef.current.startY) / zoom;
    const nw = Math.max(240, Math.round((resizeRef.current.origW + dw) / 4) * 4);
    const nh = Math.max(160, Math.round((resizeRef.current.origH + dh) / 4) * 4);
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) => (n.id === node.id ? { ...n, frame: { ...n.frame, width: nw, height: nh } } : n))
      }))
    );
  };

  const onResizePointerUp = (e: React.PointerEvent) => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  };

  const deleteNode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (node.content.kind === 'terminal') {
      void window.openMaestri?.pty.kill(node.id);
    }
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.filter((n) => n.id !== node.id),
        connections: fl.connections.filter((c) => c.fromNodeId !== node.id && c.toNodeId !== node.id)
      }))
    );
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(node.id);
      return next;
    });
  };

  const startConnect = (e: React.MouseEvent) => {
    e.stopPropagation();
    setToolMode('connect');
    setConnectingFrom(node.id);
  };

  const showContextual = isSelected && selectedIds.size === 1;

  return (
    <div
      data-node-id={node.id}
      onPointerDown={handleSelectOrConnect}
      className="absolute"
      style={{
        left: node.frame.x,
        top: node.frame.y,
        width: node.frame.width,
        height: node.frame.height,
        zIndex: node.zIndex
      }}
    >
      {/* Floating Contextual Toolbar above selected node (Maestri signature UX) */}
      {showContextual && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="glass-pill animate-toolbar-pop absolute -top-11 left-1/2 z-40 flex items-center gap-1 rounded-full px-2 py-1 text-[var(--foreground)]"
        >
          {contextualToolbar}
          {contextualToolbar && <div className="mx-0.5 h-3.5 w-px bg-white/15" />}
          <button
            type="button"
            onClick={startConnect}
            title="Wire rope to another node"
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            <Link2 className="h-3 w-3" /> Wire
          </button>
          <button
            type="button"
            onClick={deleteNode}
            title="Delete node"
            className="rounded-full p-1 text-[var(--muted)] hover:bg-rose-500/20 hover:text-rose-400"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Node Card Surface */}
      <div
        className={`node-card relative flex h-full w-full flex-col overflow-hidden transition-shadow ${
          isSelected ? 'node-card-selected' : ''
        } ${connectingFrom === node.id ? 'ring-2 ring-emerald-400' : ''}`}
        style={surfaceStyle}
      >
        {/* Sleek Minimal Header */}
        <div
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          className="flex h-8 shrink-0 cursor-grab items-center justify-between gap-2 px-3 active:cursor-grabbing"
          style={{
            borderBottom: '0.5px solid var(--border)',
            ...headerStyle
          }}
        >
          <div className="flex min-w-0 items-center gap-2">{headerLeft}</div>
          <div className="flex shrink-0 items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
            {headerRight}
          </div>
        </div>

        {/* Body */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>

        {/* Subtle Corner Resize Handle */}
        <div
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          title="Resize"
          className="group absolute right-0 bottom-0 z-20 h-4 w-4 cursor-nwse-resize"
        >
          <div className="absolute right-1.5 bottom-1.5 h-2 w-2 rounded-br border-r-[1.5px] border-b-[1.5px] border-current opacity-20 transition-opacity group-hover:opacity-60" />
        </div>
      </div>
    </div>
  );
};
