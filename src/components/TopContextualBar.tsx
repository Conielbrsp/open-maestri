import React, { useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  ArrowUpRight,
  Bold,
  Braces,
  Brush,
  Code,
  Eraser,
  Folder,
  FolderCog,
  GitBranch,
  Globe,
  Hash,
  Image as ImageIcon,
  Italic,
  List,
  ListChecks,
  MessageSquare,
  Minus,
  MoreHorizontal,
  MousePointer2,
  Palette,
  Paperclip,
  Pencil,
  Plus,
  RotateCw,
  ScrollText,
  Sparkles,
  Square,
  SquarePen,
  Strikethrough,
  Terminal,
  Trash2,
  Type
} from 'lucide-react';
import {
  activeFloorAtom,
  appStateAtom,
  connectingFromNodeIdAtom,
  drawColorAtom,
  drawDashedAtom,
  drawFilledAtom,
  drawToolAtom,
  drawWidthAtom,
  newTerminalModalAtom,
  nodeContextMenuAtom,
  selectedNodeIdsAtom,
  toolModeAtom,
  updateActiveFloor
} from '../store/canvasStore';
import type { DrawToolKind, StickyNoteContent } from '../types';

const NOTE_SWATCHES: { id: StickyNoteContent['color']; hex: string }[] = [
  { id: 'amber', hex: '#FFE27A' },
  { id: 'blue', hex: '#A5D8FF' },
  { id: 'emerald', hex: '#9EF0C0' },
  { id: 'rose', hex: '#FFB3C6' },
  { id: 'violet', hex: '#D0BFFF' },
  { id: 'slate', hex: '#D4D4D8' }
];

const DRAW_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#0a84ff', '#a855f7', '#f4f4f5'];

interface Props {
  onNewTerminal: () => void;
  onNewNote: () => void;
  onAttachFiles: () => void;
  onNewFileTree: () => void;
  onNewPortal: () => void;
  onNewTextBlock: () => void;
}

