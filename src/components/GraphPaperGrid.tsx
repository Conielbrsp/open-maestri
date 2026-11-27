import React from 'react';

interface Props {
  camX: number;
  camY: number;
  zoom: number;
}

export const GraphPaperGrid: React.FC<Props> = ({ camX, camY, zoom }) => {
  const thickness = (window.devicePixelRatio || 1) >= 1.5 ? 0.5 : 1;
  const size = 24 * zoom;
  const posX = -camX * zoom;
  const posY = -camY * zoom;

  const hLine = `linear-gradient(to right, var(--grid-line) 0, var(--grid-line) ${thickness}px, transparent ${thickness}px, transparent 100%)`;
  const vLine = `linear-gradient(to bottom, var(--grid-line) 0, var(--grid-line) ${thickness}px, transparent ${thickness}px, transparent 100%)`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage: `${hLine}, ${vLine}`,
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${posX}px ${posY}px`
      }}
    />
  );
};
