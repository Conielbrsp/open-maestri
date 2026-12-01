import React, { useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { Globe, LayoutGrid, StickyNote, Terminal, Type } from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  connectingFromNodeIdAtom,
  connectingPointerAtom,
  copiedNodeAtom,
  drawColorAtom,
  drawDashedAtom,
  drawFilledAtom,
  drawToolAtom,
  drawWidthAtom,
  newTerminalModalAtom,
  selectedNodeIdsAtom,
  tidyFloorNodes,
  toolModeAtom,
  uid,
  updateActiveFloor
} from '../store/canvasStore';
import type { CanvasNode, FreehandDrawing, Point } from '../types';
import { ConnectionsLayer } from './ConnectionsLayer';
import { BandContainer } from './BandContainer';
import { GraphPaperGrid } from './GraphPaperGrid';
import { PortalNode } from './PortalNode';
import { FileNode } from './FileNode';
import { FileTreeNode } from './FileTreeNode';
import { StickyNoteNode } from './StickyNoteNode';
import { TerminalNode } from './TerminalNode';
import { TextBlockNode } from './TextBlockNode';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.5;

function renderDrawingElement(drw: FreehandDrawing): React.ReactNode {
  const pts = drw.points;
  if (pts.length < 2) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const dash = drw.dashed ? `${drw.width * 2.5} ${drw.width * 2}` : undefined;
  const shape = drw.shape ?? 'pen';

  if (shape === 'rect') {
    const x = Math.min(first.x, last.x);
    const y = Math.min(first.y, last.y);
    const w = Math.abs(last.x - first.x);
    const h = Math.abs(last.y - first.y);
    return (
      <rect
        key={drw.id}
        x={x}
        y={y}
        width={w}
        height={h}
        rx={6}
        fill={drw.filled ? `${drw.color}28` : 'none'}
        stroke={drw.color}
        strokeWidth={drw.width}
        strokeDasharray={dash}
      />
    );
  }

  if (shape === 'line' || shape === 'arrow') {
    const angle = Math.atan2(last.y - first.y, last.x - first.x);
    const headLen = Math.max(12, drw.width * 4);
    const h1 = {
      x: last.x - headLen * Math.cos(angle - Math.PI / 6),
      y: last.y - headLen * Math.sin(angle - Math.PI / 6)
    };
    const h2 = {
      x: last.x - headLen * Math.cos(angle + Math.PI / 6),
      y: last.y - headLen * Math.sin(angle + Math.PI / 6)
    };
    return (
      <g key={drw.id}>
        <line
          x1={first.x}
          y1={first.y}
          x2={last.x}
          y2={last.y}
          stroke={drw.color}
          strokeWidth={drw.width}
          strokeLinecap="round"
          strokeDasharray={dash}
        />
        {shape === 'arrow' && (
          <polyline
            fill="none"
            stroke={drw.color}
            strokeWidth={drw.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={`${h1.x},${h1.y} ${last.x},${last.y} ${h2.x},${h2.y}`}
          />
        )}
      </g>
    );
  }

  return (
    <polyline
      key={drw.id}
      fill="none"
      stroke={drw.color}
      strokeWidth={shape === 'brush' ? drw.width * 2.5 : drw.width}
      strokeOpacity={shape === 'brush' ? 0.42 : 1}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={dash}
      points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
    />
  );
}

export const CanvasViewport: React.FC = () => {
  const [appState, setAppState] = useAtom(appStateAtom);
  const workspace = useAtomValue(activeWorkspaceAtom);
  const floor = useAtomValue(activeFloorAtom);
  const [selectedIds, setSelectedIds] = useAtom(selectedNodeIdsAtom);
  const [toolMode, setToolMode] = useAtom(toolModeAtom);
  const drawTool = useAtomValue(drawToolAtom);
  const drawColor = useAtomValue(drawColorAtom);
  const drawWidth = useAtomValue(drawWidthAtom);
  const drawDashed = useAtomValue(drawDashedAtom);
  const drawFilled = useAtomValue(drawFilledAtom);
  const [connectingFrom, setConnectingFrom] = useAtom(connectingFromNodeIdAtom);
  const [, setConnectingPointer] = useAtom(connectingPointerAtom);
  const setTerminalModal = useSetAtom(newTerminalModalAtom);
  const copiedNode = useAtomValue(copiedNodeAtom);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; camX: number; camY: number } | null>(null);
  const [drawingDraft, setDrawingDraft] = useState<Point[] | null>(null);
  const [marquee, setMarquee] = useState<{ start: Point; current: Point } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ screenX: number; screenY: number; world: Point } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const inInput = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.code === 'Space' && !inInput) setSpacePressed(true);
      if (e.key === 'Escape') {
        setConnectingFrom(null);
        setToolMode('select');
        setCtxMenu(null);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !inInput && copiedNode) {
        e.preventDefault();
        const pasteId = uid('node');
        const pasted: CanvasNode = {
          ...JSON.parse(JSON.stringify(copiedNode)),
          id: pasteId,
          frame: { ...copiedNode.frame, x: copiedNode.frame.x + 40, y: copiedNode.frame.y + 40 }
        };
        setAppState((prev) =>
          updateActiveFloor(prev, (fl) => ({
            ...fl,
            nodes: [
              ...fl.nodes,
              { ...pasted, zIndex: fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1 }
            ]
          }))
        );
        setSelectedIds(new Set([pasteId]));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [setConnectingFrom, setToolMode, copiedNode, setAppState, setSelectedIds]);

  if (!floor || !workspace) return null;
  const { x: camX, y: camY, zoom } = floor.camera;

  const clientToWorld = (clientX: number, clientY: number): Point => {
    const rect = viewportRef.current?.getBoundingClientRect();
    const sx = clientX - (rect?.left ?? 0);
    const sy = clientY - (rect?.top ?? 0);
    return { x: camX + sx / zoom, y: camY + sy / zoom };
  };

  const onWheel = (e: React.WheelEvent) => {
    const target = e.target as HTMLElement;
    const insideNode = target.closest('[data-node-id]');
    if (insideNode && !e.ctrlKey && !e.metaKey) return;

    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const rect = viewportRef.current?.getBoundingClientRect();
      const sx = e.clientX - (rect?.left ?? 0);
      const sy = e.clientY - (rect?.top ?? 0);
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      let nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      if (Math.abs(nextZoom - 1) < 0.04) nextZoom = 1;

      const worldX = camX + sx / zoom;
      const worldY = camY + sy / zoom;
      setAppState((prev) =>
        updateActiveFloor(prev, (fl) => ({
          ...fl,
          camera: { x: worldX - sx / nextZoom, y: worldY - sy / nextZoom, zoom: nextZoom }
        }))
      );
    } else {
      setAppState((prev) =>
        updateActiveFloor(prev, (fl) => ({
          ...fl,
          camera: { ...fl.camera, x: fl.camera.x + e.deltaX / zoom, y: fl.camera.y + e.deltaY / zoom }
        }))
      );
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    setCtxMenu(null);
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = { x: e.clientX, y: e.clientY, camX, camY };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (toolMode === 'draw' && e.button === 0) {
      const pt = clientToWorld(e.clientX, e.clientY);
      setDrawingDraft([pt]);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 0) {
      setSelectedIds(new Set());
      if (connectingFrom) {
        setConnectingFrom(null);
        return;
      }
      const rect = viewportRef.current?.getBoundingClientRect();
      const sx = e.clientX - (rect?.left ?? 0);
      const sy = e.clientY - (rect?.top ?? 0);
      setMarquee({ start: { x: sx, y: sy }, current: { x: sx, y: sy } });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (connectingFrom) {
      setConnectingPointer(clientToWorld(e.clientX, e.clientY));
    }

    if (panStartRef.current) {
      const dx = (e.clientX - panStartRef.current.x) / zoom;
      const dy = (e.clientY - panStartRef.current.y) / zoom;
      const nextX = panStartRef.current.camX - dx;
      const nextY = panStartRef.current.camY - dy;
      setAppState((prev) =>
        updateActiveFloor(prev, (fl) => ({
          ...fl,
          camera: { ...fl.camera, x: nextX, y: nextY }
        }))
      );
      return;
    }

    if (drawingDraft) {
      const pt = clientToWorld(e.clientX, e.clientY);
      if (drawTool === 'line' || drawTool === 'arrow' || drawTool === 'rect') {
        setDrawingDraft((prev) => (prev ? [prev[0], pt] : [pt]));
      } else {
        setDrawingDraft((prev) => (prev ? [...prev, pt] : [pt]));
      }
      return;
    }

    if (marquee) {
      const rect = viewportRef.current?.getBoundingClientRect();
      const sx = e.clientX - (rect?.left ?? 0);
      const sy = e.clientY - (rect?.top ?? 0);
      setMarquee((prev) => (prev ? { ...prev, current: { x: sx, y: sy } } : null));

      const left = Math.min(marquee.start.x, sx) / zoom + camX;
      const right = Math.max(marquee.start.x, sx) / zoom + camX;
      const top = Math.min(marquee.start.y, sy) / zoom + camY;
      const bottom = Math.max(marquee.start.y, sy) / zoom + camY;

      const hit = new Set<string>();
      for (const n of floor.nodes) {
        const intersects =
          n.frame.x < right &&
          n.frame.x + n.frame.width > left &&
          n.frame.y < bottom &&
          n.frame.y + n.frame.height > top;
        if (intersects) hit.add(n.id);
      }
      setSelectedIds(hit);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (panStartRef.current) {
      panStartRef.current = null;
      setIsPanning(false);
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    if (drawingDraft) {
      if (drawingDraft.length >= 2) {
        let finalShape = drawTool;
        let finalPoints = drawingDraft;
        // Smart Draw: auto-snap nearly closed strokes to rectangle or straight strokes to line
        if (drawTool === 'smart') {
          const a = drawingDraft[0];
          const b = drawingDraft[drawingDraft.length - 1];
          const distEnds = Math.hypot(b.x - a.x, b.y - a.y);
          if (distEnds < 36 && drawingDraft.length > 10) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const p of drawingDraft) {
              minX = Math.min(minX, p.x);
              minY = Math.min(minY, p.y);
              maxX = Math.max(maxX, p.x);
              maxY = Math.max(maxY, p.y);
            }
            finalShape = 'rect';
            finalPoints = [{ x: minX, y: minY }, { x: maxX, y: maxY }];
          } else {
            finalShape = 'line';
            finalPoints = [a, b];
          }
        }
        const stroke: FreehandDrawing = {
          id: uid('drw'),
          shape: finalShape,
          color: drawColor,
          width: drawWidth,
          dashed: drawDashed,
          filled: drawFilled,
          points: finalPoints
        };
        setAppState((prev) =>
          updateActiveFloor(prev, (fl) => ({ ...fl, drawings: [...fl.drawings, stroke] }))
        );
      }
      setDrawingDraft(null);
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    if (marquee) {
      setMarquee(null);
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-node-id]')) return;
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    setCtxMenu({
      screenX: e.clientX - (rect?.left ?? 0),
      screenY: e.clientY - (rect?.top ?? 0),
      world: clientToWorld(e.clientX, e.clientY)
    });
  };

  const spawnAt = (kind: 'terminal' | 'stickyNote' | 'portal' | 'textBlock', world: Point) => {
    setCtxMenu(null);
    const x = Math.round(world.x);
    const y = Math.round(world.y);

    if (kind === 'terminal') {
      setTerminalModal({ open: true, editNodeId: null, spawnAt: { x, y } });
      return;
    }

    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => {
        const nextZ = fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1;
        if (kind === 'textBlock') {
          return {
            ...fl,
            nodes: [
              ...fl.nodes,
              {
                id: uid('node'),
                zIndex: nextZ,
                frame: { x, y, width: 240, height: 68 },
                content: { kind: 'textBlock', name: 'Texto', text: '', fontSize: 32, color: '#f4f4f5' }
              }
            ]
          };
        }
        if (kind === 'stickyNote') {
          return {
            ...fl,
            nodes: [
              ...fl.nodes,
              {
                id: uid('node'),
                zIndex: nextZ,
                frame: { x, y, width: 300, height: 220 },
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
          };
        }
        return {
          ...fl,
          nodes: [
            ...fl.nodes,
            {
              id: uid('node'),
              zIndex: nextZ,
              frame: { x, y, width: 580, height: 380 },
              content: {
                kind: 'portal',
                name: `Portal ${fl.nodes.length + 1}`,
                url: 'https://example.com',
                partition: 'persist:portal-default',
                viewportPreset: 'desktop'
              }
            }
          ]
        };
      })
    );
  };

  const worldStyle: React.CSSProperties =
    zoom === 1
      ? { left: -camX, top: -camY, transform: 'none', transformOrigin: '0 0' }
      : { left: 0, top: 0, transform: `translate(${-camX * zoom}px, ${-camY * zoom}px) scale(${zoom})`, transformOrigin: '0 0' };

  const allPersistentTerminals = appState.workspaces.flatMap((ws) =>
    ws.floors.flatMap((fl) =>
      fl.nodes
        .filter((n) => n.content.kind === 'terminal')
        .map((n) => ({
          node: n,
          workspaceId: ws.id,
          isVisible: ws.id === workspace.id && fl.id === floor.id
        }))
    )
  );

  const cursor = isPanning
    ? 'grabbing'
    : spacePressed
      ? 'grab'
      : toolMode === 'draw' || toolMode === 'connect'
        ? 'crosshair'
        : 'default';

  const draftDrawing: FreehandDrawing | null =
    drawingDraft && drawingDraft.length > 1
      ? {
          id: 'draft',
          shape: drawTool,
          color: drawColor,
          width: drawWidth,
          dashed: drawDashed,
          filled: drawFilled,
          points: drawingDraft
        }
      : null;

  return (
    <div
      ref={viewportRef}
      role="application"
      aria-label="Spatial Canvas"
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={onContextMenu}
      className="relative h-full w-full overflow-hidden outline-none"
      style={{ cursor, touchAction: 'none', backgroundColor: 'var(--canvas-bg)' }}
    >
      {appState.showGrid && <GraphPaperGrid camX={camX} camY={camY} zoom={zoom} />}

      <ConnectionsLayer />

      <div className="absolute" style={{ ...worldStyle, width: 0, height: 0, isolation: 'isolate' }}>
        {(floor.bands ?? []).map((band) => (
          <BandContainer key={band.id} band={band} nodes={floor.nodes} zoom={zoom} />
        ))}
        <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" style={{ width: 1, height: 1 }}>
          {floor.drawings.map(renderDrawingElement)}
          {draftDrawing && renderDrawingElement(draftDrawing)}
        </svg>

        {allPersistentTerminals.map(({ node, workspaceId, isVisible }) => (
          <TerminalNode
            key={node.id}
            node={node}
            workspaceId={workspaceId}
            zoom={zoom}
            isSelected={isVisible && selectedIds.has(node.id)}
            isVisible={isVisible}
          />
        ))}

        {floor.nodes.map((node) => {
          if (node.content.kind === 'textBlock') {
            return (
              <TextBlockNode key={node.id} node={node} zoom={zoom} isSelected={selectedIds.has(node.id)} />
            );
          }
          if (node.content.kind === 'stickyNote') {
            return (
              <StickyNoteNode key={node.id} node={node} zoom={zoom} isSelected={selectedIds.has(node.id)} />
            );
          }
          if (node.content.kind === 'file') {
            return (
              <FileNode key={node.id} node={node} zoom={zoom} isSelected={selectedIds.has(node.id)} />
            );
          }
          if (node.content.kind === 'fileTree') {
            return (
              <FileTreeNode key={node.id} node={node} zoom={zoom} isSelected={selectedIds.has(node.id)} />
            );
          }
          if (node.content.kind === 'portal') {
            return (
              <PortalNode
                key={node.id}
                node={node}
                zoom={zoom}
                isSelected={selectedIds.has(node.id)}
                isPointerActive={selectedIds.size === 1 && selectedIds.has(node.id)}
              />
            );
          }
          return null;
        })}
      </div>

      {marquee && (
        <div
          className="pointer-events-none absolute z-30 rounded border"
          style={{
            left: Math.min(marquee.start.x, marquee.current.x),
            top: Math.min(marquee.start.y, marquee.current.y),
            width: Math.abs(marquee.current.x - marquee.start.x),
            height: Math.abs(marquee.current.y - marquee.start.y),
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--accent-soft)'
          }}
        />
      )}

      {ctxMenu && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="glass-pill absolute z-50 w-52 overflow-hidden rounded-xl p-1 text-xs text-[var(--foreground)]"
          style={{ left: ctxMenu.screenX, top: ctxMenu.screenY }}
        >
          <button
            type="button"
            onClick={() => spawnAt('terminal', ctxMenu.world)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <Terminal className="h-3.5 w-3.5 text-blue-400" /> Novo Terminal...
          </button>
          <button
            type="button"
            onClick={() => spawnAt('textBlock', ctxMenu.world)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <Type className="h-3.5 w-3.5 text-zinc-200" /> Novo Bloco de Texto
          </button>
          <button
            type="button"
            onClick={() => spawnAt('stickyNote', ctxMenu.world)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <StickyNote className="h-3.5 w-3.5 text-amber-400" /> Nova Nota Adesiva
          </button>
          <button
            type="button"
            onClick={() => spawnAt('portal', ctxMenu.world)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <Globe className="h-3.5 w-3.5 text-sky-400" /> Novo Portal Web
          </button>
          <div className="my-1 h-px bg-white/10" />
          <button
            type="button"
            onClick={() => {
              setCtxMenu(null);
              setAppState((prev) => updateActiveFloor(prev, (fl) => ({ ...fl, nodes: tidyFloorNodes(fl.nodes) })));
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-emerald-400" /> Organizar Canvas
          </button>
        </div>
      )}
    </div>
  );
};
