import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { activeFloorAtom, appStateAtom, updateActiveFloor } from '../store/canvasStore';

const NOTE_SWATCH: Record<string, string> = {
  amber: '#FFE27A',
  blue: '#A5D8FF',
  emerald: '#9EF0C0',
  rose: '#FFB3C6',
  violet: '#D0BFFF',
  slate: '#D4D4D8'
};

export const Minimap: React.FC = () => {
  const appState = useAtomValue(appStateAtom);
  const floor = useAtomValue(activeFloorAtom);
  const setAppState = useSetAtom(appStateAtom);

  if (!appState.showMinimap || !floor || floor.nodes.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of floor.nodes) {
    minX = Math.min(minX, n.frame.x);
    minY = Math.min(minY, n.frame.y);
    maxX = Math.max(maxX, n.frame.x + n.frame.width);
    maxY = Math.max(maxY, n.frame.y + n.frame.height);
  }
  const pad = 220;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;

  const worldW = Math.max(1, maxX - minX);
  const worldH = Math.max(1, maxY - minY);
  const mapW = 172;
  const mapH = 108;
  const scale = Math.min(mapW / worldW, mapH / worldH);

  const cam = floor.camera;
  const viewW = (window.innerWidth - 240) / cam.zoom;
  const viewH = window.innerHeight / cam.zoom;

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = minX + (e.clientX - rect.left) / scale;
    const wy = minY + (e.clientY - rect.top) / scale;
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        camera: {
          ...fl.camera,
          x: wx - viewW / 2,
          y: wy - viewH / 2
        }
      }))
    );
  };

  return (
    <div
      onClick={onClick}
      title="Click to jump camera"
      className="glass-pill pointer-events-auto absolute right-4 bottom-14 z-30 cursor-pointer overflow-hidden rounded-2xl"
      style={{ width: mapW, height: mapH }}
    >
      {floor.nodes.map((n) => {
        const fill =
          n.content.kind === 'stickyNote'
            ? NOTE_SWATCH[n.content.color] || '#FFE27A'
            : n.content.kind === 'portal'
              ? '#38bdf8'
              : n.content.kind === 'file' || n.content.kind === 'fileTree'
                ? '#a1a1aa'
                : n.content.color || '#3b82f6';
        return (
          <div
            key={n.id}
            className="absolute rounded-[2px]"
            style={{
              left: (n.frame.x - minX) * scale,
              top: (n.frame.y - minY) * scale,
              width: Math.max(4, n.frame.width * scale),
              height: Math.max(3, n.frame.height * scale),
              backgroundColor: fill,
              opacity: 0.85
            }}
          />
        );
      })}

      {/* Live Camera Viewport Indicator */}
      <div
        className="pointer-events-none absolute rounded-[3px] border border-white/50 bg-white/8"
        style={{
          left: (cam.x - minX) * scale,
          top: (cam.y - minY) * scale,
          width: Math.max(12, viewW * scale),
          height: Math.max(8, viewH * scale)
        }}
      />
    </div>
  );
};
