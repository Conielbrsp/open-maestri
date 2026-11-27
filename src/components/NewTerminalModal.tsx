import React, { useEffect, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  BadgeCheck,
  Brain,
  FolderOpen,
  Info,
  Smartphone,
  Sparkles,
  Terminal,
  Wand2
} from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  defaultsAtom,
  newTerminalModalAtom,
  uid,
  updateActiveFloor
} from '../store/canvasStore';
import type { TerminalContent, TerminalPreset } from '../types';

const QUICK_STARTS: {
  id: TerminalPreset;
  label: string;
  command: string;
  color: string;
  icon: React.ReactNode;
}[] = [
  { id: 'claude', label: 'Claude Code', command: 'claude', color: '#f59e0b', icon: <BadgeCheck className="h-5 w-5" /> },
  { id: 'codex', label: 'Codex', command: 'codex', color: '#10b981', icon: <Brain className="h-5 w-5" /> },
  { id: 'antigravity', label: 'Antigravity', command: 'agy', color: '#3b82f6', icon: <Sparkles className="h-5 w-5" /> },
  { id: 'opencode', label: 'OpenCode', command: 'opencode', color: '#8b5cf6', icon: <Smartphone className="h-5 w-5" /> },
  { id: 'shell', label: 'Shell', command: '', color: '#64748b', icon: <Terminal className="h-5 w-5" /> }
];

const COLOR_SWATCHES = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#64748b'];

