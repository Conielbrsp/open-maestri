import React, { useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import {
  activeFloorAtom,
  appStateAtom,
  connectingFromNodeIdAtom,
  connectingPointerAtom,
  messageFlightsAtom,
  selectedNodeIdsAtom,
  updateActiveFloor
} from '../store/canvasStore';
import {
  buildCircuitPath,
  getAnchorPoint,
  pointsToSmoothSvgPath,
  VerletRope
} from '../engine/ropePhysics';
import type { Point } from '../types';

export const ConnectionsLayer: React.FC = () => {
  const [appState, setAppState] = useAtom(appStateAtom);
  const floor = useAtomValue(activeFloorAtom);
  const selectedIds = useAtomValue(selectedNodeIdsAtom);
  const connectingFrom = useAtomValue(connectingFromNodeIdAtom);
  const connectingPointer = useAtomValue(connectingPointerAtom);
  const [flights, setFlights] = useAtom(messageFlightsAtom);

  const ropesRef = useRef<Map<string, VerletRope>>(new Map());
  const [, setTick] = useState(0);

  // Expire completed message flights
  useEffect(() => {
    if (flights.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setFlights((prev) => prev.filter((f) => now - f.startedAt < 900));
    }, 150);
    return () => window.clearInterval(timer);
  }, [flights.length, setFlights]);

  // 60Hz Verlet integration loop (sleeps automatically when all ropes settle)
  useEffect(() => {
    if (!floor || appState.connectionStyle !== 'rope') return;
    let rafId = 0;

    const loop = () => {
      const nodeMap = new Map(floor.nodes.map((n) => [n.id, n]));
      const activeIds = new Set(floor.connections.map((c) => c.id));
      for (const id of ropesRef.current.keys()) {
        if (!activeIds.has(id)) ropesRef.current.delete(id);
      }

      let anyMoving = false;
      for (const conn of floor.connections) {
        const a = nodeMap.get(conn.fromNodeId);
        const b = nodeMap.get(conn.toNodeId);
        if (!a || !b) continue;
        const p1 = getAnchorPoint(a.frame, b.frame);
        const p2 = getAnchorPoint(b.frame, a.frame);
        let rope = ropesRef.current.get(conn.id);
        if (!rope) {
          rope = new VerletRope(p1, p2);
          ropesRef.current.set(conn.id, rope);
        } else {
          rope.updateEndpoints(p1, p2);
        }
        if (rope.lastMovement > 0.15) {
          const obstacles = floor.nodes
            .filter((n) => n.id !== conn.fromNodeId && n.id !== conn.toNodeId)
            .map((n) => n.frame);
          rope.step(obstacles);
          anyMoving = true;
        }
      }

      if (anyMoving) {
        setTick((t) => (t + 1) % 1_000_000);
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [floor, appState.connectionStyle]);

  if (!floor) return null;

  const { x: camX, y: camY, zoom } = floor.camera;
  const toScreen = (p: Point): Point => ({
    x: (p.x - camX) * zoom,
    y: (p.y - camY) * zoom
  });

  const nodeMap = new Map(floor.nodes.map((n) => [n.id, n]));

  const removeConnection = (connId: string) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        connections: fl.connections.filter((c) => c.id !== connId)
      }))
    );
  };

  let previewPath: { d: string; tip: Point } | null = null;
  if (connectingFrom && connectingPointer) {
    const src = nodeMap.get(connectingFrom);
    if (src) {
      const startWorld = getAnchorPoint(src.frame, {
        x: connectingPointer.x,
        y: connectingPointer.y,
        width: 0,
        height: 0
      });
      const s = toScreen(startWorld);
      const e = toScreen(connectingPointer);
      previewPath = {
        d:
          appState.connectionStyle === 'circuit'
            ? buildCircuitPath(s, e, 14 * zoom)
            : `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} L ${e.x.toFixed(1)} ${e.y.toFixed(1)}`,
        tip: e
      };
    }
  }

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        <g>
          {floor.connections.map((conn) => {
            const a = nodeMap.get(conn.fromNodeId);
            const b = nodeMap.get(conn.toNodeId);
            if (!a || !b) return null;

            const isHighlighted = selectedIds.has(conn.fromNodeId) || selectedIds.has(conn.toNodeId);
            const p1 = getAnchorPoint(a.frame, b.frame);
            const p2 = getAnchorPoint(b.frame, a.frame);

            let d: string;
            if (appState.connectionStyle === 'circuit') {
              d = buildCircuitPath(toScreen(p1), toScreen(p2), 14 * zoom);
            } else {
              const rope = ropesRef.current.get(conn.id);
              const pts = rope ? rope.points.map(toScreen) : [toScreen(p1), toScreen(p2)];
              d = pointsToSmoothSvgPath(pts);
            }

            const s1 = toScreen(p1);
            const s2 = toScreen(p2);

            return (
              <g key={conn.id}>
                {/* Wide invisible hit target to click-delete a rope */}
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="pointer-events-auto cursor-pointer"
                  onDoubleClick={() => removeConnection(conn.id)}
                >
                  <title>Double-click to disconnect rope</title>
                </path>
                <path
                  d={d}
                  fill="none"
                  stroke={isHighlighted ? 'var(--accent)' : 'var(--rope)'}
                  strokeWidth={isHighlighted ? 2.6 : 2}
                  strokeDasharray={appState.connectionStyle === 'rope' ? '8 5' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx={s1.x} cy={s1.y} r={3.5} fill={isHighlighted ? 'var(--accent)' : 'var(--rope)'} />
                <circle cx={s2.x} cy={s2.y} r={3.5} fill={isHighlighted ? 'var(--accent)' : 'var(--rope)'} />
              </g>
            );
          })}

          {previewPath && (
            <>
              <path
                d={previewPath.d}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.5}
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
              <circle cx={previewPath.tip.x} cy={previewPath.tip.y} r={4} fill="var(--accent)" />
            </>
          )}
        </g>
      </svg>

      {/* Animated Message Flights Layer */}
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        {flights.map((f) => {
          const from = nodeMap.get(f.fromNodeId);
          const to = nodeMap.get(f.toNodeId);
          if (!from || !to) return null;
          const midWorld = {
            x: (from.frame.x + from.frame.width / 2 + to.frame.x + to.frame.width / 2) / 2,
            y: (from.frame.y + from.frame.height / 2 + to.frame.y + to.frame.height / 2) / 2
          };
          const mid = toScreen(midWorld);
          return (
            <div
              key={f.id}
              className="animate-flight-pop absolute max-w-[240px] truncate rounded-full px-3 py-1 text-xs font-medium text-white shadow-lg"
              style={{
                left: mid.x,
                top: mid.y,
                backgroundColor: f.color
              }}
            >
              ✈ {f.text}
            </div>
          );
        })}
      </div>
    </>
  );
};
