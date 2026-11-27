import React from 'react';
import { useSetAtom } from 'jotai';
import { Eye, Lock, Pencil, Unlock } from 'lucide-react';
import { appStateAtom, updateActiveFloor } from '../store/canvasStore';
import type { CanvasNode, StickyNoteContent } from '../types';
import { NodeShell } from './NodeShell';

const PAPER_THEMES: Record<
  StickyNoteContent['color'],
  { bg: string; header: string; swatch: string; ink: string; border: string }
> = {
  amber: { bg: '#FFF3B0', header: 'rgba(180, 130, 0, 0.08)', swatch: '#FFE27A', ink: '#2c2510', border: 'rgba(140, 100, 0, 0.16)' },
  blue: { bg: '#D6EEFF', header: 'rgba(30, 110, 200, 0.07)', swatch: '#A5D8FF', ink: '#14263b', border: 'rgba(30, 110, 200, 0.16)' },
  emerald: { bg: '#D3F9E2', header: 'rgba(16, 130, 75, 0.07)', swatch: '#9EF0C0', ink: '#122c1e', border: 'rgba(16, 130, 75, 0.16)' },
  rose: { bg: '#FFDCE5', header: 'rgba(190, 40, 90, 0.07)', swatch: '#FFB3C6', ink: '#361622', border: 'rgba(190, 40, 90, 0.16)' },
  violet: { bg: '#EAE0FF', header: 'rgba(110, 60, 200, 0.07)', swatch: '#D0BFFF', ink: '#23163b', border: 'rgba(110, 60, 200, 0.16)' },
  slate: { bg: '#EFEFF2', header: 'rgba(60, 60, 70, 0.06)', swatch: '#D4D4D8', ink: '#222226', border: 'rgba(60, 60, 70, 0.14)' }
};

function renderMarkdownLite(md: string): React.ReactNode {
  const lines = md.split('\n');
  return lines.map((line, i) => {
    if (line.startsWith('### ')) {
      return (
        <h3 key={i} className="mt-2 mb-1 text-[13px] font-bold">
          {line.slice(4)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={i} className="mt-2.5 mb-1 text-[14px] font-bold">
          {line.slice(3)}
        </h2>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <h1 key={i} className="mb-1.5 text-[15px] font-extrabold tracking-tight">
          {line.slice(2)}
        </h1>
      );
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      return (
        <div key={i} className="flex gap-1.5 pl-1">
          <span className="opacity-50">•</span>
          <span>{formatInline(line.slice(2))}</span>
        </div>
      );
    }
    if (line.trim() === '') return <div key={i} className="h-2" />;
    return <p key={i}>{formatInline(line)}</p>;
  });
}

function formatInline(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="rounded bg-black/10 px-1 py-0.5 font-mono text-[11px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

interface Props {
  node: CanvasNode;
  zoom: number;
  isSelected: boolean;
}

export const StickyNoteNode: React.FC<Props> = ({ node, zoom, isSelected }) => {
  const content = node.content as StickyNoteContent;
  const setAppState = useSetAtom(appStateAtom);
  const paper = PAPER_THEMES[content.color] || PAPER_THEMES.amber;

  const patchNote = (patch: Partial<StickyNoteContent>) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) =>
          n.id === node.id && n.content.kind === 'stickyNote'
            ? { ...n, content: { ...n.content, ...patch } }
            : n
        )
      }))
    );
  };

  return (
    <NodeShell
      node={node}
      zoom={zoom}
      isSelected={isSelected}
      surfaceStyle={{ backgroundColor: paper.bg, color: paper.ink }}
      headerStyle={{ backgroundColor: paper.header, borderBottom: `0.5px solid ${paper.border}` }}
      contextualToolbar={
        <>
          <div className="flex items-center gap-1 px-1">
            {(Object.keys(PAPER_THEMES) as StickyNoteContent['color'][]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => patchNote({ color: c })}
                title={c}
                className={`h-3.5 w-3.5 rounded-full border transition-transform hover:scale-115 ${
                  content.color === c ? 'scale-115 ring-2 ring-white/80' : 'border-black/20'
                }`}
                style={{ backgroundColor: PAPER_THEMES[c].swatch }}
              />
            ))}
          </div>
          <div className="mx-0.5 h-3.5 w-px bg-white/15" />
          <button
            type="button"
            onClick={() => patchNote({ preview: !content.preview })}
            title={content.preview ? 'Edit Markdown' : 'Preview Markdown'}
            className="rounded-full p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            {content.preview ? <Pencil className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => patchNote({ locked: !content.locked })}
            title={content.locked ? 'Unlock note' : 'Lock note'}
            className="rounded-full p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            {content.locked ? <Lock className="h-3 w-3 text-amber-400" /> : <Unlock className="h-3 w-3" />}
          </button>
        </>
      }
      headerLeft={
        <input
          value={content.name}
          disabled={content.locked}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => patchNote({ name: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-xs font-semibold outline-none"
          style={{ color: paper.ink }}
        />
      }
      headerRight={
        content.locked ? <Lock className="h-3 w-3 opacity-50" /> : null
      }
    >
      {content.preview ? (
        <div
          className="h-full overflow-y-auto p-3.5 font-mono text-[12.5px] leading-relaxed select-text"
          style={{ color: paper.ink }}
        >
          {renderMarkdownLite(content.markdown)}
        </div>
      ) : (
        <textarea
          value={content.markdown}
          readOnly={content.locked}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => patchNote({ markdown: e.target.value })}
          placeholder="Write Markdown notes for your agents..."
          className="h-full w-full resize-none bg-transparent p-3.5 font-mono text-[12.5px] leading-relaxed outline-none select-text"
          style={{ color: paper.ink }}
        />
      )}
    </NodeShell>
  );
};
