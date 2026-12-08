import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Box,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Code2,
  Database,
  FileText,
  GitBranch,
  Layers,
  MessageSquare,
  MousePointerClick,
  Play,
  Search,
  StickyNote,
  Variable,
  Workflow
} from 'lucide-react';
import {
  parseUiPathXaml,
  type FlowchartGraph,
  type FlowchartGraphNode,
  type XamlActivityNode,
  type XamlCategory
} from '../lib/xamlParser';

interface Props {
  xmlText: string;
  fileName: string;
}

const CATEGORY_STYLE: Record<
  XamlCategory,
  { accent: string; bg: string; badge: string; icon: React.ReactNode }
> = {
  control: {
    accent: '#3b82f6',
    bg: 'rgba(59, 130, 246, 0.08)',
    badge: 'text-blue-300 bg-blue-500/15 border-blue-500/30',
    icon: <GitBranch className="h-3.5 w-3.5 text-blue-400" />
  },
  flowchart: {
    accent: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.08)',
    badge: 'text-purple-300 bg-purple-500/15 border-purple-500/30',
    icon: <Workflow className="h-3.5 w-3.5 text-purple-400" />
  },
  statemachine: {
    accent: '#8b5cf6',
    bg: 'rgba(139, 92, 246, 0.08)',
    badge: 'text-violet-300 bg-violet-500/15 border-violet-500/30',
    icon: <CircleDot className="h-3.5 w-3.5 text-violet-400" />
  },
  error: {
    accent: '#f43f5e',
    bg: 'rgba(244, 63, 94, 0.08)',
    badge: 'text-rose-300 bg-rose-500/15 border-rose-500/30',
    icon: <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
  },
  ui: {
    accent: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.08)',
    badge: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30',
    icon: <MousePointerClick className="h-3.5 w-3.5 text-cyan-400" />
  },
  data: {
    accent: '#10b981',
    bg: 'rgba(16, 185, 129, 0.08)',
    badge: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
    icon: <Database className="h-3.5 w-3.5 text-emerald-400" />
  },
  invoke: {
    accent: '#f97316',
    bg: 'rgba(249, 115, 22, 0.08)',
    badge: 'text-orange-300 bg-orange-500/15 border-orange-500/30',
    icon: <Play className="h-3.5 w-3.5 text-orange-400" />
  },
  log: {
    accent: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.08)',
    badge: 'text-slate-300 bg-slate-500/15 border-slate-500/30',
    icon: <MessageSquare className="h-3.5 w-3.5 text-slate-300" />
  },
  comment: {
    accent: '#eab308',
    bg: 'rgba(234, 179, 8, 0.06)',
    badge: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
    icon: <StickyNote className="h-3.5 w-3.5 text-amber-400" />
  },
  other: {
    accent: '#71717a',
    bg: 'rgba(113, 113, 122, 0.08)',
    badge: 'text-zinc-300 bg-zinc-500/15 border-zinc-500/30',
    icon: <Box className="h-3.5 w-3.5 text-zinc-400" />
  }
};