export const TopContextualBar: React.FC<Props> = ({
  onNewTerminal,
  onNewNote,
  onAttachFiles,
  onNewFileTree,
  onNewPortal,
  onNewTextBlock
}) => {
  const [, setAppState] = useAtom(appStateAtom);
  const floor = useAtomValue(activeFloorAtom);
  const [selectedIds, setSelectedIds] = useAtom(selectedNodeIdsAtom);
  const [toolMode, setToolMode] = useAtom(toolModeAtom);
  const [drawTool, setDrawTool] = useAtom(drawToolAtom);
  const [drawColor, setDrawColor] = useAtom(drawColorAtom);
  const [drawWidth, setDrawWidth] = useAtom(drawWidthAtom);
  const [drawDashed, setDrawDashed] = useAtom(drawDashedAtom);
  const [drawFilled, setDrawFilled] = useAtom(drawFilledAtom);
  const setConnectingFrom = useSetAtom(connectingFromNodeIdAtom);
  const setTerminalModal = useSetAtom(newTerminalModalAtom);
  const setNodeCtx = useSetAtom(nodeContextMenuAtom);

  const [colorPopover, setColorPopover] = useState<'note' | 'draw' | null>(null);

  const singleSelectedNode =
    floor && selectedIds.size === 1
      ? floor.nodes.find((n) => selectedIds.has(n.id)) ?? null
      : null;

  const patchSelectedNote = (patch: Partial<StickyNoteContent>) => {
    if (!singleSelectedNode || singleSelectedNode.content.kind !== 'stickyNote') return;
    const id = singleSelectedNode.id;
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) =>
          n.id === id && n.content.kind === 'stickyNote'
            ? { ...n, content: { ...n.content, ...patch } }
            : n
        )
      }))
    );
  };

  const appendNoteMarkdown = (snippet: string) => {
    if (!singleSelectedNode || singleSelectedNode.content.kind !== 'stickyNote') return;
    const cur = singleSelectedNode.content.markdown;
    const sep = cur.length > 0 && !cur.endsWith('\n') ? '\n' : '';
    patchSelectedNote({ markdown: `${cur}${sep}${snippet}` });
  };

  const deleteSelectedNode = () => {
    if (!singleSelectedNode) return;
    const id = singleSelectedNode.id;
    if (singleSelectedNode.content.kind === 'terminal') {
      void window.openMaestri?.pty.kill(id);
    }
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.filter((n) => n.id !== id),
        connections: fl.connections.filter((c) => c.fromNodeId !== id && c.toNodeId !== id)
      }))
    );
    setSelectedIds(new Set());
  };

  const startWireFromSelected = () => {
    if (!singleSelectedNode) return;
    setToolMode('connect');
    setConnectingFrom(singleSelectedNode.id);
  };

  const connectionCount = singleSelectedNode && floor
    ? floor.connections.filter(
        (c) => c.fromNodeId === singleSelectedNode.id || c.toNodeId === singleSelectedNode.id
      ).length
    : 0;

  return (
    <div className="app-no-drag pointer-events-none absolute top-3 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-2">
      {/* Tier 1: Compact 8-Icon Primary Tool Pill (Maestri signature dock) */}
      <div className="glass-pill pointer-events-auto flex items-center gap-1 rounded-full px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => setToolMode('select')}
          title="Selecionar (Esc)"
          className={`rounded-full p-1.5 transition ${
            toolMode === 'select' ? 'text-[#0a84ff]' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <MousePointer2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onNewTerminal}
          title="Novo Terminal..."
          className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Terminal className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onNewNote}
          title="Nova Nota Adesiva"
          className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <ScrollText className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onAttachFiles}
          title="Anexar Arquivo..."
          className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Paperclip className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onNewFileTree}
          title="Árvore de Arquivos"
          className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Folder className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onNewPortal}
          title="Novo Portal Web"
          className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Globe className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onNewTextBlock}
          title="Novo Bloco de Texto"
          className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Type className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setToolMode(toolMode === 'draw' ? 'select' : 'draw')}
          title="Modo Desenho"
          className={`rounded-full p-1.5 transition ${
            toolMode === 'draw' ? 'text-[#0a84ff]' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Pencil className="h-4 w-4" />
        </button>
      </div>

      {/* Tier 2A: Drawing Contextual Sub-Bar */}
      {toolMode === 'draw' && (
        <div className="glass-pill pointer-events-auto relative flex items-center gap-1 rounded-full px-3 py-1.5 text-zinc-200">
          {(
            [
              { id: 'pen', title: 'Caneta', icon: <Pencil className="h-3.5 w-3.5" /> },
              { id: 'brush', title: 'Pincel', icon: <Brush className="h-3.5 w-3.5" /> },
              { id: 'smart', title: 'Smart Draw', icon: <Sparkles className="h-3.5 w-3.5" /> },
              { id: 'arrow', title: 'Seta', icon: <ArrowUpRight className="h-3.5 w-3.5" /> },
              { id: 'line', title: 'Linha', icon: <span className="font-mono text-sm leading-none">/</span> },
              { id: 'rect', title: 'Retângulo', icon: <Square className="h-3.5 w-3.5" /> }
            ] as { id: DrawToolKind; title: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDrawTool(t.id)}
              title={t.title}
              className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                drawTool === t.id ? 'bg-white/12 text-[#0a84ff]' : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              {t.icon}
            </button>
          ))}

          <div className="mx-1 h-4 w-px bg-white/15" />

          {/* Color Dot */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setColorPopover(colorPopover === 'draw' ? null : 'draw')}
              title="Cor do traço"
              className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/10"
            >
              <span className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ backgroundColor: drawColor }} />
            </button>
            {colorPopover === 'draw' && (
              <div className="glass-pill absolute top-9 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-2.5 py-1.5">
                {DRAW_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setDrawColor(c);
                      setColorPopover(null);
                    }}
                    className={`h-4 w-4 rounded-full ${drawColor === c ? 'ring-2 ring-white' : ''}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="mx-1 h-4 w-px bg-white/15" />

          {/* Stroke Width - 3pt + */}
          <button
            type="button"
            onClick={() => setDrawWidth((w) => Math.max(1, w - 1))}
            className="rounded-full p-1 text-zinc-300 hover:bg-white/10"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="min-w-[28px] text-center font-mono text-[11px] font-medium">{drawWidth}pt</span>
          <button
            type="button"
            onClick={() => setDrawWidth((w) => Math.min(18, w + 1))}
            className="rounded-full p-1 text-zinc-300 hover:bg-white/10"
          >
            <Plus className="h-3 w-3" />
          </button>

          <div className="mx-1 h-4 w-px bg-white/15" />

          {/* Solid vs Dashed */}
          <button
            type="button"
            onClick={() => setDrawDashed((v) => !v)}
            title={drawDashed ? 'Linha Tracejada' : 'Linha Sólida'}
            className={`rounded-full px-2 py-1 text-xs ${drawDashed ? 'text-[#0a84ff]' : 'text-zinc-300 hover:bg-white/10'}`}
          >
            {drawDashed ? '---' : '—'}
          </button>

          {/* Fill toggle */}
          <button
            type="button"
            onClick={() => setDrawFilled((v) => !v)}
            title={drawFilled ? 'Com preenchimento' : 'Sem preenchimento'}
            className={`rounded-full p-1.5 ${drawFilled ? 'text-[#0a84ff]' : 'text-zinc-300 hover:bg-white/10'}`}
          >
            <Square className="h-3.5 w-3.5" fill={drawFilled ? 'currentColor' : 'none'} />
          </button>

          <div className="mx-1 h-4 w-px bg-white/15" />

          {/* Clear Drawings */}
          <button
            type="button"
            onClick={() => setAppState((prev) => updateActiveFloor(prev, (fl) => ({ ...fl, drawings: [] })))}
            title="Limpar desenhos do andar"
            className="rounded-full p-1.5 text-zinc-300 hover:bg-rose-500/20 hover:text-rose-400"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Tier 2B: Sticky Note Formatting Contextual Sub-Bar */}
      {toolMode !== 'draw' && singleSelectedNode?.content.kind === 'stickyNote' && (
        <div className="glass-pill pointer-events-auto relative flex items-center gap-1 rounded-full px-3 py-1.5 text-zinc-200">
          {/* Palette Swatch Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setColorPopover(colorPopover === 'note' ? null : 'note')}
              title="Cor do papel"
              className="rounded-full p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <Palette className="h-3.5 w-3.5" />
            </button>
            {colorPopover === 'note' && (
              <div className="glass-pill absolute top-9 left-0 z-50 flex items-center gap-1.5 rounded-full px-2.5 py-1.5">
                {NOTE_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      patchSelectedNote({ color: s.id });
                      setColorPopover(null);
                    }}
                    className={`h-4 w-4 rounded-full border border-black/20 ${
                      singleSelectedNode.content.kind === 'stickyNote' && singleSelectedNode.content.color === s.id
                        ? 'ring-2 ring-white'
                        : ''
                    }`}
                    style={{ backgroundColor: s.hex }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="mx-0.5 h-4 w-px bg-white/15" />

          <button
            type="button"
            onClick={() => {
              const cur = singleSelectedNode.content.kind === 'stickyNote' ? (singleSelectedNode.content.fontSize ?? 13) : 13;
              patchSelectedNote({ fontSize: cur >= 18 ? 12 : cur + 2 });
            }}
            title="Alternar tamanho da fonte"
            className="rounded-full px-1.5 py-1 text-[11px] font-semibold hover:bg-white/10"
          >
            A↑
          </button>
          <button
            type="button"
            onClick={() => {
              const cur = singleSelectedNode.content.kind === 'stickyNote' ? (singleSelectedNode.content.fontFamily ?? 'mono') : 'mono';
              patchSelectedNote({ fontFamily: cur === 'mono' ? 'sans' : 'mono' });
            }}
            title="Alternar fonte Mono / Sans"
            className="rounded-full px-1.5 py-1 text-[11px] font-semibold hover:bg-white/10"
          >
            Aa
          </button>

          <div className="mx-0.5 h-4 w-px bg-white/15" />

          <button type="button" onClick={() => appendNoteMarkdown('**negrito**')} title="Negrito" className="rounded-full p-1.5 hover:bg-white/10">
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => appendNoteMarkdown('*itálico*')} title="Itálico" className="rounded-full p-1.5 hover:bg-white/10">
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => appendNoteMarkdown('~~tachado~~')} title="Tachado" className="rounded-full p-1.5 hover:bg-white/10">
            <Strikethrough className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => appendNoteMarkdown('`código`')} title="Código inline" className="rounded-full p-1.5 hover:bg-white/10">
            <Code className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => appendNoteMarkdown('## Título')} title="Título" className="rounded-full p-1.5 hover:bg-white/10">
            <Hash className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-white/15" />

          <button type="button" onClick={() => appendNoteMarkdown('- [ ] Tarefa')} title="Checklist" className="rounded-full p-1.5 hover:bg-white/10">
            <ListChecks className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => appendNoteMarkdown('- Item')} title="Lista" className="rounded-full p-1.5 hover:bg-white/10">
            <List className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => appendNoteMarkdown('```\n\n```')} title="Bloco de código" className="rounded-full p-1.5 hover:bg-white/10">
            <Braces className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => appendNoteMarkdown('![imagem](https://)')} title="Imagem Markdown" className="rounded-full p-1.5 hover:bg-white/10">
            <ImageIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (singleSelectedNode.content.kind === 'stickyNote') {
                patchSelectedNote({ preview: !singleSelectedNode.content.preview });
              }
            }}
            title="Alternar Preview Markdown"
            className={`flex h-5 w-5 items-center justify-center rounded font-mono text-[11px] font-bold transition ${
              singleSelectedNode.content.kind === 'stickyNote' && singleSelectedNode.content.preview
                ? 'bg-[#0a84ff] text-white'
                : 'border border-zinc-400 text-zinc-300 hover:bg-white/10'
            }`}
          >
            M
          </button>
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setNodeCtx({ nodeId: singleSelectedNode.id, x: r.left, y: r.bottom + 6 });
            }}
            title="Mais opções"
            className="rounded-full p-1.5 hover:bg-white/10"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-white/15" />

          <button type="button" onClick={startWireFromSelected} title="Conectar corda" className="rounded-full p-1.5 hover:bg-white/10">
            <GitBranch className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-white/15" />

          <button type="button" onClick={deleteSelectedNode} title="Apagar nota" className="rounded-full p-1.5 text-zinc-300 hover:bg-rose-500/20 hover:text-rose-400">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Tier 2C: Terminal Contextual Sub-Bar */}
      {toolMode !== 'draw' && singleSelectedNode?.content.kind === 'terminal' && (
        <div className="glass-pill pointer-events-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-zinc-200">
          <button
            type="button"
            onClick={() => setTerminalModal({ open: true, editNodeId: singleSelectedNode.id, spawnAt: null })}
            title="Editar Terminal"
            className="rounded-full p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
          >
            <SquarePen className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-white/15" />

          <button
            type="button"
            onClick={() =>
              setAppState((prev) =>
                updateActiveFloor(prev, (fl) => ({
                  ...fl,
                  nodes: fl.nodes.map((n) =>
                    n.id === singleSelectedNode.id && n.content.kind === 'terminal'
                      ? { ...n, content: { ...n.content, viewMode: 'chat' } }
                      : n
                  )
                }))
              )
            }
            title="Modo Chat"
            className={`rounded-full p-1.5 transition ${
              singleSelectedNode.content.viewMode === 'chat' ? 'text-[#0a84ff]' : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              setAppState((prev) =>
                updateActiveFloor(prev, (fl) => ({
                  ...fl,
                  nodes: fl.nodes.map((n) =>
                    n.id === singleSelectedNode.id && n.content.kind === 'terminal'
                      ? { ...n, content: { ...n.content, viewMode: 'terminal' } }
                      : n
                  )
                }))
              )
            }
            title="Modo Terminal"
            className={`rounded-full p-1.5 transition ${
              singleSelectedNode.content.viewMode === 'terminal' ? 'text-[#0a84ff]' : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <Terminal className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-white/15" />

          <button
            type="button"
            onClick={startWireFromSelected}
            title="Conectar corda (conexões ativas)"
            className="flex items-center gap-1.5 rounded-full px-1.5 py-1 text-zinc-300 hover:bg-white/10"
          >
            <GitBranch className="h-4 w-4" />
            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#0a84ff] px-1.5 text-[11px] font-bold text-white">
              {connectionCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              void window.openMaestri?.pty.kill(singleSelectedNode.id);
              setAppState((prev) =>
                updateActiveFloor(prev, (fl) => ({
                  ...fl,
                  nodes: fl.nodes.map((n) => (n.id === singleSelectedNode.id ? { ...n, isUnloaded: false } : n))
                }))
              );
            }}
            title="Reiniciar Terminal"
            className="rounded-full p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
          >
            <RotateCw className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-white/15" />

          <button
            type="button"
            onClick={deleteSelectedNode}
            title="Apagar Terminal"
            className="rounded-full p-1.5 text-zinc-300 hover:bg-rose-500/20 hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Tier 2D: FileTree Contextual Sub-Bar (exact Image 2) */}
      {toolMode !== 'draw' && singleSelectedNode?.content.kind === 'fileTree' && (
        <div className="glass-pill pointer-events-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-zinc-200">
          <button
            type="button"
            onClick={() => {
              if (singleSelectedNode.content.kind === 'fileTree') {
                void window.openMaestri?.shell?.revealPath?.(singleSelectedNode.content.rootPath);
              }
            }}
            title="Abrir Pasta no Explorer"
            className="rounded-full p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
          >
            <Folder className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={async () => {
              const picked = await window.openMaestri?.dialog.pickDirectory();
              if (!picked) return;
              const folderName = picked.split(/[\\/]/).filter(Boolean).pop() || 'Pasta';
              setAppState((prev) =>
                updateActiveFloor(prev, (fl) => ({
                  ...fl,
                  nodes: fl.nodes.map((n) =>
                    n.id === singleSelectedNode.id && n.content.kind === 'fileTree'
                      ? { ...n, content: { ...n.content, rootPath: picked, name: folderName } }
                      : n
                  )
                }))
              );
            }}
            title="Alterar Pasta Raiz..."
            className="rounded-full p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
          >
            <FolderCog className="h-4 w-4" />
          </button>
          <div className="h-4 w-px bg-white/15" />
          <button
            type="button"
            onClick={deleteSelectedNode}
            title="Apagar Árvore de Arquivos"
            className="rounded-full p-1.5 text-zinc-300 hover:bg-rose-500/20 hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};
