import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Code2,
  CornerDownRight,
  Database,
  FileText,
  FolderOpen,
  GitBranch,
  Layers,
  Maximize2,
  MessageSquare,
  MessageSquareText,
  MoreVertical,
  MousePointerClick,
  Play,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
  Table2,
  Variable,
  Workflow
} from 'lucide-react';
import {
  parseUiPathXaml,
  type FlowchartGraph,
  type FlowchartGraphNode,
  type XamlActivityNode,
  type XamlArgument,
  type XamlCategory
} from '../lib/xamlParser';

interface Props {
  xmlText: string;
  fileName: string;
}

interface StudioFieldSpec {
  label: string;
  value?: string;
  required?: boolean;
  kind?: 'expr' | 'select' | 'plain' | 'file';
  placeholder?: string;
}

const EXCEL_TAGS = new Set([
  'readrange',
  'readrangeworkbook',
  'writerange',
  'writerangeworkbook',
  'excelapplicationscope',
  'excelprocessscopex',
  'useexcelcard',
  'readcell',
  'writecell'
]);

const CONTAINER_ACCENT_TAGS = new Set([
  'foreach',
  'foreachrow',
  'foreachrowindatatable',
  'if',
  'while',
  'dowhile',
  'interruptiblewhile',
  'interruptibledowhile',
  'trycatch',
  'switch',
  'retryscope',
  'napplicationcard',
  'readrange',
  'readrangeworkbook'
]);

function getActivityIcon(node: XamlActivityNode): React.ReactNode {
  const t = node.tag.toLowerCase();
  if (EXCEL_TAGS.has(t)) {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] bg-[#1d6f42] text-[10px] font-bold text-white">
        X
      </span>
    );
  }
  if (t === 'foreachrow' || t === 'foreachrowindatatable') {
    return <Table2 className="h-3.5 w-3.5 shrink-0 text-[#9aa7b4]" />;
  }
  if (t === 'sequence') {
    return <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-[#9aa7b4]" />;
  }
  const byCat: Record<XamlCategory, React.ReactNode> = {
    control: <GitBranch className="h-3.5 w-3.5 shrink-0 text-[#9aa7b4]" />,
    flowchart: <Workflow className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" />,
    statemachine: <CircleDot className="h-3.5 w-3.5 shrink-0 text-[#9aa7b4]" />,
    error: <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />,
    ui: <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-sky-400" />,
    data: <Database className="h-3.5 w-3.5 shrink-0 text-[#9aa7b4]" />,
    invoke: <Play className="h-3.5 w-3.5 shrink-0 text-orange-400" />,
    log: <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#9aa7b4]" />,
    comment: <StickyNote className="h-3.5 w-3.5 shrink-0 text-amber-400" />,
    other: <Layers className="h-3.5 w-3.5 shrink-0 text-[#9aa7b4]" />
  };
  return byCat[node.category];
}

function getStudioFields(node: XamlActivityNode): StudioFieldSpec[] {
  const m = new Map<string, string>();
  for (const p of node.properties) {
    m.set(p.name.toLowerCase(), p.value);
  }
  const t = node.tag.toLowerCase();

  if (t === 'logmessage') {
    return [
      { label: 'Mensagem', value: m.get('message'), required: true, kind: 'expr' },
      { label: 'Nível de log', value: m.get('level') || 'Info', kind: 'select' }
    ];
  }
  if (t === 'assign') {
    return [
      { label: 'Para a variável', value: m.get('to'), required: true, kind: 'expr' },
      { label: 'Definir valor', value: m.get('value'), required: true, kind: 'expr' }
    ];
  }
  if (t === 'multipleassign') {
    return [{ label: 'Atribuições', value: m.get('assigns'), required: true, kind: 'expr' }];
  }
  if (t === 'foreach') {
    const fields: StudioFieldSpec[] = [
      { label: 'Em', value: m.get('values'), required: true, kind: 'expr' }
    ];
    if (m.get('itemname')) {
      fields.push({ label: 'Item nome', value: m.get('itemname'), kind: 'plain' });
    }
    return fields;
  }
  if (t === 'foreachrow' || t === 'foreachrowindatatable') {
    return [
      { label: 'Tabela de dados', value: m.get('datatable') || m.get('values'), required: true, kind: 'expr' },
      { label: 'Item nome', value: m.get('itemname') || 'CurrentRow', kind: 'plain' }
    ];
  }
  if (t === 'readrange' || t === 'readrangeworkbook') {
    return [
      { label: 'Arquivo (caminho local)', value: m.get('workbookpath'), kind: 'file' },
      { label: 'NomeDaPlanilha', value: m.get('sheetname'), required: true, kind: 'expr' },
      { label: 'Intervalo', value: m.get('range'), kind: 'expr', placeholder: 'Inserir uma expressão VB' }
    ];
  }
  if (t === 'if' || t === 'while' || t === 'dowhile' || t === 'interruptiblewhile' || t === 'interruptibledowhile') {
    return [{ label: 'Condição', value: m.get('condition'), required: true, kind: 'expr' }];
  }
  if (t === 'switch') {
    return [{ label: 'Expressão', value: m.get('expression'), required: true, kind: 'expr' }];
  }
  if (t.includes('invokeworkflow')) {
    return [{ label: 'Arquivo de workflow', value: m.get('workflowfilename'), required: true, kind: 'file' }];
  }
  if (t === 'writeline') {
    return [{ label: 'Texto', value: m.get('text'), required: true, kind: 'expr' }];
  }
  if (t === 'delay') {
    return [{ label: 'Duração', value: m.get('duration'), required: true, kind: 'expr' }];
  }
  if (t === 'throw') {
    return [{ label: 'Exceção', value: m.get('exception'), required: true, kind: 'expr' }];
  }
  if (t === 'getrobotasset') {
    return [
      { label: 'Caminho da pasta do Orchestrator', value: m.get('folderpath'), kind: 'expr' },
      { label: 'Nome do ativo', value: m.get('assetname'), required: true, kind: 'expr' }
    ];
  }
  if (t === 'createdirectory') {
    return [{ label: 'Nome da pasta', value: m.get('path'), required: true, kind: 'expr' }];
  }
  if (t === 'saveimage') {
    return [
      { label: 'Imagem', value: m.get('image'), required: true, kind: 'expr' },
      { label: 'Nome do Arquivo', value: m.get('filename'), required: true, kind: 'file' }
    ];
  }
  if (t === 'sequence' || t === 'trycatch' || t === 'flowchart' || t === 'statemachine' || t === 'state') {
    return [];
  }

  // Generic fallback: render up to 3 informative properties as Studio fields
  const ignored = new Set(['continueonerror', 'private', 'result', 'itemname', 'timeoutms']);
  return node.properties
    .filter((p) => !ignored.has(p.name.toLowerCase()))
    .slice(0, 3)
    .map((p) => ({
      label: p.name,
      value: p.value,
      kind: 'expr' as const
    }));
}

