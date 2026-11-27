import React, { useEffect, useRef, useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { Minus, Plus, Trash2 } from 'lucide-react';
import {
  appStateAtom,
  nodeContextMenuAtom,
  selectedNodeIdsAtom,
  updateActiveFloor
} from '../store/canvasStore';
import type { CanvasNode, TextBlockContent } from '../types';

const TEXT_COLORS = ['#f4f4f5', '#60a5fa', '#34d399', '#fbbf24', '#f472b6', '#a78bfa'];

interface Props {
  node: CanvasNode;
  zoom: number;
  isSelected: boolean;
}

export const TextBlockNode: React.FC<Props> = ({ node, zoom, isSelected }) => {
  const content = node.content as TextBlockContent;
  const setAppState = useSetAtom(appStateAtom);
  const [selectedIds, setSelectedIds] = useAtom(selectedNodeIdsAtom);
  const setNodeCtx = useSetAtom(nodeContextMenuAtom);
  const [isEditing, setIsEditing] = useState(() => content.text.trim() === '');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      const len = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(len, len);
    }
  }, [isEditing]);

  const patch = (p: Partial<TextBlockContent>) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) =>
          n.id === node.id && n.content.kind === 'textBlock'
            ? { ...n, content: { ...n.content, ...p } }
            : n
        )
      }))
    );
  };

  const onPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.button === 2) return;
    if (!selectedIds.has(node.id)) setSelectedIds(new Set([node.id]));
    if (isEditing || node.isLocked) return;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: node.frame.x,
      origY: node.frame.y,
      moved: false
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const rawDx = e.clientX - dragRef.current.startX;
    const rawDy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(rawDx, rawDy) < 4) return;
    dragRef.current.moved = true;

    const dx = rawDx / zoom;
    const dy = rawDy / zoom;
    const nx = Math.round((dragRef.current.origX + dx) / 4) * 4;
    const ny = Math.round((dragRef.current.origY + dy) / 4) * 4;
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) => (n.id === node.id ? { ...n, frame: { ...n.frame, x: nx, y: ny } } : n))
      }))
    );
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const wasClick = !dragRef.current.moved;
    dragRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    if (wasClick && !node.isLocked) {
      setIsEditing(true);
    }
  };

  const onResizeDown = (e: React.PointerEvent) => {
    if (node.isLocked) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    resizeRef.current = { startX: e.clientX, startY: e.clientY, origW: node.frame.width, origH: node.frame.height };
  };

  const onResizeMove = (e: React.PointerEvent) => {
    if (!resizeRef.current) return;
    const nw = Math.max(120, Math.round((resizeRef.current.origW + (e.clientX - resizeRef.current.startX) / zoom) / 4) * 4);
    const nh = Math.max(48, Math.round((resizeRef.current.origH + (e.clientY - resizeRef.current.startY) / zoom) / 4) * 4);
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) => (n.id === node.id ? { ...n, frame: { ...n.frame, width: nw, height: nh } } : n))
      }))
    );
  };

  const onResizeUp = (e: React.PointerEvent) => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedIds(new Set([node.id]));
    setNodeCtx({ nodeId: node.id, x: e.clientX, y: e.clientY });
  };

  const deleteNode = () => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.filter((n) => n.id !== node.id)
      }))
    );
  };

  const showOutline = isSelected || isEditing;

  return (
    <div
      data-node-id={node.id}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={onContextMenu}
      className="group absolute flex items-center"
      style={{
        left: node.frame.x,
        top: node.frame.y,
        width: node.frame.width,
        height: node.frame.height,
        zIndex: node.zIndex,
        borderRadius: 14,
        border: showOutline ? '2px dashed #0a84ff' : '2px dashed transparent',
        cursor: isEditing ? 'text' : node.isLocked ? 'default' : 'grab'
      }}
    >
      {/* Floating Contextual Toolbar */}
      {(isSelected || isEditing) && selectedIds.size <= 1 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="glass-pill animate-toolbar-pop absolute -top-11 left-1/2 z-40 flex items-center gap-1 rounded-full px-2 py-1 text-[var(--foreground)]"
        >
          <button
            type="button"
            onClick={() => patch({ fontSize: Math.max(14, content.fontSize - 4) })}
            className="rounded-full p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
            title="Diminuir fonte"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="px-1 font-mono text-[10.5px]">{content.fontSize}px</span>
          <button
            type="button"
            onClick={() => patch({ fontSize: Math.min(96, content.fontSize + 4) })}
            className="rounded-full p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
            title="Aumentar fonte"
          >
            <Plus className="h-3 w-3" />
          </button>
          <div className="mx-0.5 h-3.5 w-px bg-white/15" />
          <div className="flex items-center gap-1 px-1">
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => patch({ color: c })}
                className={`h-3 w-3 rounded-full ${content.color === c ? 'ring-2 ring-white' : ''}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="mx-0.5 h-3.5 w-px bg-white/15" />
          <button
            type="button"
            onClick={deleteNode}
            className="rounded-full p-1 text-[var(--muted)] hover:bg-rose-500/20 hover:text-rose-400"
            title="Apagar"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}

      {isEditing ? (
        <textarea
          ref={textareaRef}
          autoFocus
          value={content.text}
          placeholder="Digite qualquer coisa..."
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setIsEditing(false);
            }
          }}
          onChange={(e) => patch({ text: e.target.value, name: e.target.value.slice(0, 24) || 'Texto' })}
          onBlur={() => setIsEditing(false)}
          className="h-full w-full resize-none bg-transparent px-4 py-2 font-mono font-normal tracking-wide outline-none select-text placeholder:text-zinc-500"
          style={{ fontSize: content.fontSize, color: content.color, lineHeight: 1.25 }}
        />
      ) : (
        <div
          className="h-full w-full overflow-hidden px-4 py-2 font-mono font-normal tracking-wide whitespace-pre-wrap"
          style={{ fontSize: content.fontSize, color: content.text ? content.color : '#71717a', lineHeight: 1.25 }}
        >
          {content.text || 'Clique para digitar...'}
        </div>
      )}

      {!node.isLocked && (
        <div
          onPointerDown={onResizeDown}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeUp}
          className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize"
        />
      )}
    </div>
  );
};