export const NewTerminalModal: React.FC = () => {
  const [modal, setModal] = useAtom(newTerminalModalAtom);
  const setAppState = useSetAtom(appStateAtom);
  const floor = useAtomValue(activeFloorAtom);
  const workspace = useAtomValue(activeWorkspaceAtom);
  const defaults = useAtomValue(defaultsAtom);

  const [tab, setTab] = useState<'detalhes' | 'aparencia' | 'agente'>('detalhes');
  const [preset, setPreset] = useState<TerminalPreset>('shell');
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [runLocation, setRunLocation] = useState<'workspace' | 'local' | 'wsl'>('workspace');
  const [cwd, setCwd] = useState('');
  const [monitorActivity, setMonitorActivity] = useState(true);
  const [isMaestro, setIsMaestro] = useState(false);
  const [color, setColor] = useState('#3b82f6');
  const [fontSize, setFontSize] = useState(13);
  const [viewMode, setViewMode] = useState<'terminal' | 'chat'>('terminal');
  const [role, setRole] = useState('');

  const editingNode = modal.editNodeId
    ? floor?.nodes.find((n) => n.id === modal.editNodeId && n.content.kind === 'terminal')
    : null;

  useEffect(() => {
    if (!modal.open) return;
    setTab('detalhes');
    if (editingNode && editingNode.content.kind === 'terminal') {
      const c = editingNode.content;
      setPreset(c.preset);
      setName(c.name);
      setCommand(c.command);
      setRunLocation(c.runLocation ?? 'workspace');
      setCwd(c.cwd);
      setMonitorActivity(c.monitorActivity ?? true);
      setIsMaestro(c.isMaestro ?? false);
      setColor(c.color);
      setFontSize(c.fontSize ?? 13);
      setViewMode(c.viewMode);
      setRole(c.role);
    } else {
      setPreset('shell');
      setName('');
      setCommand('');
      setRunLocation('workspace');
      setCwd(floor?.cwd || workspace?.rootDir || defaults.homeDir || '');
      setMonitorActivity(true);
      setIsMaestro(false);
      setColor('#3b82f6');
      setFontSize(13);
      setViewMode('terminal');
      setRole('');
    }
  }, [modal.open, editingNode, floor?.cwd, workspace?.rootDir, defaults.homeDir]);

  if (!modal.open) return null;

  const close = () => setModal({ open: false, editNodeId: null, spawnAt: null });

  const applyQuickStart = (q: (typeof QUICK_STARTS)[number]) => {
    setPreset(q.id);
    setCommand(q.command);
    setColor(q.color);
    if (!name.trim() || QUICK_STARTS.some((x) => x.label === name.trim())) {
      setName(q.label);
    }
  };

  const browseDir = async () => {
    const picked = await window.openMaestri?.dialog.pickDirectory();
    if (picked) setCwd(picked);
  };

  const handleSave = () => {
    const finalName = name.trim() || QUICK_STARTS.find((q) => q.id === preset)?.label || 'Terminal';
    const finalCwd = cwd.trim() || floor?.cwd || workspace?.rootDir || defaults.homeDir;

    if (editingNode && editingNode.content.kind === 'terminal') {
      setAppState((prev) =>
        updateActiveFloor(prev, (fl) => ({
          ...fl,
          nodes: fl.nodes.map((n) =>
            n.id === editingNode.id && n.content.kind === 'terminal'
              ? {
                  ...n,
                  content: {
                    ...n.content,
                    name: finalName,
                    preset,
                    command: command.trim(),
                    runLocation,
                    cwd: finalCwd,
                    monitorActivity,
                    isMaestro,
                    color,
                    fontSize,
                    viewMode,
                    role
                  }
                }
              : n
          )
        }))
      );
    } else {
      const cam = floor?.camera ?? { x: 0, y: 0, zoom: 1 };
      const pos = modal.spawnAt ?? {
        x: Math.round(cam.x + 160 + ((floor?.nodes.length ?? 0) % 5) * 28),
        y: Math.round(cam.y + 110 + ((floor?.nodes.length ?? 0) % 5) * 28)
      };
      const newContent: TerminalContent = {
        kind: 'terminal',
        name: finalName,
        preset,
        command: command.trim(),
        cwd: finalCwd,
        runLocation,
        monitorActivity,
        isMaestro,
        fontSize,
        role,
        color,
        viewMode,
        chatHistory: []
      };
      setAppState((prev) =>
        updateActiveFloor(prev, (fl) => ({
          ...fl,
          nodes: [
            ...fl.nodes,
            {
              id: uid('node'),
              zIndex: fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1,
              frame: { x: pos.x, y: pos.y, width: 540, height: 350 },
              content: newContent
            }
          ]
        }))
      );
    }
    close();
  };

  return (
    <div
      onClick={close}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[460px] max-w-[94vw] overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          background: '#1c1c1e',
          borderColor: 'rgba(255,255,255,0.12)',
          color: '#f4f4f5'
        }}
      >
        {/* Top Sheet Header */}
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '0.5px solid rgba(255,255,255,0.1)' }}
        >
          <button
            type="button"
            onClick={close}
            className="text-[13px] font-medium text-[#0a84ff] hover:opacity-80"
          >
            Cancelar
          </button>
          <h2 className="text-[14px] font-semibold tracking-tight text-white">
            {editingNode ? 'Editar Terminal' : 'Novo Terminal'}
          </h2>
          <button
            type="button"
            onClick={handleSave}
            className="text-[13px] font-semibold text-[#0a84ff] hover:opacity-80"
          >
            {editingNode ? 'Salvar' : 'Criar'}
          </button>
        </div>

        <div className="space-y-4 p-4">
          {/* INÍCIO RÁPIDO */}
          <div>
            <div className="mb-2 text-[10.5px] font-semibold tracking-wider text-zinc-400 uppercase">
              INÍCIO RÁPIDO
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {QUICK_STARTS.map((q) => {
                const active = preset === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => applyQuickStart(q)}
                    className={`flex flex-col items-center gap-1.5 rounded-xl py-2 transition ${
                      active ? 'bg-white/12 text-white ring-1 ring-[#0a84ff]/70' : 'text-zinc-300 hover:bg-white/6'
                    }`}
                  >
                    {q.icon}
                    <span className="text-[11px] font-medium">{q.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Segmented Tabs: Detalhes | Aparência | Agente */}
          <div className="grid grid-cols-3 rounded-lg bg-black/35 p-0.5 text-[12px] font-medium">
            {(['detalhes', 'aparencia', 'agente'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-md py-1.5 capitalize transition ${
                  tab === t ? 'bg-[#323236] text-white shadow-xs' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t === 'detalhes' ? 'Detalhes' : t === 'aparencia' ? 'Aparência' : 'Agente'}
              </button>
            ))}
          </div>

          {/* Tab 1: Detalhes */}
          {tab === 'detalhes' && (
            <div className="space-y-3.5 text-[12.5px]">
              <div>
                <label className="mb-1.5 block text-zinc-300">Nome do Terminal</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nome do terminal"
                  className="w-full rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-[#0a84ff]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-zinc-300">Comando</label>
                <input
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder="ex: claude, codex, ou deixe vazio para shell"
                  className="w-full rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 font-mono text-[12px] text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-[#0a84ff]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-3">
                  <label className="text-zinc-300">Executa em</label>
                  <select
                    value={runLocation}
                    onChange={(e) => setRunLocation(e.target.value as 'workspace' | 'local' | 'wsl')}
                    className="rounded-lg border border-white/12 bg-[#26262a] px-3 py-1.5 text-[12px] text-zinc-100 outline-none focus:border-[#0a84ff]"
                  >
                    <option value="workspace">Padrão do Espaço de Trabalho</option>
                    <option value="local">Local (Windows)</option>
                    <option value="wsl">WSL (Linux)</option>
                  </select>
                </div>
                <div className="mt-1 text-[11px] text-zinc-400">
                  {runLocation === 'wsl' ? 'WSL' : 'Local'}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-zinc-300">Diretório de Trabalho</label>
                <div className="flex items-center gap-2">
                  <input
                    value={cwd}
                    onChange={(e) => setCwd(e.target.value)}
                    placeholder="ex. ~/projeto ou /home/usuario/projeto"
                    className="min-w-0 flex-1 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 font-mono text-[11.5px] text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-[#0a84ff]"
                  />
                  <button
                    type="button"
                    onClick={browseDir}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-2 text-[12px] text-zinc-200 hover:bg-white/10"
                  >
                    <FolderOpen className="h-3.5 w-3.5" /> Procurar...
                  </button>
                </div>
              </div>

              {/* Toggle: Monitorar Atividade */}
              <div className="flex items-center justify-between gap-4 pt-1">
                <div>
                  <div className="font-semibold text-white">Monitorar Atividade</div>
                  <div className="text-[11px] text-zinc-400">
                    Detecta a saída do terminal e avisa quando o trabalho termina.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={monitorActivity}
                  onClick={() => setMonitorActivity((v) => !v)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    monitorActivity ? 'bg-[#0a84ff]' : 'bg-zinc-600'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      monitorActivity ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle: Maestro */}
              <div className="flex items-center justify-between gap-4 pt-1">
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    Maestro
                    <Wand2 className="h-3.5 w-3.5 text-[#0a84ff]" />
                    <Info className="h-3.5 w-3.5 text-zinc-500" />
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Promove este terminal a maestro, capaz de reger o restante do canvas.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isMaestro}
                  onClick={() => setIsMaestro((v) => !v)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    isMaestro ? 'bg-[#0a84ff]' : 'bg-zinc-600'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      isMaestro ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Aparência */}
          {tab === 'aparencia' && (
            <div className="space-y-4 text-[12.5px]">
              <div>
                <label className="mb-2 block text-zinc-300">Cor de Destaque</label>
                <div className="flex items-center gap-2">
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-6 w-6 rounded-full transition-transform hover:scale-110 ${
                        color === c ? 'scale-110 ring-2 ring-white' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-zinc-300">
                  <span>Tamanho da Fonte</span>
                  <span className="font-mono text-zinc-400">{fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={11}
                  max={20}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full accent-[#0a84ff]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-zinc-300">Modo Inicial</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['terminal', 'chat'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setViewMode(m)}
                      className={`rounded-lg border py-2 text-xs font-medium capitalize ${
                        viewMode === m
                          ? 'border-[#0a84ff] bg-[#0a84ff]/15 text-white'
                          : 'border-white/10 bg-white/[0.03] text-zinc-400'
                      }`}
                    >
                      {m === 'terminal' ? 'Terminal' : 'Modo Chat'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Agente */}
          {tab === 'agente' && (
            <div className="space-y-3 text-[12.5px]">
              <div>
                <label className="mb-1.5 block text-zinc-300">Papel / Instruções do Agente (Role)</label>
                <textarea
                  rows={5}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Ex.: Você é o revisor de código deste projeto. Analise diffs e reporte findings ao Maestro."
                  className="w-full resize-none rounded-lg border border-white/12 bg-white/[0.04] p-3 text-xs leading-relaxed text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-[#0a84ff]"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