function getQuickSummary(node: XamlActivityNode): string | null {
  const byName = new Map(node.properties.map((p) => [p.name.toLowerCase(), p.value]));
  const tag = node.tag.toLowerCase();

  if (tag === 'assign') {
    const to = byName.get('to');
    const val = byName.get('value');
    if (to || val) return `${to || '?'} = ${val || '?'}`;
  }
  if (tag === 'multipleassign') {
    return byName.get('assigns') || null;
  }
  if (tag === 'if' || tag === 'while' || tag === 'dowhile' || tag === 'interruptiblewhile' || tag === 'interruptibledowhile') {
    const cond = byName.get('condition');
    if (cond) return `Condição: ${cond}`;
  }
  if (tag === 'switch') {
    const expr = byName.get('expression');
    if (expr) return `Switch (${expr})`;
  }
  if (tag === 'foreach' || tag === 'foreachrow' || tag === 'foreachrowindatatable') {
    const values = byName.get('values') || byName.get('datatable');
    if (values) return `Em: ${values}`;
  }
  if (tag === 'logmessage') {
    const lvl = byName.get('level');
    const msg = byName.get('message');
    if (msg) return lvl ? `[${lvl}] ${msg}` : msg;
  }
  if (tag === 'writeline') {
    return byName.get('text') || null;
  }
  if (tag.includes('invokeworkflow')) {
    return byName.get('workflowfilename') || null;
  }
  if (tag === 'delay') {
    return byName.get('duration') || null;
  }
  if (tag === 'comment') {
    return byName.get('text') || null;
  }
  const firstProp =
    byName.get('text') ||
    byName.get('url') ||
    byName.get('workbookpath') ||
    byName.get('filename') ||
    byName.get('expression') ||
    byName.get('condition');
  return firstProp || null;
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

const FlowchartCanvas: React.FC<{
  graph: FlowchartGraph;
  selectedId: string | null;
  onSelect: (act: XamlActivityNode | null, graphNode?: FlowchartGraphNode) => void;
}> = ({ graph, selectedId, onSelect }) => {
  const { minX, minY, width, height } = useMemo(() => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const n of graph.nodes) {
      x0 = Math.min(x0, n.x);
      y0 = Math.min(y0, n.y);
      x1 = Math.max(x1, n.x + 210);
      y1 = Math.max(y1, n.y + 90);
    }
    if (!Number.isFinite(x0)) return { minX: 0, minY: 0, width: 640, height: 360 };
    return {
      minX: x0 - 40,
      minY: y0 - 80,
      width: Math.max(640, x1 - x0 + 120),
      height: Math.max(360, y1 - y0 + 160)
    };
  }, [graph]);

  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);
  const startTarget = graph.startNodeId ? nodeMap.get(graph.startNodeId) : graph.nodes[0];
  const startX = startTarget ? startTarget.x - minX + 95 : width / 2;
  const startY = 22;

  return (
    <div
      className="relative overflow-auto rounded-xl border border-white/10"
      style={{
        minHeight: 360,
        backgroundColor: '#151519',
        backgroundImage:
          'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
        backgroundSize: '18px 18px'
      }}
    >
      <div className="relative" style={{ width, height }}>
        {/* SVG Edges */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <marker id="xaml-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#71717a" />
            </marker>
            <marker id="xaml-arrow-true" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
            </marker>
            <marker id="xaml-arrow-false" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
            </marker>
          </defs>

          {/* Start -> First node */}
          {startTarget && (
            <line
              x1={startX}
              y1={startY + 18}
              x2={startTarget.x - minX + 95}
              y2={startTarget.y - minY}
              stroke="#10b981"
              strokeWidth={1.8}
              markerEnd="url(#xaml-arrow-true)"
            />
          )}

          {graph.links.map((lk, idx) => {
            const a = nodeMap.get(lk.fromId);
            const b = nodeMap.get(lk.toId);
            if (!a || !b) return null;
            const x1 = a.x - minX + 95;
            const y1 = a.y - minY + 58;
            const x2 = b.x - minX + 95;
            const y2 = b.y - minY;
            const midY = (y1 + y2) / 2;
            const stroke =
              lk.kind === 'True' ? '#10b981' : lk.kind === 'False' ? '#f43f5e' : '#71717a';
            const marker =
              lk.kind === 'True'
                ? 'url(#xaml-arrow-true)'
                : lk.kind === 'False'
                  ? 'url(#xaml-arrow-false)'
                  : 'url(#xaml-arrow)';
            return (
              <g key={`${lk.fromId}-${lk.toId}-${idx}`}>
                <path
                  d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={1.6}
                  markerEnd={marker}
                />
                {lk.label && (
                  <text
                    x={(x1 + x2) / 2}
                    y={midY - 4}
                    textAnchor="middle"
                    fill={stroke}
                    fontSize={10}
                    fontWeight={600}
                  >
                    {lk.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Start Circle */}
        <div
          style={{ left: startX - 24, top: startY - 12 }}
          className="absolute flex h-7 w-12 items-center justify-center rounded-full border border-emerald-400/60 bg-emerald-500/20 text-[10px] font-bold text-emerald-300 shadow"
        >
          Start
        </div>

        {/* Flowchart Nodes */}
        {graph.nodes.map((gn) => {
          const isDecision = gn.kind === 'decision' || gn.kind === 'switch';
          const isFinal = gn.kind === 'finalState';
          const isSel = selectedId === (gn.activity?.id ?? gn.id);
          const style = gn.activity ? CATEGORY_STYLE[gn.activity.category] : CATEGORY_STYLE.flowchart;

          return (
            <button
              key={gn.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(gn.activity ?? null, gn);
              }}
              style={{
                left: gn.x - minX,
                top: gn.y - minY,
                width: 190,
                borderLeftColor: isDecision ? '#f59e0b' : isFinal ? '#f43f5e' : style.accent
              }}
              className={`absolute flex flex-col gap-0.5 rounded-lg border border-white/12 border-l-[3px] bg-[#222228] px-2.5 py-2 text-left shadow-lg transition hover:bg-[#2a2a32] ${
                isSel ? 'ring-2 ring-[#0a84ff]' : ''
              }`}
            >
              <div className="flex items-center gap-1.5">
                {isDecision ? (
                  <GitBranch className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                ) : (
                  style.icon
                )}
                <span className="truncate text-[11.5px] font-semibold text-zinc-100">
                  {gn.displayName}
                </span>
              </div>
              {gn.condition && (
                <div className="truncate font-mono text-[10px] text-amber-300/90">{gn.condition}</div>
              )}
              {gn.expression && (
                <div className="truncate font-mono text-[10px] text-purple-300/90">{gn.expression}</div>
              )}
              {gn.activity && (
                <div className="truncate text-[10px] text-zinc-400">
                  {gn.activity.tag}
                  {gn.activity.slots.length > 0 ? ` · ${gn.activity.slots.reduce((s, sl) => s + sl.nodes.length, 0)} blocos` : ''}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const ActivityBlock: React.FC<{
  node: XamlActivityNode;
  depth: number;
  selectedId: string | null;
  collapsedMap: Record<string, boolean>;
  searchQuery: string;
  onToggleCollapse: (id: string) => void;
  onSelect: (act: XamlActivityNode) => void;
}> = ({ node, depth, selectedId, collapsedMap, searchQuery, onToggleCollapse, onSelect }) => {
  const style = CATEGORY_STYLE[node.category];
  const hasChildren = node.slots.some((s) => s.nodes.length > 0) || Boolean(node.flowchart);
  const isCollapsed = Boolean(collapsedMap[node.id]);
  const isSelected = selectedId === node.id;
  const isMatch = matchesSearch(node, searchQuery);
  const summary = getQuickSummary(node);
  const isCommentOut = node.tag.toLowerCase() === 'commentout';

  // Special side-by-side layout for If (Then / Else)
  const isIfLike =
    node.tag.toLowerCase() === 'if' &&
    node.slots.some((s) => s.kind === 'then') &&
    node.slots.some((s) => s.kind === 'else') &&
    !node.slots.some((s) => s.kind === 'elseif');

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelect(node);
      }}
      style={{ borderLeftColor: style.accent }}
      className={`rounded-xl border border-white/10 border-l-[3px] bg-[#1e1e23] transition ${
        isSelected ? 'ring-2 ring-[#0a84ff]' : 'hover:border-white/20'
      } ${isMatch ? 'ring-2 ring-amber-400/80' : ''} ${isCommentOut ? 'border-dashed opacity-60' : ''}`}
    >
      {/* Block Header */}
      <div
        className="flex cursor-pointer items-center gap-2 rounded-t-xl px-2.5 py-2"
        style={{ background: style.bg }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(node.id);
            }}
            className="rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}

        <span className="shrink-0">{style.icon}</span>
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-zinc-100">
          {node.displayName}
        </span>

        {node.variables.length > 0 && (
          <span
            title={`${node.variables.length} variável(is) neste escopo`}
            className="flex shrink-0 items-center gap-0.5 rounded bg-white/8 px-1.5 py-0.5 font-mono text-[9.5px] text-zinc-300"
          >
            <Variable className="h-2.5 w-2.5 text-emerald-400" />
            {node.variables.length}
          </span>
        )}

        <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${style.badge}`}>
          {node.tag}
        </span>
      </div>

      {/* Annotation Strip (UiPath Studio docked note) */}
      {node.annotation && (
        <div className="border-t border-amber-400/15 bg-amber-400/[0.07] px-3 py-1.5 text-[11px] leading-snug text-amber-200/90">
          {node.annotation}
        </div>
      )}

      {/* Inline Expression Summary */}
      {summary && (
        <div className="border-t border-white/6 bg-[#17171b] px-3 py-1.5 font-mono text-[11px] text-zinc-300">
          <span className="break-all">{summary}</span>
        </div>
      )}

      {/* Flowchart 2D Graph */}
      {!isCollapsed && node.flowchart && (
        <div className="border-t border-white/8 p-2.5">
          <FlowchartCanvas
            graph={node.flowchart}
            selectedId={selectedId}
            onSelect={(act) => {
              if (act) onSelect(act);
            }}
          />
        </div>
      )}

      {/* Nested Slots */}
      {!isCollapsed && node.slots.length > 0 && (
        <div className="border-t border-white/8 p-2.5">
          {isIfLike ? (
            <div className="grid grid-cols-2 gap-2.5">
              {node.slots.map((slot, sIdx) => (
                <div
                  key={`${slot.label}-${sIdx}`}
                  className="rounded-lg border border-white/8 bg-[#16161a] p-2"
                >
                  <div
                    className={`mb-2 text-[10.5px] font-bold tracking-wide uppercase ${
                      slot.kind === 'then' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {slot.label}
                  </div>
                  {slot.nodes.length === 0 ? (
                    <div className="py-3 text-center text-[10.5px] text-zinc-600">Vazio</div>
                  ) : (
                    <div className="flex flex-col">
                      {slot.nodes.map((child, cIdx) => (
                        <React.Fragment key={child.id}>
                          {cIdx > 0 && (
                            <div className="flex justify-center py-1 text-zinc-600">
                              <ArrowDown className="h-3.5 w-3.5" />
                            </div>
                          )}
                          <ActivityBlock
                            node={child}
                            depth={depth + 1}
                            selectedId={selectedId}
                            collapsedMap={collapsedMap}
                            searchQuery={searchQuery}
                            onToggleCollapse={onToggleCollapse}
                            onSelect={onSelect}
                          />
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {node.slots.map((slot, sIdx) => {
                const showSlotHeader =
                  node.slots.length > 1 ||
                  (slot.label !== 'Activities' && slot.label !== 'Body');
                const slotTone =
                  slot.kind === 'try'
                    ? 'text-sky-400'
                    : slot.kind === 'catch'
                      ? 'text-rose-400'
                      : slot.kind === 'finally'
                        ? 'text-emerald-400'
                        : slot.kind === 'then'
                          ? 'text-emerald-400'
                          : slot.kind === 'else' || slot.kind === 'elseif'
                            ? 'text-amber-400'
                            : 'text-zinc-400';

                return (
                  <div
                    key={`${slot.label}-${sIdx}`}
                    className={
                      showSlotHeader
                        ? 'rounded-lg border border-white/8 bg-[#16161a] p-2'
                        : ''
                    }
                  >
                    {showSlotHeader && (
                      <div className={`mb-2 text-[10.5px] font-bold tracking-wide uppercase ${slotTone}`}>
                        {slot.label}
                      </div>
                    )}
                    {slot.nodes.length === 0 ? (
                      <div className="py-2 text-center text-[10.5px] text-zinc-600">Vazio</div>
                    ) : (
                      <div className="flex flex-col">
                        {slot.nodes.map((child, cIdx) => (
                          <React.Fragment key={child.id}>
                            {cIdx > 0 && (
                              <div className="flex justify-center py-1 text-zinc-600">
                                <ArrowDown className="h-3.5 w-3.5" />
                              </div>
                            )}
                            <ActivityBlock
                              node={child}
                              depth={depth + 1}
                              selectedId={selectedId}
                              collapsedMap={collapsedMap}
                              searchQuery={searchQuery}
                              onToggleCollapse={onToggleCollapse}
                              onSelect={onSelect}
                            />
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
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

  const toggleCollapse = (id: string) => {
    setCollapsedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllCollapsed = (collapsed: boolean) => {
    if (!parsed.rootActivity) return;
    const next: Record<string, boolean> = {};
    const walk = (n: XamlActivityNode, isRoot: boolean) => {
      if (!isRoot) next[n.id] = collapsed;
      for (const s of n.slots) {
        for (const c of s.nodes) walk(c, false);
      }
    };
    walk(parsed.rootActivity, true);
    setCollapsedMap(next);
  };

  const handleSelect = (act: XamlActivityNode) => {
    setSelectedActivity(act);
    setBottomTab('props');
  };

  const q = search.trim().toLowerCase();

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="flex h-full w-full flex-col overflow-hidden bg-[#141418] text-zinc-100"
    >
      {/* Top Studio Workflow Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#1b1b20] px-3 py-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex items-center gap-1 rounded-md bg-orange-500/15 px-2 py-0.5 font-semibold text-orange-300 ring-1 ring-orange-500/30">
            <Workflow className="h-3 w-3" />
            {parsed.rootKind}
          </span>
          <span className="truncate font-semibold text-zinc-200">{parsed.workflowName}</span>
          <span className="shrink-0 font-mono text-[10px] text-zinc-400">
            {parsed.totalActivities} blocos
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {viewMode === 'blocks' && (
            <>
              <div className="flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 ring-1 ring-white/10">
                <Search className="h-3 w-3 text-zinc-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar..."
                  className="w-24 bg-transparent text-[11px] text-zinc-100 outline-none placeholder:text-zinc-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setAllCollapsed(false)}
                title="Expandir todos os blocos"
                className="rounded px-1.5 py-0.5 text-[10.5px] text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                Expandir
              </button>
              <button
                type="button"
                onClick={() => setAllCollapsed(true)}
                title="Recolher blocos internos"
                className="rounded px-1.5 py-0.5 text-[10.5px] text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                Recolher
              </button>
            </>
          )}

          <div className="flex rounded-lg bg-white/[0.06] p-0.5 ring-1 ring-white/10">
            <button
              type="button"
              onClick={() => setViewMode('blocks')}
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition ${
                viewMode === 'blocks' ? 'bg-[#0a84ff] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Layers className="h-3 w-3" /> Blocos
            </button>
            <button
              type="button"
              onClick={() => setViewMode('xml')}
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition ${
                viewMode === 'xml' ? 'bg-[#0a84ff] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Code2 className="h-3 w-3" /> XAML
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {viewMode === 'xml' ? (
        <pre className="flex-1 overflow-auto bg-[#141418] p-3 font-mono text-[11px] leading-relaxed text-zinc-200 select-text">
          {xmlText}
        </pre>
      ) : !parsed.ok || !parsed.rootActivity ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-zinc-400">
          <AlertTriangle className="h-7 w-7 text-amber-400" />
          <div className="font-semibold text-zinc-200">Não foi possível interpretar este XAML</div>
          {parsed.error && <div className="max-w-md font-mono text-[11px] text-rose-300">{parsed.error}</div>}
          <button
            type="button"
            onClick={() => setViewMode('xml')}
            className="mt-1 rounded-full bg-white/10 px-3 py-1 text-[11px] text-zinc-200 hover:bg-white/15"
          >
            Ver XAML bruto
          </button>
        </div>
      ) : (
        <div
          onClick={() => setSelectedActivity(null)}
          className="flex-1 overflow-auto p-4"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)',
            backgroundSize: '16px 16px'
          }}
        >
          <div className="mx-auto max-w-3xl">
            <ActivityBlock
              node={parsed.rootActivity}
              depth={0}
              selectedId={selectedActivity?.id ?? null}
              collapsedMap={collapsedMap}
              searchQuery={q}
              onToggleCollapse={toggleCollapse}
              onSelect={handleSelect}
            />
          </div>
        </div>
      )}

      {/* Bottom UiPath Studio Drawer (Propriedades / Variáveis / Argumentos) */}
      {bottomTab !== 'none' && (
        <div className="h-44 shrink-0 overflow-auto border-t border-white/10 bg-[#18181d] p-2.5 text-[11px]">
          {bottomTab === 'props' && (
            selectedActivity ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between border-b border-white/8 pb-1">
                  <span className="font-semibold text-zinc-100">{selectedActivity.displayName}</span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {selectedActivity.tag}
                    {selectedActivity.idRef ? ` · ${selectedActivity.idRef}` : ''}
                  </span>
                </div>
                {selectedActivity.annotation && (
                  <div className="rounded bg-amber-400/10 px-2 py-1 text-amber-200">
                    {selectedActivity.annotation}
                  </div>
                )}
                {selectedActivity.properties.length === 0 ? (
                  <div className="py-2 text-zinc-500">Sem propriedades adicionais neste bloco.</div>
                ) : (
                  <div className="grid grid-cols-[140px_1fr] gap-x-2 gap-y-1 font-mono text-[10.5px]">
                    {selectedActivity.properties.map((p, idx) => (
                      <React.Fragment key={`${p.name}-${idx}`}>
                        <div className="truncate text-zinc-400">{p.name}</div>
                        <div className="break-all text-zinc-200 select-text">{p.value}</div>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-center text-zinc-500">Clique em um bloco para inspecionar suas propriedades.</div>
            )
          )}

          {bottomTab === 'vars' && (
            parsed.allVariables.length === 0 ? (
              <div className="py-6 text-center text-zinc-500">Nenhuma variável declarada neste workflow.</div>
            ) : (
              <table className="w-full text-left font-mono text-[10.5px]">
                <thead className="border-b border-white/10 text-zinc-400">
                  <tr>
                    <th className="pb-1 pr-2">Nome</th>
                    <th className="pb-1 pr-2">Tipo</th>
                    <th className="pb-1 pr-2">Escopo</th>
                    <th className="pb-1">Padrão</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {parsed.allVariables.map((v, i) => (
                    <tr key={`${v.name}-${i}`}>
                      <td className="py-1 pr-2 font-semibold text-emerald-300">{v.name}</td>
                      <td className="py-1 pr-2 text-sky-300">{v.type}</td>
                      <td className="py-1 pr-2 text-zinc-400">{v.scope || '—'}</td>
                      <td className="py-1 text-zinc-300">{v.defaultValue || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {bottomTab === 'args' && (
            parsed.arguments.length === 0 ? (
              <div className="py-6 text-center text-zinc-500">Nenhum argumento (x:Members) declarado neste workflow.</div>
            ) : (
              <table className="w-full text-left font-mono text-[10.5px]">
                <thead className="border-b border-white/10 text-zinc-400">
                  <tr>
                    <th className="pb-1 pr-2">Nome</th>
                    <th className="pb-1 pr-2">Direção</th>
                    <th className="pb-1">Tipo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {parsed.arguments.map((a, i) => (
                    <tr key={`${a.name}-${i}`}>
                      <td className="py-1 pr-2 font-semibold text-orange-300">{a.name}</td>
                      <td className="py-1 pr-2">
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] text-zinc-200">
                          {a.direction}
                        </span>
                      </td>
                      <td className="py-1 text-sky-300">{a.type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      )}

      {/* Bottom Studio Tab Bar */}
      <div className="flex items-center gap-1 border-t border-white/10 bg-[#1b1b20] px-2.5 py-1 text-[11px]">
        <button
          type="button"
          onClick={() => setBottomTab((t) => (t === 'props' ? 'none' : 'props'))}
          className={`flex items-center gap-1 rounded px-2 py-0.5 transition ${
            bottomTab === 'props' ? 'bg-white/12 font-semibold text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <FileText className="h-3 w-3" /> Propriedades
        </button>
        <button
          type="button"
          onClick={() => setBottomTab((t) => (t === 'vars' ? 'none' : 'vars'))}
          className={`flex items-center gap-1 rounded px-2 py-0.5 transition ${
            bottomTab === 'vars' ? 'bg-white/12 font-semibold text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Variable className="h-3 w-3 text-emerald-400" /> Variáveis ({parsed.allVariables.length})
        </button>
        <button
          type="button"
          onClick={() => setBottomTab((t) => (t === 'args' ? 'none' : 'args'))}
          className={`flex items-center gap-1 rounded px-2 py-0.5 transition ${
            bottomTab === 'args' ? 'bg-white/12 font-semibold text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Layers className="h-3 w-3 text-orange-400" /> Argumentos ({parsed.arguments.length})
        </button>
      </div>
    </div>
  );
};
