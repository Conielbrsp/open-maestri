import React from 'react';
import { useSetAtom } from 'jotai';
import { Lock } from 'lucide-react';
import { appStateAtom, updateActiveFloor } from '../store/canvasStore';
import type { CanvasNode, StickyNoteContent } from '../types';
import { NodeShell } from './NodeShell';

const PAPER_THEMES: Record<
  StickyNoteContent['color'],
  { bg: string; header: string; ink: string; border: string }
> = {
  amber: { bg: '#FFF7BA', header: 'rgba(180, 150, 20, 0.14)', ink: '#2c2510', border: 'rgba(140, 100, 0, 0.1)' },
  blue: { bg: '#D6EEFF', header: 'rgba(30, 110, 200, 0.1)', ink: '#14263b', border: 'rgba(30, 110, 200, 0.12)' },
  emerald: { bg: '#D3F9E2', header: 'rgba(16, 130, 75, 0.1)', ink: '#122c1e', border: 'rgba(16, 130, 75, 0.12)' },
  rose: { bg: '#FFDCE5', header: 'rgba(190, 40, 90, 0.1)', ink: '#361622', border: 'rgba(190, 40, 90, 0.12)' },
  violet: { bg: '#EAE0FF', header: 'rgba(110, 60, 200, 0.1)', ink: '#23163b', border: 'rgba(110, 60, 200, 0.12)' },
  slate: { bg: '#EFEFF2', header: 'rgba(60, 60, 70, 0.08)', ink: '#222226', border: 'rgba(60, 60, 70, 0.1)' }
};

function renderMarkdownLite(md: string): React.ReactNode {
  const lines = md.split('\n');
  return lines.map((line, i) => {
    if (line.startsWith('### ')) return <h3 key={i} className="mt-2 mb-1 text-[13px] font-bold">{line.slice(4)}</h3>;
    if (line.startsWith('## ')) return <h2 key={i} className="mt-2.5 mb-1 text-[14px] font-bold">{line.slice(3)}</h2>;
    if (line.startsWith('# ')) return <h1 key={i} className="mb-1.5 text-[15px] font-extrabold">{line.slice(2)}</h1>;
    if (line.startsWith('- [ ] ')) return <div key={i} className="flex items-center gap-1.5"><span>☐</span><span>{formatInline(line.slice(6))}</span></div>;
    if (line.startsWith('- [x] ')) return <div key={i} className="flex items-center gap-1.5 opacity-60 line-through"><span>☑</span><span>{formatInline(line.slice(6))}</span></div>;
    if (line.startsWith('- ') || line.startsWith('* ')) return <div key={i} className="flex gap-1.5 pl-1"><span className="opacity-50">•</span><span>{formatInline(line.slice(2))}</span></div>;
    if (line.trim() === '') return <div key={i} className="h-2" />;
    return <p key={i}>{formatInline(line)}</p>;
  });
}

function formatInline(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) return <code key={idx} className="rounded bg-black/10 px-1 py-0.5 font-mono text-[11px]">{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={idx} className="font-bold">{part.slice(2, -2)}</strong>;
    if (part.startsWith('~~') && part.endsWith('~~')) return <s key={idx} className="opacity-70">{part.slice(2, -2)}</s>;
    if (part.startsWith('*') && part.endsWith('*')) return <em key={idx}>{part.slice(1, -1)}</em>;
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
  const fontSize = content.fontSize ?? 13;
  const fontClass = content.fontFamily === 'sans' ? 'font-sans' : 'font-mono';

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
      hideFloatingToolbar
      surfaceStyle={{ backgroundColor: paper.bg, color: paper.ink }}
      headerStyle={{ backgroundColor: paper.header, borderBottom: `0.5px solid ${paper.border}`, height: 24 }}
      headerLeft={<span className="sr-only">{content.name}</span>}
      headerRight={content.locked ? <Lock className="h-3 w-3 opacity-50" /> : null}
    >
      {content.preview ? (
        <div
          className={`h-full overflow-y-auto p-3.5 leading-relaxed select-text ${fontClass}`}
          style={{ color: paper.ink, fontSize }}
        >
          {content.markdown.trim() ? renderMarkdownLite(content.markdown) : <span className="italic opacity-45">Clique para editar...</span>}
        </div>
      ) : (
        <textarea
          value={content.markdown}
          readOnly={content.locked || Boolean(node.isLocked)}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => patchNote({ markdown: e.target.value })}
          placeholder="Clique para editar..."
          className={`h-full w-full resize-none bg-transparent p-3.5 leading-relaxed outline-none select-text placeholder:italic placeholder:text-black/40 ${fontClass}`}
          style={{ color: paper.ink, fontSize }}
        />
      )}
    </NodeShell>
  );
};