function matchesSearch(node: XamlActivityNode, q: string): boolean {
  if (!q) return false;
  if (node.displayName.toLowerCase().includes(q)) return true;
  if (node.tag.toLowerCase().includes(q)) return true;
  if (node.annotation?.toLowerCase().includes(q)) return true;
  return node.properties.some(
    (p) => p.name.toLowerCase().includes(q) || p.value.toLowerCase().includes(q)
  );
}

const StudioFieldRow: React.FC<{
  field: StudioFieldSpec;
  argDirections: Map<string, XamlArgument['direction']>;
}> = ({ field, argDirections }) => {
  const dir = field.value ? argDirections.get(field.value.trim()) : undefined;
  const isEmpty = !field.value || field.value.trim() === '';

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] text-[#c5d0db]">
        <span>{field.label}</span>
        {field.required && <span className="font-bold text-[#3b9eff]">*</span>}
        {dir && dir !== 'Property' && (
          <span className="rounded-full border border-[#4a5764] px-1.5 py-0 text-[9.5px] leading-[15px] text-[#9aa7b4]">
            {dir}
          </span>
        )}
      </div>

      {field.kind === 'plain' ? (
        <div className="flex h-[26px] items-center rounded-[2px] border border-[#3c4752] bg-[#151a1f] px-2 text-[11.5px] text-[#e2e8f0]">
          <span className="truncate">{field.value || ''}</span>
        </div>
      ) : field.kind === 'select' ? (
        <div className="flex h-[26px] items-stretch gap-1">
          <div className="flex min-w-0 flex-1 items-center justify-between rounded-[2px] border border-[#3c4752] bg-[#151a1f] px-2 text-[11.5px] text-[#e2e8f0]">
            <span className="truncate">{field.value}</span>
            <ChevronDown className="h-3 w-3 shrink-0 text-[#7d8b99]" />
          </div>
          <div className="flex w-[24px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c4752] bg-[#1b2127] text-[#7d8b99]">
            <Plus className="h-3 w-3" />
          </div>
        </div>
      ) : (
        <div className="flex h-[26px] items-stretch gap-1">
          <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-[2px] border border-[#3c4752] bg-[#151a1f]">
            <span className="flex w-[24px] shrink-0 items-center justify-center border-r border-[#35404b] bg-[#1a2026] font-mono text-[10px] font-semibold text-[#58a6ff]">
              {'{}'}
            </span>
            <div className="flex min-w-0 flex-1 items-center justify-between gap-1 px-2 text-[11.5px]">
              <span
                className={`truncate ${
                  isEmpty ? 'italic text-[#6b7785]' : 'text-[#e2e8f0]'
                }`}
              >
                {isEmpty ? field.placeholder || 'Inserir uma expressão VB' : field.value}
              </span>
              <Maximize2 className="h-2.5 w-2.5 shrink-0 text-[#6b7785]" />
            </div>
          </div>
          {field.kind === 'file' && (
            <div className="flex w-[24px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c4752] bg-[#1b2127] text-[#9aa7b4]">
              <FolderOpen className="h-3 w-3" />
            </div>
          )}
          <div className="flex w-[24px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c4752] bg-[#1b2127] text-[#7d8b99]">
            <Plus className="h-3 w-3" />
          </div>
        </div>
      )}
    </div>
  );
};

const FlowConnector: React.FC<{ withPlus?: boolean }> = ({ withPlus = false }) => (
  <div className="flex flex-col items-center py-0.5">
    {withPlus ? (
      <div className="my-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#4a5562] bg-[#161b20] text-[#7d8b99]">
        <Plus className="h-2.5 w-2.5" />
      </div>
    ) : (
      <>
        <div className="h-5 w-px bg-[#52606e]" />
        <div
          className="h-0 w-0"
          style={{
            borderLeft: '4px solid transparent',
            borderRight: '4px solid transparent',
            borderTop: '6px solid #6b7785'
          }}
        />
      </>
    )}
  </div>
);

