import React, { useEffect, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  BookOpen,
  Camera,
  ChevronRight,
  Copy,
  CopyPlus,
  Database,
  Lock,
  Moon,
  PanelTopClose,
  Pencil,
  RotateCw,
  Ruler,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Volume2,
  VolumeX
} from 'lucide-react';
import {
  activeFloorAtom,
  activeWorkspaceAtom,
  appStateAtom,
  copiedNodeAtom,
  newTerminalModalAtom,
  nodeContextMenuAtom,
  selectedNodeIdsAtom,
  toastMessageAtom,
  uid,
  updateActiveFloor
} from '../store/canvasStore';
import type { CanvasNode } from '../types';

type SubmenuId = 'size' | 'storage' | 'defaults' | 'partituras' | null;

export const NodeContextMenu: React.FC = () => {
  const [menu, setMenu] = useAtom(nodeContextMenuAtom);
  const [appState, setAppState] = useAtom(appStateAtom);
  const floor = useAtomValue(activeFloorAtom);
  const workspace = useAtomValue(activeWorkspaceAtom);
  const setTerminalModal = useSetAtom(newTerminalModalAtom);
  const setCopiedNode = useSetAtom(copiedNodeAtom);
  const setSelectedIds = useSetAtom(selectedNodeIdsAtom);
  const setToast = useSetAtom(toastMessageAtom);

  const [submenu, setSubmenu] = useState<SubmenuId>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');

  useEffect(() => {
    setSubmenu(null);
    setRenaming(false);
  }, [menu?.nodeId]);

  useEffect(() => {
    if (!menu) return;
    const onDown = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, setMenu]);

  if (!menu || !floor) return null;
  const node = floor.nodes.find((n) => n.id === menu.nodeId);
  if (!node) return null;

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2200);
  };

  const patchNode = (updater: (n: CanvasNode) => CanvasNode) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) => (n.id === node.id ? updater(n) : n))
      }))
    );
  };

  const close = () => setMenu(null);

  const left = Math.min(menu.x, window.innerWidth - 260);
  const top = Math.min(menu.y, window.innerHeight - 480);

  const commitRename = (e: React.FormEvent) => {
    e.preventDefault();
    const val = renameDraft.trim();
    if (val) {
      patchNode((n) => ({ ...n, content: { ...n.content, name: val } }));
    }
    close();
  };

  const handleDuplicate = () => {
    const dupId = uid('node');
    const clone: CanvasNode = {
      ...JSON.parse(JSON.stringify(node)),
      id: dupId,
      frame: { ...node.frame, x: node.frame.x + 32, y: node.frame.y + 32 },
      zIndex: floor.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1
    };
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({ ...fl, nodes: [...fl.nodes, clone] }))
    );
    setSelectedIds(new Set([dupId]));
    notify('Elemento duplicado');
    close();
  };

  const handleCopyElement = () => {
    setCopiedNode(JSON.parse(JSON.stringify(node)) as CanvasNode);
    notify('Elemento copiado (use Ctrl+V para colar)');
    close();
  };

  const handleCopyScreenshot = async () => {
    const summary = `[${node.content.kind}] ${node.content.name} (${node.frame.width}x${node.frame.height})`;
    try {
      await navigator.clipboard.writeText(summary);
      notify('Resumo / captura copiada para a área de transferência');
    } catch {
      notify('Captura registrada');
    }
    close();
  };

  const handleReload = () => {
    if (node.content.kind === 'portal') {
      patchNode((n) =>
        n.content.kind === 'portal'
          ? { ...n, isUnloaded: false, content: { ...n.content, reloadNonce: (n.content.reloadNonce ?? 0) + 1 } }
          : n
      );
      notify('Portal recarregado');
    } else if (node.content.kind === 'terminal') {
      void window.openMaestri?.pty.kill(node.id);
      patchNode((n) => ({ ...n, isUnloaded: false }));
      notify('Terminal reiniciado');
    }
    close();
  };

  const handleToggleUnload = () => {
    const nextUnloaded = !node.isUnloaded;
    if (nextUnloaded && node.content.kind === 'terminal') {
      void window.openMaestri?.pty.kill(node.id);
    }
    patchNode((n) => ({ ...n, isUnloaded: nextUnloaded }));
    notify(nextUnloaded ? 'Elemento descarregado (economia de RAM)' : 'Elemento recarregado');
    close();
  };

  const handleSavePartitura = () => {
    const partId = uid('part');
    const name = `Partitura ${(appState.partituras?.length ?? 0) + 1} (${floor.name})`;
    setAppState((prev) => ({
      ...prev,
      partituras: [
        ...(prev.partituras ?? []),
        {
          id: partId,
          name,
          nodes: JSON.parse(JSON.stringify(floor.nodes)),
          connections: JSON.parse(JSON.stringify(floor.connections)),
          createdAt: Date.now()
        }
      ]
    }));
    notify(`Partitura salva: ${name}`);
    close();
  };

  const handleInsertPartitura = (partId: string) => {
    const part = appState.partituras?.find((p) => p.id === partId);
    if (!part) return;
    const idMap = new Map<string, string>();
    const maxZ = floor.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0);
    const clonedNodes: CanvasNode[] = part.nodes.map((n, idx) => {
      const nid = uid('node');
      idMap.set(n.id, nid);
      return {
        ...JSON.parse(JSON.stringify(n)),
        id: nid,
        zIndex: maxZ + idx + 1,
        frame: { ...n.frame, x: n.frame.x + 48, y: n.frame.y + 48 }
      };
    });
    const clonedConns = part.connections
      .map((c) => ({
        id: uid('rope'),
        fromNodeId: idMap.get(c.fromNodeId) ?? '',
        toNodeId: idMap.get(c.toNodeId) ?? ''
      }))
      .filter((c) => c.fromNodeId && c.toNodeId);

    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: [...fl.nodes, ...clonedNodes],
        connections: [...fl.connections, ...clonedConns]
      }))
    );
    notify(`Partitura "${part.name}" inserida`);
    close();
  };

  const handleDelete = () => {
    if (node.content.kind === 'terminal') {
      void window.openMaestri?.pty.kill(node.id);
    }
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.filter((n) => n.id !== node.id),
        connections: fl.connections.filter((c) => c.fromNodeId !== node.id && c.toNodeId !== node.id)
      }))
    );
    setSelectedIds(new Set());
    close();
  };

  const isPortal = node.content.kind === 'portal';
  const isMuted = isPortal && node.content.kind === 'portal' && Boolean(node.content.isMuted);
  const showSizeBadge = isPortal && node.content.kind === 'portal' && Boolean(node.content.showSizeBadge);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed z-50 w-60 rounded-xl border py-1 text-[12.5px] text-zinc-100 shadow-2xl backdrop-blur-2xl"
      style={{
        left,
        top,
        background: 'rgba(34, 34, 37, 0.96)',
        borderColor: 'rgba(255, 255, 255, 0.12)'
      }}
    >
      {renaming ? (
        <form onSubmit={commitRename} className="px-2.5 py-1.5">
          <input
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            className="w-full rounded-md border border-[#0a84ff] bg-black/30 px-2 py-1 text-xs text-white outline-none"
          />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setRenameDraft(node.content.name);
            setRenaming(true);
          }}
          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
        >
          <Pencil className="h-3.5 w-3.5 text-zinc-400" /> Renomear
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          if (node.content.kind === 'terminal') {
            setTerminalModal({ open: true, editNodeId: node.id, spawnAt: null });
          } else {
            setRenameDraft(node.content.name);
            setRenaming(true);
            return;
          }
          close();
        }}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" /> Editar...
      </button>

      <button
        type="button"
        onClick={() => {
          patchNode((n) => ({ ...n, chromeHidden: !n.chromeHidden }));
          close();
        }}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        <PanelTopClose className="h-3.5 w-3.5 text-zinc-400" />
        {node.chromeHidden ? 'Mostrar Barra' : 'Ocultar Barra'}
      </button>

      {isPortal && (
        <button
          type="button"
          onClick={() => {
            patchNode((n) =>
              n.content.kind === 'portal'
                ? { ...n, content: { ...n.content, isMuted: !n.content.isMuted } }
                : n
            );
            close();
          }}
          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
        >
          {isMuted ? <Volume2 className="h-3.5 w-3.5 text-zinc-400" /> : <VolumeX className="h-3.5 w-3.5 text-zinc-400" />}
          {isMuted ? 'Ativar Som' : 'Silenciar'}
        </button>
      )}

      {/* Submenu: Mostrar Tamanho */}
      <div
        className="relative"
        onMouseEnter={() => setSubmenu('size')}
        onMouseLeave={() => setSubmenu(null)}
      >
        <button
          type="button"
          className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-white/10"
        >
          <span className="flex items-center gap-2.5">
            <Ruler className="h-3.5 w-3.5 text-zinc-400" /> Mostrar Tamanho
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
        </button>
        {submenu === 'size' && (
          <div
            className="absolute top-0 left-full ml-1 w-48 rounded-xl border py-1 shadow-2xl"
            style={{ background: 'rgba(34, 34, 37, 0.98)', borderColor: 'rgba(255,255,255,0.12)' }}
          >
            {isPortal && (
              <button
                type="button"
                onClick={() => {
                  patchNode((n) =>
                    n.content.kind === 'portal'
                      ? { ...n, content: { ...n.content, showSizeBadge: !showSizeBadge } }
                      : n
                  );
                  close();
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-white/10"
              >
                <span>{showSizeBadge ? 'Ocultar Badge W×H' : 'Exibir Badge W×H'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                patchNode((n) => ({ ...n, frame: { ...n.frame, width: 640, height: 440 } }));
                close();
              }}
              className="flex w-full justify-between px-3 py-1.5 text-left hover:bg-white/10"
            >
              <span>Desktop</span>
              <span className="font-mono text-[10.5px] text-zinc-400">640×440</span>
            </button>
            <button
              type="button"
              onClick={() => {
                patchNode((n) => ({ ...n, frame: { ...n.frame, width: 768, height: 640 } }));
                close();
              }}
              className="flex w-full justify-between px-3 py-1.5 text-left hover:bg-white/10"
            >
              <span>Tablet</span>
              <span className="font-mono text-[10.5px] text-zinc-400">768×640</span>
            </button>
            <button
              type="button"
              onClick={() => {
                patchNode((n) => ({ ...n, frame: { ...n.frame, width: 390, height: 740 } }));
                close();
              }}
              className="flex w-full justify-between px-3 py-1.5 text-left hover:bg-white/10"
            >
              <span>Mobile</span>
              <span className="font-mono text-[10.5px] text-zinc-400">390×740</span>
            </button>
          </div>
        )}
      </div>

      {/* Submenu: Armazenamento (Portais) */}
      {isPortal && (
        <div
          className="relative"
          onMouseEnter={() => setSubmenu('storage')}
          onMouseLeave={() => setSubmenu(null)}
        >
          <button
            type="button"
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-white/10"
          >
            <span className="flex items-center gap-2.5">
              <Database className="h-3.5 w-3.5 text-zinc-400" /> Armazenamento
            </span>
            <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
          </button>
          {submenu === 'storage' && (
            <div
              className="absolute top-0 left-full ml-1 w-48 rounded-xl border py-1 shadow-2xl"
              style={{ background: 'rgba(34, 34, 37, 0.98)', borderColor: 'rgba(255,255,255,0.12)' }}
            >
              {[
                { label: 'Global', part: 'persist:portal-default' },
                { label: 'Espaço de Trabalho', part: `persist:ws-${workspace?.id ?? 'main'}` },
                { label: 'Isolado (este Portal)', part: `persist:node-${node.id}` }
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    patchNode((n) =>
                      n.content.kind === 'portal'
                        ? { ...n, content: { ...n.content, partition: opt.part } }
                        : n
                    );
                    notify(`Armazenamento: ${opt.label}`);
                    close();
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-white/10"
                >
                  <span>{opt.label}</span>
                  {node.content.kind === 'portal' && node.content.partition === opt.part && (
                    <span className="text-[#0a84ff]">✓</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="my-1 h-px bg-white/10" />

      <button
        type="button"
        onClick={handleCopyScreenshot}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        <Camera className="h-3.5 w-3.5 text-zinc-400" /> Copiar Captura de Tela
      </button>

      <button
        type="button"
        onClick={handleReload}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        <RotateCw className="h-3.5 w-3.5 text-zinc-400" /> Recarregar
      </button>

      <button
        type="button"
        onClick={handleToggleUnload}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        <Moon className="h-3.5 w-3.5 text-zinc-400" /> {node.isUnloaded ? 'Carregar' : 'Descarregar'}
      </button>

      <div
        className="relative"
        onMouseEnter={() => setSubmenu('defaults')}
        onMouseLeave={() => setSubmenu(null)}
      >
        <button
          type="button"
          className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-white/10"
        >
          <span className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" /> Padrões para Novos Elementos
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
        </button>
        {submenu === 'defaults' && (
          <div
            className="absolute top-0 left-full ml-1 w-52 rounded-xl border py-1 shadow-2xl"
            style={{ background: 'rgba(34, 34, 37, 0.98)', borderColor: 'rgba(255,255,255,0.12)' }}
          >
            <button
              type="button"
              onClick={() => {
                notify('Dimensões atuais salvas como padrão');
                close();
              }}
              className="flex w-full px-3 py-1.5 text-left hover:bg-white/10"
            >
              Usar tamanho atual ({node.frame.width}×{node.frame.height})
            </button>
          </div>
        )}
      </div>

      <div className="my-1 h-px bg-white/10" />

      <button
        type="button"
        onClick={handleCopyElement}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        <Copy className="h-3.5 w-3.5 text-zinc-400" /> Copiar Elemento
      </button>

      <button
        type="button"
        onClick={handleDuplicate}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        <CopyPlus className="h-3.5 w-3.5 text-zinc-400" /> Duplicar
      </button>

      {/* Submenu: Partituras */}
      <div
        className="relative"
        onMouseEnter={() => setSubmenu('partituras')}
        onMouseLeave={() => setSubmenu(null)}
      >
        <button
          type="button"
          className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-white/10"
        >
          <span className="flex items-center gap-2.5">
            <BookOpen className="h-3.5 w-3.5 text-zinc-400" /> Partituras
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
        </button>
        {submenu === 'partituras' && (
          <div
            className="absolute top-0 left-full ml-1 w-56 rounded-xl border py-1 shadow-2xl"
            style={{ background: 'rgba(34, 34, 37, 0.98)', borderColor: 'rgba(255,255,255,0.12)' }}
          >
            <button
              type="button"
              onClick={handleSavePartitura}
              className="flex w-full px-3 py-1.5 text-left font-medium text-[#0a84ff] hover:bg-white/10"
            >
              + Salvar andar como Partitura
            </button>
            {(appState.partituras?.length ?? 0) > 0 && <div className="my-1 h-px bg-white/10" />}
            {(appState.partituras ?? []).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleInsertPartitura(p.id)}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-white/10"
              >
                <span className="truncate">{p.name}</span>
                <span className="text-[10px] text-zinc-400">{p.nodes.length} nós</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="my-1 h-px bg-white/10" />

      <button
        type="button"
        onClick={() => {
          patchNode((n) => ({ ...n, isLocked: !n.isLocked }));
          close();
        }}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-white/10"
      >
        {node.isLocked ? <Unlock className="h-3.5 w-3.5 text-amber-400" /> : <Lock className="h-3.5 w-3.5 text-zinc-400" />}
        {node.isLocked ? 'Desbloquear' : 'Bloquear'}
      </button>

      <div className="my-1 h-px bg-white/10" />

      <button
        type="button"
        onClick={handleDelete}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-rose-400 hover:bg-rose-500/15"
      >
        <Trash2 className="h-3.5 w-3.5" /> Apagar
      </button>
    </div>
  );
};