/** Orthogonal (90-degree) Studio-style StateMachine / Flowchart 2D Canvas (matches Image 2) */
const StudioGraphCanvas: React.FC<{
  graph: FlowchartGraph;
  selectedId: string | null;
  onSelect: (act: XamlActivityNode | null, graphNode?: FlowchartGraphNode) => void;
  onDrillDown: (act: XamlActivityNode) => void;
}> = ({ graph, selectedId, onSelect, onDrillDown }) => {
  const CARD_W = graph.kind === 'StateMachine' ? 228 : 148;
  const CARD_H = graph.kind === 'StateMachine' ? 128 : 66;
  const DIAMOND_SIZE = 44;

  // Normalize positions so StateMachine/Flowchart cards never overlap
  const layoutNodes = useMemo((): Array<FlowchartGraphNode & { px: number; py: number }> => {
    const raw = graph.nodes.map((n) => ({ ...n }));
    if (raw.length === 0) return [];

    // Scale coordinates gently if UiPath ViewState coordinates are very compact
    let minX = Infinity;
    let minY = Infinity;
    for (const n of raw) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
    }

    return raw.map((n) => ({
      ...n,
      px: Math.round((n.x - minX) * 1.25 + 140),
      py: Math.round((n.y - minY) * 1.25 + 48)
    }));
  }, [graph]);

  const { width, height } = useMemo(() => {
    let maxX = 760;
    let maxY = 480;
    for (const n of layoutNodes) {
      maxX = Math.max(maxX, n.px + CARD_W + 120);
      maxY = Math.max(maxY, n.py + CARD_H + 100);
    }
    return { width: maxX, height: maxY };
  }, [layoutNodes]);

  const nodeMap = useMemo(() => new Map(layoutNodes.map((n) => [n.id, n])), [layoutNodes]);
  const startTarget = graph.startNodeId ? nodeMap.get(graph.startNodeId) : layoutNodes[0];
  const isStateMachine = graph.kind === 'StateMachine';

  // Start circle to the left of InitialState (StateMachine) or above StartNode (Flowchart)
  const startCx = startTarget
    ? isStateMachine
      ? Math.max(42, startTarget.px - 76)
      : startTarget.px + CARD_W / 2
    : 56;
  const startCy = startTarget
    ? isStateMachine
      ? startTarget.py + 44
      : Math.max(30, startTarget.py - 48)
    : 72;

  return (
    <div
      className="relative overflow-auto"
      style={{
        minHeight: 440,
        backgroundColor: '#161b20',
        backgroundImage: 'radial-gradient(rgba(148,163,184,0.14) 1px, transparent 1px)',
        backgroundSize: '16px 16px'
      }}
    >
      <div className="relative" style={{ width, height }}>
        {/* Orthogonal SVG Connections */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <marker id="studio-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#7d8b99" />
            </marker>
            <marker id="studio-arrow-true" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
            </marker>
            <marker id="studio-arrow-false" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#fb7185" />
            </marker>
          </defs>

          {/* Start -> Initial node */}
          {startTarget && (
            <line
              x1={isStateMachine ? startCx + 22 : startCx}
              y1={isStateMachine ? startCy : startCy + 22}
              x2={isStateMachine ? startTarget.px - 4 : startTarget.px + CARD_W / 2}
              y2={isStateMachine ? startCy : startTarget.py - 4}
              stroke="#7d8b99"
              strokeWidth={1.6}
              markerEnd="url(#studio-arrow)"
            />
          )}

          {graph.links.map((lk, idx) => {
            const a = nodeMap.get(lk.fromId);
            const b = nodeMap.get(lk.toId);
            if (!a || !b) return null;

            const aIsDiamond = a.kind === 'decision' || a.kind === 'switch';
            const bIsDiamond = b.kind === 'decision' || b.kind === 'switch';
            const aW = aIsDiamond ? DIAMOND_SIZE : CARD_W;
            const aH = aIsDiamond ? DIAMOND_SIZE : CARD_H;
            const bW = bIsDiamond ? DIAMOND_SIZE : CARD_W;
            const bH = bIsDiamond ? DIAMOND_SIZE : CARD_H;

            const aCx = a.px + CARD_W / 2;
            const aCy = a.py + aH / 2;
            const bCx = b.px + CARD_W / 2;
            const bCy = b.py + bH / 2;
            const dx = bCx - aCx;
            const dy = bCy - aCy;

            let pathD = '';
            let dotX = aCx;
            let dotY = aCy;
            let labelX = (aCx + bCx) / 2;
            let labelY = (aCy + bCy) / 2;

            if (aIsDiamond && (lk.kind === 'True' || lk.kind === 'False')) {
              // Exact UiPath Flowchart diamond routing: exit left (True) or right (False) vertex -> horizontal -> vertical down to target top
              const goLeft = lk.kind === 'True' ? dx <= 0 : dx < 0;
              const x1 = goLeft ? aCx - DIAMOND_SIZE / 2 - 4 : aCx + DIAMOND_SIZE / 2 + 4;
              const y1 = aCy;
              const x2 = bCx;
              const y2 = b.py - 4;
              pathD = `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2}`;
              dotX = x1;
              dotY = y1;
              labelX = (x1 + x2) / 2;
              labelY = y1;
            } else if (Math.abs(dx) > Math.abs(dy) * 0.7 && isStateMachine) {
              // Horizontal orthogonal routing (Right -> Left or Left -> Right)
              const goRight = dx >= 0;
              const x1 = goRight ? a.px + aW : a.px;
              const yOffset = ((idx % 3) - 1) * 18;
              const y1 = aCy + yOffset;
              const x2 = goRight ? b.px - 4 : b.px + bW + 4;
              const y2 = bCy;
              const midX = x1 + (x2 - x1) * 0.45;
              pathD = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
              dotX = x1;
              dotY = y1;
              labelX = (midX + x2) / 2;
              labelY = y2;
            } else if (dy >= 0) {
              // Top -> Bottom vertical routing
              const x1 = aCx;
              const y1 = a.py + aH;
              const x2 = bCx;
              const y2 = b.py - 4;
              const midY = (y1 + y2) / 2;
              pathD = `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
              dotX = x1;
              dotY = y1;
              labelX = (x1 + x2) / 2;
              labelY = midY;
            } else {
              // Loop-back routing (Bottom -> Left/Right -> Top)
              const sideOffset = idx % 2 === 0 ? -36 : aW + 36;
              const x1 = a.px + (idx % 2 === 0 ? 0 : aW);
              const y1 = aCy;
              const x2 = b.px + (idx % 2 === 0 ? 0 : bW);
              const y2 = bCy;
              const laneX = Math.min(a.px, b.px) + sideOffset;
              pathD = `M ${x1} ${y1} L ${laneX} ${y1} L ${laneX} ${y2} L ${x2 + (idx % 2 === 0 ? -4 : 4)} ${y2}`;
              dotX = x1;
              dotY = y1;
              labelX = laneX;
              labelY = (y1 + y2) / 2;
            }

            const stroke =
              lk.kind === 'True' ? '#34d399' : lk.kind === 'False' ? '#fb7185' : '#7d8b99';
            const marker =
              lk.kind === 'True'
                ? 'url(#studio-arrow-true)'
                : lk.kind === 'False'
                  ? 'url(#studio-arrow-false)'
                  : 'url(#studio-arrow)';
            const shortLabel = lk.label && lk.label.length > 15 ? `${lk.label.slice(0, 13)}...` : lk.label;

            return (
              <g key={`${lk.fromId}-${lk.toId}-${idx}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={1.6}
                  strokeLinejoin="round"
                  markerEnd={marker}
                />
                <circle cx={dotX} cy={dotY} r={3.5} fill="#272f37" stroke={stroke} strokeWidth={1.5} />
                {shortLabel && (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <rect
                      x={-Math.max(36, shortLabel.length * 3.6 + 10)}
                      y={-10}
                      width={Math.max(72, shortLabel.length * 7.2 + 20)}
                      height={20}
                      rx={10}
                      fill="#161b20"
                      stroke="#6b7785"
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize={10.5}
                      fontWeight={500}
                    >
                      {shortLabel}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Studio Start Circle with Blue Play Triangle (Image 2) */}
        <div
          style={{ left: startCx - 22, top: startCy - 22 }}
          className="absolute flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#6b7785] bg-[#1c2228] shadow-lg"
          title="Start"
        >
          <Play className="ml-0.5 h-5 w-5 fill-[#0f82ff] text-[#0f82ff]" />
        </div>

        {/* State / Flowchart Cards & Rotated FlowDecision Diamonds (Images 2 & 8) */}
        {layoutNodes.map((gn) => {
          const isDecision = gn.kind === 'decision' || gn.kind === 'switch';
          const isFinal = gn.kind === 'finalState';
          const isSel = selectedId === (gn.activity?.id ?? gn.id);

          if (isDecision) {
            const centerX = gn.px + CARD_W / 2;
            return (
              <div
                key={gn.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(gn.activity ?? null, gn);
                }}
                style={{ left: centerX - 74, top: gn.py - 18, width: 148 }}
                className="absolute flex cursor-pointer flex-col items-center gap-1.5"
                title={gn.condition || gn.expression || gn.displayName}
              >
                <span className="max-w-full truncate text-center text-[11px] font-medium text-[#e2e8f0]">
                  {gn.displayName}
                </span>
                <div
                  style={{ width: DIAMOND_SIZE, height: DIAMOND_SIZE }}
                  className={`flex rotate-45 items-center justify-center rounded-[3px] border bg-[#1c2228] shadow-lg transition hover:border-[#9aa7b4] ${
                    isSel ? 'border-[#0f82ff] ring-2 ring-[#0f82ff]/40' : 'border-[#6b7785]'
                  }`}
                >
                  <span className="-rotate-45 text-[18px] leading-none font-bold text-[#0f82ff]">
                    ×
                  </span>
                </div>
              </div>
            );
          }

          return (
            <div
              key={gn.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(gn.activity ?? null, gn);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (gn.activity) onDrillDown(gn.activity);
              }}
              style={{
                left: gn.px,
                top: gn.py,
                width: CARD_W,
                minHeight: isStateMachine ? CARD_H : CARD_H
              }}
              title="Clique para inspecionar · Duplo clique para abrir os blocos internos"
              className={`absolute flex cursor-pointer flex-col overflow-hidden rounded-md border bg-[#1c2228] shadow-xl transition hover:border-[#7d8b99] ${
                isSel ? 'border-[#0f82ff] ring-2 ring-[#0f82ff]/40' : 'border-[#566370]'
              }`}
            >
              {isStateMachine ? (
                <>
                  {/* StateMachine Card Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-[#35404b] bg-[#2a333c] px-2.5 py-1.5">
                    <div className="flex min-w-0 items-center gap-2">
                      {isFinal ? (
                        <CircleDot className="h-3.5 w-3.5 shrink-0 text-[#cbd5e1]" />
                      ) : (
                        <Layers className="h-3.5 w-3.5 shrink-0 text-[#cbd5e1]" />
                      )}
                      <span className="truncate text-[12px] font-semibold text-[#f1f5f9]">
                        {gn.displayName}
                      </span>
                    </div>
                    <MoreVertical className="h-3.5 w-3.5 shrink-0 text-[#8c98a4]" />
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-2 px-3 py-2.5">
                    {gn.annotation ? (
                      <div className="flex items-start gap-1.5 text-[11px] leading-snug text-[#9aa7b4]">
                        <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7d8b99]" />
                        <span className="line-clamp-4">{gn.annotation}</span>
                      </div>
                    ) : (
                      <div className="text-[10.5px] text-[#6b7785]">{gn.activity?.tag || 'State'}</div>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#cbd5e1]">
                        <span className="flex h-4 w-4 items-center justify-center rounded-[2px] border border-emerald-500/70 bg-emerald-500/15 text-[10px] font-bold text-emerald-400">
                          →
                        </span>
                        <span>entry</span>
                      </div>
                      <span className="font-mono text-[10px] text-[#7d8b99]">
                        {gn.activity?.slots.reduce((s, sl) => s + sl.nodes.length, 0) || 0}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                /* Compact Flowchart Step Card (exact Image 8) */
                <div className="flex flex-1 flex-col justify-between px-2.5 py-2">
                  <div className="flex items-center gap-1.5 text-[#9aa7b4]">
                    {gn.activity ? getActivityIcon(gn.activity) : <Layers className="h-3.5 w-3.5" />}
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11.5px] leading-snug font-medium text-[#f1f5f9]">
                    {gn.displayName}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const StudioActivityCard: React.FC<{
  node: XamlActivityNode;
  depth: number;
  selectedId: string | null;
  collapsedMap: Record<string, boolean>;
  searchQuery: string;
  argDirections: Map<string, XamlArgument['direction']>;
  onToggleCollapse: (id: string) => void;
  onSelect: (act: XamlActivityNode) => void;
  onDrillDown: (act: XamlActivityNode) => void;
}> = ({
  node,
  depth,
  selectedId,
  collapsedMap,
  searchQuery,
  argDirections,
  onToggleCollapse,
  onSelect,
  onDrillDown
}) => {
  const fields = useMemo(() => getStudioFields(node), [node]);
  const hasChildren = node.slots.some((s) => s.nodes.length > 0) || Boolean(node.flowchart);
  const isCollapsed = Boolean(collapsedMap[node.id]);
  const isSelected = selectedId === node.id;
  const isMatch = matchesSearch(node, searchQuery);
  const isCommentOut = node.tag.toLowerCase() === 'commentout';
  const hasBlueAccent = CONTAINER_ACCENT_TAGS.has(node.tag.toLowerCase());

  // Top-level Sequence renders cleanly without an extra double box around the whole canvas (like Image 1)
  if (depth === 0 && node.tag === 'Sequence') {
    const mainNodes = node.slots.flatMap((s) => s.nodes);
    return (
      <div className="mx-auto flex w-full max-w-[660px] flex-col items-center">
        {node.annotation && (
          <div className="mb-3 flex max-w-[560px] items-start gap-2 text-[11px] leading-relaxed text-[#9aa7b4]">
            <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7d8b99]" />
            <span>{node.annotation}</span>
          </div>
        )}
        <FlowConnector withPlus />
        <div className="flex w-full flex-col items-center">
          {mainNodes.map((child, idx) => (
            <React.Fragment key={child.id}>
              {idx > 0 && <FlowConnector />}
              <StudioActivityCard
                node={child}
                depth={depth + 1}
                selectedId={selectedId}
                collapsedMap={collapsedMap}
                searchQuery={searchQuery}
                argDirections={argDirections}
                onToggleCollapse={onToggleCollapse}
                onSelect={onSelect}
                onDrillDown={onDrillDown}
              />
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelect(node);
      }}
      style={{
        borderLeftColor: hasBlueAccent ? '#1d75d8' : undefined,
        borderLeftWidth: hasBlueAccent ? 3 : 1
      }}
      className={`w-full rounded-[3px] border bg-[#1c2228] shadow-md transition ${
        depth === 1 && !hasChildren ? 'max-w-[380px]' : 'max-w-[620px]'
      } ${
        isSelected
          ? 'border-[#0f82ff] ring-1 ring-[#0f82ff]/60'
          : 'border-[#35404b] hover:border-[#4b5866]'
      } ${isMatch ? 'ring-2 ring-amber-400/80' : ''} ${isCommentOut ? 'border-dashed opacity-60' : ''}`}
    >
      {/* UiPath Studio Header Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#323c46] bg-[#272f37] px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          {getActivityIcon(node)}
          <span className="truncate text-[12px] font-semibold text-[#f1f5f9]">
            {node.displayName}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1 text-[#8c98a4]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(node);
            }}
            title={`Propriedades (${node.tag})`}
            className="rounded p-0.5 hover:bg-white/10 hover:text-white"
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
          {(hasChildren || fields.length > 0) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse(node.id);
              }}
              title={isCollapsed ? 'Expandir' : 'Recolher'}
              className="rounded p-0.5 hover:bg-white/10 hover:text-white"
            >
              {isCollapsed ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Subtle Docked Annotation (matches Image 1 & 3) */}
      {!isCollapsed && node.annotation && (
        <div className="flex items-start gap-1.5 border-b border-[#2b343d] bg-[#1a2026] px-3 py-2 text-[11px] leading-snug text-[#9aa7b4]">
          <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7d8b99]" />
          <span>{node.annotation}</span>
        </div>
      )}

      {/* Studio Expression Fields */}
      {!isCollapsed && fields.length > 0 && (
        <div className={`space-y-2 px-3 py-2.5 ${hasChildren ? 'mx-auto max-w-[380px]' : ''}`}>
          {fields.map((f, idx) => (
            <StudioFieldRow key={`${f.label}-${idx}`} field={f} argDirections={argDirections} />
          ))}
        </div>
      )}

      {/* Embedded Flowchart / StateMachine */}
      {!isCollapsed && node.flowchart && (
        <div className="border-t border-[#2b343d]">
          <StudioGraphCanvas
            graph={node.flowchart}
            selectedId={selectedId}
            onSelect={(act) => {
              if (act) onSelect(act);
            }}
            onDrillDown={onDrillDown}
          />
        </div>
      )}

      {/* Nested Slots (Vertical Studio Stack: Then / Else / Try / Catch {Exception} / Finally / Body) */}
      {!isCollapsed && node.slots.length > 0 && (
        <div className="border-t border-[#2b343d] bg-[#181e24] p-2.5">
          <div className="flex flex-col items-center space-y-2.5">
            {node.slots.map((slot, sIdx) => {
              const showSlotHeader =
                node.slots.length > 1 ||
                (slot.label !== 'Activities' && slot.label !== 'Body') ||
                node.tag.toLowerCase().startsWith('foreach');
              const catchMatch = slot.kind === 'catch' ? slot.label.match(/^Catch \((.+)\)$/) : null;

              return (
                <div
                  key={`${slot.label}-${sIdx}`}
                  className={
                    showSlotHeader
                      ? 'w-full rounded-[3px] border border-[#35404b] bg-[#1c2228]'
                      : 'flex w-full flex-col items-center'
                  }
                >
                  {showSlotHeader && (
                    <div className="flex items-center justify-between border-b border-[#323c46] bg-[#242c34] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#e2e8f0]">
                      <div className="flex items-center gap-2">
                        <CornerDownRight className="h-3.5 w-3.5 text-[#8c98a4]" />
                        {catchMatch ? (
                          <>
                            <span>Body</span>
                            <span className="rounded-[3px] bg-[#1d4e89] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#dbeafe]">
                              {'{..} '}
                              {catchMatch[1]}
                            </span>
                          </>
                        ) : (
                          <span>{slot.label}</span>
                        )}
                      </div>
                      <MoreVertical className="h-3.5 w-3.5 text-[#7d8b99]" />
                    </div>
                  )}
                  <div className={`flex w-full flex-col items-center ${showSlotHeader ? 'p-2.5' : ''}`}>
                    {slot.nodes.length === 0 ? (
                      <div className="flex flex-col items-center gap-2 py-3 text-[11px] italic text-[#7d8b99]">
                        <FlowConnector withPlus />
                        <span>Soltar atividade aqui</span>
                      </div>
                    ) : (
                      slot.nodes.map((child, cIdx) => (
                        <React.Fragment key={child.id}>
                          {cIdx > 0 ? <FlowConnector /> : <FlowConnector withPlus />}
                          <StudioActivityCard
                            node={child}
                            depth={depth + 1}
                            selectedId={selectedId}
                            collapsedMap={collapsedMap}
                            searchQuery={searchQuery}
                            argDirections={argDirections}
                            onToggleCollapse={onToggleCollapse}
                            onSelect={onSelect}
                            onDrillDown={onDrillDown}
                          />
                        </React.Fragment>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const XamlWorkflowView: React.FC<Props> = ({ xmlText, fileName }) => {
  const parsed = useMemo(() => parseUiPathXaml(xmlText, fileName), [xmlText, fileName]);
  const [viewMode, setViewMode] = useState<'blocks' | 'xml'>('blocks');
  const [search, setSearch] = useState('');
  const [selectedActivity, setSelectedActivity] = useState<XamlActivityNode | null>(null);
  const [bottomTab, setBottomTab] = useState<'none' | 'props' | 'vars' | 'args'>('none');
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState(0.9);
  const [drillStack, setDrillStack] = useState<XamlActivityNode[]>([]);

  const argDirections = useMemo(() => {
    const map = new Map<string, XamlArgument['direction']>();
    for (const a of parsed.arguments) map.set(a.name, a.direction);
    return map;
  }, [parsed.arguments]);

  const currentRoot = drillStack.length > 0 ? drillStack[drillStack.length - 1] : parsed.rootActivity;

  const toggleCollapse = (id: string) => {
    setCollapsedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllCollapsed = (collapsed: boolean) => {
    if (!currentRoot) return;
    const next: Record<string, boolean> = {};
    const walk = (n: XamlActivityNode, isRoot: boolean) => {
      if (!isRoot) next[n.id] = collapsed;
      for (const s of n.slots) {
        for (const c of s.nodes) walk(c, false);
      }
    };
    walk(currentRoot, true);
    setCollapsedMap(next);
  };

  const handleSelect = (act: XamlActivityNode) => {
    setSelectedActivity(act);
    setBottomTab('props');
  };

  const handleDrillDown = (act: XamlActivityNode) => {
    setDrillStack((prev) => [...prev, act]);
    setSelectedActivity(null);
  };

  const q = search.trim().toLowerCase();

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#161b20] text-[#e2e8f0]"
    >
      {/* Top UiPath Studio Breadcrumb & Action Bar (matches Image 1) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b343d] bg-[#1c2228] px-3 py-1.5 text-[11.5px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDrillStack([])}
            className={`truncate font-semibold transition ${
              drillStack.length === 0 ? 'text-[#f1f5f9]' : 'text-[#8c98a4] hover:text-white'
            }`}
          >
            {parsed.workflowName}
          </button>
          {drillStack.map((item, idx) => (
            <React.Fragment key={item.id}>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#6b7785]" />
              <button
                type="button"
                onClick={() => setDrillStack((prev) => prev.slice(0, idx + 1))}
                className={`truncate font-semibold transition ${
                  idx === drillStack.length - 1 ? 'text-[#f1f5f9]' : 'text-[#8c98a4] hover:text-white'
                }`}
              >
                {item.displayName}
              </button>
            </React.Fragment>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {viewMode === 'blocks' && (
            <>
              <div className="flex items-center gap-1 rounded border border-[#35404b] bg-[#151a1f] px-2 py-0.5">
                <Search className="h-3 w-3 text-[#7d8b99]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar..."
                  className="w-24 bg-transparent text-[11px] text-[#e2e8f0] outline-none placeholder:text-[#6b7785]"
                />
              </div>
              <button
                type="button"
                onClick={() => setAllCollapsed(false)}
                className="text-[11px] font-medium text-[#cbd5e1] hover:text-white"
              >
                Expandir Tudo
              </button>
              <button
                type="button"
                onClick={() => setAllCollapsed(true)}
                className="text-[11px] font-medium text-[#cbd5e1] hover:text-white"
              >
                Recolher Tudo
              </button>
            </>
          )}

          <div className="flex rounded border border-[#35404b] bg-[#151a1f] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('blocks')}
              className={`flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-[10.5px] font-medium transition ${
                viewMode === 'blocks' ? 'bg-[#1d75d8] text-white' : 'text-[#8c98a4] hover:text-white'
              }`}
            >
              <Layers className="h-3 w-3" /> Blocos
            </button>
            <button
              type="button"
              onClick={() => setViewMode('xml')}
              className={`flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-[10.5px] font-medium transition ${
                viewMode === 'xml' ? 'bg-[#1d75d8] text-white' : 'text-[#8c98a4] hover:text-white'
              }`}
            >
              <Code2 className="h-3 w-3" /> XAML
            </button>
          </div>
        </div>
      </div>

      {/* Main Designer Canvas */}
      {viewMode === 'xml' ? (
        <pre className="flex-1 overflow-auto bg-[#151a1f] p-3 font-mono text-[11px] leading-relaxed text-[#cbd5e1] select-text">
          {xmlText}
        </pre>
      ) : !parsed.ok || !currentRoot ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[#9aa7b4]">
          <AlertTriangle className="h-7 w-7 text-amber-400" />
          <div className="font-semibold text-[#f1f5f9]">Não foi possível interpretar este XAML</div>
          {parsed.error && <div className="max-w-md font-mono text-[11px] text-rose-300">{parsed.error}</div>}
          <button
            type="button"
            onClick={() => setViewMode('xml')}
            className="mt-1 rounded border border-[#3c4752] bg-[#272f37] px-3 py-1 text-[11px] text-white hover:bg-[#323c46]"
          >
            Ver XAML bruto
          </button>
        </div>
      ) : currentRoot.flowchart ? (
        <div className="relative min-h-0 flex-1 overflow-auto bg-[#161b20]">
          <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
            <StudioGraphCanvas
              graph={currentRoot.flowchart}
              selectedId={selectedActivity?.id ?? null}
              onSelect={(act) => {
                if (act) handleSelect(act);
              }}
              onDrillDown={handleDrillDown}
            />
          </div>
        </div>
      ) : (
        <div
          onClick={() => setSelectedActivity(null)}
          className="relative min-h-0 flex-1 overflow-auto p-5"
          style={{
            backgroundColor: '#161b20',
            backgroundImage: 'radial-gradient(rgba(148,163,184,0.13) 1px, transparent 1px)',
            backgroundSize: '16px 16px'
          }}
        >
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top center'
            }}
          >
            <StudioActivityCard
              node={currentRoot}
              depth={0}
              selectedId={selectedActivity?.id ?? null}
              collapsedMap={collapsedMap}
              searchQuery={q}
              argDirections={argDirections}
              onToggleCollapse={toggleCollapse}
              onSelect={handleSelect}
              onDrillDown={handleDrillDown}
            />
          </div>
        </div>
      )}

      {/* Floating Bottom-Right Studio Zoom Pill (exact Image 1) */}
      {viewMode === 'blocks' && parsed.ok && (
        <div className="pointer-events-auto absolute right-4 bottom-10 z-20 flex items-center gap-1 rounded-full border border-[#3c4752] bg-[#1c2228]/95 px-2.5 py-1 text-[11px] text-[#cbd5e1] shadow-xl backdrop-blur">
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Resetar zoom para 100%"
            className="rounded p-1 hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
            title="Diminuir zoom"
            className="rounded px-1 font-mono hover:bg-white/10"
          >
            −
          </button>
          <span className="min-w-[38px] text-center font-mono font-medium">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
            title="Aumentar zoom"
            className="rounded px-1 font-mono hover:bg-white/10"
          >
            +
          </button>
        </div>
      )}

      {/* Bottom Studio Drawer (Propriedades / Variáveis / Argumentos) */}
      {bottomTab !== 'none' && (
        <div className="h-44 shrink-0 overflow-auto border-t border-[#2b343d] bg-[#1a2026] p-2.5 text-[11px]">
          {bottomTab === 'props' && (
            selectedActivity ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between border-b border-[#2b343d] pb-1">
                  <span className="font-semibold text-[#f1f5f9]">{selectedActivity.displayName}</span>
                  <span className="font-mono text-[10px] text-[#8c98a4]">
                    {selectedActivity.tag}
                    {selectedActivity.idRef ? ` · ${selectedActivity.idRef}` : ''}
                  </span>
                </div>
                {selectedActivity.annotation && (
                  <div className="rounded border border-[#35404b] bg-[#222a32] px-2 py-1 text-[#cbd5e1]">
                    {selectedActivity.annotation}
                  </div>
                )}
                {selectedActivity.properties.length === 0 ? (
                  <div className="py-2 text-[#6b7785]">Sem propriedades adicionais neste bloco.</div>
                ) : (
                  <div className="grid grid-cols-[150px_1fr] gap-x-2 gap-y-1 font-mono text-[10.5px]">
                    {selectedActivity.properties.map((p, idx) => (
                      <React.Fragment key={`${p.name}-${idx}`}>
                        <div className="truncate text-[#8c98a4]">{p.name}</div>
                        <div className="break-all text-[#e2e8f0] select-text">{p.value}</div>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-center text-[#6b7785]">
                Clique em um bloco para inspecionar suas propriedades.
              </div>
            )
          )}

          {bottomTab === 'vars' && (
            parsed.allVariables.length === 0 ? (
              <div className="py-6 text-center text-[#6b7785]">Nenhuma variável declarada neste workflow.</div>
            ) : (
              <table className="w-full text-left font-mono text-[10.5px]">
                <thead className="border-b border-[#2b343d] text-[#8c98a4]">
                  <tr>
                    <th className="pb-1 pr-2">Nome</th>
                    <th className="pb-1 pr-2">Tipo</th>
                    <th className="pb-1 pr-2">Escopo</th>
                    <th className="pb-1">Padrão</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252e37]">
                  {parsed.allVariables.map((v, i) => (
                    <tr key={`${v.name}-${i}`}>
                      <td className="py-1 pr-2 font-semibold text-[#58a6ff]">{v.name}</td>
                      <td className="py-1 pr-2 text-[#cbd5e1]">{v.type}</td>
                      <td className="py-1 pr-2 text-[#8c98a4]">{v.scope || '—'}</td>
                      <td className="py-1 text-[#e2e8f0]">{v.defaultValue || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {bottomTab === 'args' && (
            parsed.arguments.length === 0 ? (
              <div className="py-6 text-center text-[#6b7785]">Nenhum argumento (x:Members) declarado.</div>
            ) : (
              <table className="w-full text-left font-mono text-[10.5px]">
                <thead className="border-b border-[#2b343d] text-[#8c98a4]">
                  <tr>
                    <th className="pb-1 pr-2">Nome</th>
                    <th className="pb-1 pr-2">Direção</th>
                    <th className="pb-1">Tipo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252e37]">
                  {parsed.arguments.map((a, i) => (
                    <tr key={`${a.name}-${i}`}>
                      <td className="py-1 pr-2 font-semibold text-[#58a6ff]">{a.name}</td>
                      <td className="py-1 pr-2">
                        <span className="rounded-full border border-[#4a5764] px-1.5 py-0.5 text-[9.5px] text-[#cbd5e1]">
                          {a.direction}
                        </span>
                      </td>
                      <td className="py-1 text-[#e2e8f0]">{a.type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      )}

      {/* Bottom Studio Tab Bar */}
      <div className="flex items-center gap-1 border-t border-[#2b343d] bg-[#1c2228] px-2.5 py-1 text-[11px]">
        <button
          type="button"
          onClick={() => setBottomTab((t) => (t === 'props' ? 'none' : 'props'))}
          className={`flex items-center gap-1 rounded px-2 py-0.5 transition ${
            bottomTab === 'props' ? 'bg-[#2b3540] font-semibold text-white' : 'text-[#8c98a4] hover:text-white'
          }`}
        >
          <FileText className="h-3 w-3" /> Propriedades
        </button>
        <button
          type="button"
          onClick={() => setBottomTab((t) => (t === 'vars' ? 'none' : 'vars'))}
          className={`flex items-center gap-1 rounded px-2 py-0.5 transition ${
            bottomTab === 'vars' ? 'bg-[#2b3540] font-semibold text-white' : 'text-[#8c98a4] hover:text-white'
          }`}
        >
          <Variable className="h-3 w-3 text-[#58a6ff]" /> Variáveis ({parsed.allVariables.length})
        </button>
        <button
          type="button"
          onClick={() => setBottomTab((t) => (t === 'args' ? 'none' : 'args'))}
          className={`flex items-center gap-1 rounded px-2 py-0.5 transition ${
            bottomTab === 'args' ? 'bg-[#2b3540] font-semibold text-white' : 'text-[#8c98a4] hover:text-white'
          }`}
        >
          <Layers className="h-3 w-3 text-[#58a6ff]" /> Argumentos ({parsed.arguments.length})
        </button>
      </div>
    </div>
  );
};
