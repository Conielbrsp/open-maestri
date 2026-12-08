import React, { useCallback, useEffect, useState } from 'react';
import { useSetAtom } from 'jotai';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  LayoutGrid,
  List,
  PanelRight,
  Search,
  Workflow
} from 'lucide-react';
import { appStateAtom, uid, updateActiveFloor } from '../store/canvasStore';
import type { CanvasNode, FileTreeContent, FsEntry, GitDirStatus } from '../types';
import { NodeShell } from './NodeShell';
import { XamlWorkflowView } from './XamlWorkflowView';

interface Props {
  node: CanvasNode;
  zoom: number;
  isSelected: boolean;
}

export const FileTreeNode: React.FC<Props> = ({ node, zoom, isSelected }) => {
  const content = node.content as FileTreeContent;
  const setAppState = useSetAtom(appStateAtom);

  const [history, setHistory] = useState<string[]>([content.rootPath]);
  const [histIdx, setHistIdx] = useState(0);
  const currentPath = history[histIdx] ?? content.rootPath;

  const [entries, setEntries] = useState<FsEntry[]>([]);
  const [expanded, setExpanded] = useState<Record<string, FsEntry[]>>({});
  const [gitInfo, setGitInfo] = useState<GitDirStatus>({ ok: false, branch: '', changedCount: 0, changedTop: [] });
  const [query, setQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState<{ name: string; path: string; text: string } | null>(null);

  const loadDir = useCallback(async (dir: string) => {
    if (!window.openMaestri?.fs) return;
    const res = await window.openMaestri.fs.listDir(dir);
    if (res.ok) setEntries(res.entries);
    const git = await window.openMaestri.fs.gitStatus(dir);
    setGitInfo(git);
  }, []);

  useEffect(() => {
    setHistory([content.rootPath]);
    setHistIdx(0);
    setExpanded({});
  }, [content.rootPath]);

  useEffect(() => {
    void loadDir(currentPath);
  }, [currentPath, loadDir]);

  const navigateTo = (dir: string) => {
    const next = history.slice(0, histIdx + 1);
    next.push(dir);
    setHistory(next);
    setHistIdx(next.length - 1);
    setExpanded({});
  };

  const toggleExpand = async (entry: FsEntry) => {
    if (!entry.isDirectory || !window.openMaestri?.fs) return;
    if (expanded[entry.path]) {
      setExpanded((prev) => {
        const copy = { ...prev };
        delete copy[entry.path];
        return copy;
      });
      return;
    }
    const res = await window.openMaestri.fs.listDir(entry.path);
    if (res.ok) {
      setExpanded((prev) => ({ ...prev, [entry.path]: res.entries }));
    }
  };

  const openFilePreview = async (entry: FsEntry) => {
    if (!window.openMaestri?.fs) return;
    const res = await window.openMaestri.fs.readFile(entry.path);
    setSelectedFile({
      name: entry.name,
      path: entry.path,
      text: res.ok ? res.content : `(Não foi possível ler: ${res.error || 'binário'})`
    });
    if (!content.showPreview) {
      patchTree({ showPreview: true });
    }
  };

  const patchTree = (patch: Partial<FileTreeContent>) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) =>
          n.id === node.id && n.content.kind === 'fileTree'
            ? { ...n, content: { ...n.content, ...patch } }
            : n
        )
      }))
    );
  };

  const folderName = currentPath.split(/[\\/]/).filter(Boolean).pop() || content.name;
  const q = query.trim().toLowerCase();
  const changedSet = new Set(gitInfo.changedTop);

  const spawnFileOnCanvas = (name: string, filePath: string, size = 0) => {
    const ext = name.includes('.') ? `.${name.split('.').pop()}` : '';
    const isXaml = ext.toLowerCase() === '.xaml';
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => {
        const maxZ = fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0);
        return {
          ...fl,
          nodes: [
            ...fl.nodes,
            {
              id: uid('node'),
              zIndex: maxZ + 1,
              frame: {
                x: node.frame.x + node.frame.width + 28,
                y: node.frame.y,
                width: isXaml ? 740 : 420,
                height: isXaml ? 580 : 320
              },
              content: {
                kind: 'file',
                name,
                filePath,
                ext,
                size
              }
            }
          ]
        };
      })
    );
  };

  const renderRows = (list: FsEntry[], depth = 0): React.ReactNode => {
    const filtered = q ? list.filter((e) => e.name.toLowerCase().includes(q)) : list;
    return filtered.map((ent) => {
      const isOpen = Boolean(expanded[ent.path]);
      const isModified = depth === 0 && changedSet.has(ent.name);
      const isXaml = !ent.isDirectory && ent.name.toLowerCase().endsWith('.xaml');
      return (
        <React.Fragment key={ent.path}>
          <div
            onClick={() => (ent.isDirectory ? void toggleExpand(ent) : void openFilePreview(ent))}
            onDoubleClick={() => {
              if (ent.isDirectory) navigateTo(ent.path);
              else if (isXaml) spawnFileOnCanvas(ent.name, ent.path, ent.size);
              else void window.openMaestri?.shell?.openPath?.(ent.path);
            }}
            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[13px] transition hover:bg-white/[0.07]"
            style={{ paddingLeft: 10 + depth * 16 }}
          >
            {ent.isDirectory ? (
              <>
                {isOpen ? (
                  <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" />
                ) : (
                  <ChevronRight className="h-3 w-3 shrink-0 text-zinc-500" />
                )}
                {isOpen ? (
                  <FolderOpen
                    className="h-4 w-4 shrink-0"
                    style={{ color: isModified ? '#eab308' : '#a1a1aa' }}
                  />
                ) : (
                  <Folder
                    className="h-4 w-4 shrink-0"
                    style={{ color: isModified ? '#eab308' : '#a1a1aa' }}
                  />
                )}
              </>
            ) : (
              <>
                <span className="w-3 shrink-0" />
                {isXaml ? (
                  <Workflow className="h-4 w-4 shrink-0 text-orange-400" />
                ) : (
                  <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                )}
              </>
            )}
            <span
              className="truncate"
              style={{ color: isModified ? '#facc15' : '#e4e4e7' }}
            >
              {ent.name}
            </span>
          </div>
          {isOpen && expanded[ent.path] && renderRows(expanded[ent.path], depth + 1)}
        </React.Fragment>
      );
    });
  };

  return (
    <NodeShell
      node={node}
      zoom={zoom}
      isSelected={isSelected}
      hideFloatingToolbar
      surfaceStyle={{ backgroundColor: '#1e1e21' }}
      headerStyle={{
        backgroundColor: '#232327',
        borderBottom: '0.5px solid rgba(255,255,255,0.08)',
        height: 38
      }}
      headerLeft={
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex items-center gap-0.5 text-zinc-400">
            <button
              type="button"
              disabled={histIdx <= 0}
              onClick={() => setHistIdx((i) => Math.max(0, i - 1))}
              className="rounded p-0.5 hover:bg-white/10 disabled:opacity-30"
              title="Voltar"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="text-zinc-600">|</span>
            <button
              type="button"
              disabled={histIdx >= history.length - 1}
              onClick={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))}
              className="rounded p-0.5 hover:bg-white/10 disabled:opacity-30"
              title="Avançar"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="truncate text-[13px] font-semibold text-zinc-100">{folderName}</span>
        </div>
      }
      headerRight={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => patchTree({ viewMode: content.viewMode === 'grid' ? 'list' : 'grid' })}
            title="Alternar lista / grade"
            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
          >
            {content.viewMode === 'grid' ? <LayoutGrid className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
          </button>
          {gitInfo.ok && gitInfo.branch && (
            <span className="flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-zinc-200">
              <GitBranch className="h-3 w-3 text-zinc-400" />
              <span>{gitInfo.branch}</span>
              {gitInfo.changedCount > 0 && (
                <span className="ml-0.5 text-zinc-400">{gitInfo.changedCount}</span>
              )}
            </span>
          )}
        </div>
      }
    >
      {/* Main Tree + Optional Split File Preview */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto px-1.5 py-2 select-none">
          {entries.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">Pasta vazia</div>
          ) : content.viewMode === 'grid' ? (
            <div className="grid grid-cols-3 gap-2 p-2">
              {(q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries).map((ent) => (
                <button
                  key={ent.path}
                  type="button"
                  onDoubleClick={() =>
                    ent.isDirectory ? navigateTo(ent.path) : void openFilePreview(ent)
                  }
                  className="flex flex-col items-center gap-1 rounded-lg p-2 text-center hover:bg-white/8"
                >
                  {ent.isDirectory ? (
                    <Folder className="h-7 w-7 text-zinc-400" />
                  ) : (
                    <FileText className="h-7 w-7 text-zinc-400" />
                  )}
                  <span className="w-full truncate text-[11px] text-zinc-200">{ent.name}</span>
                </button>
              ))}
            </div>
          ) : (
            renderRows(entries)
          )}
        </div>

        {content.showPreview && selectedFile && (
          <div className="flex w-1/2 flex-col border-l border-white/10 bg-[#17171a]">
            <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3 py-1.5">
              <span className="truncate font-mono text-[11px] text-zinc-300">{selectedFile.name}</span>
              <button
                type="button"
                onClick={() => spawnFileOnCanvas(selectedFile.name, selectedFile.path)}
                title="Abrir este arquivo como bloco independente no canvas"
                className="flex shrink-0 items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10.5px] font-medium text-zinc-100 hover:bg-[#0a84ff]"
              >
                <ExternalLink className="h-3 w-3" /> Abrir no Canvas
              </button>
            </div>
            {selectedFile.name.toLowerCase().endsWith('.xaml') ? (
              <div className="min-h-0 flex-1 overflow-hidden">
                <XamlWorkflowView
                  xmlText={selectedFile.text}
                  fileName={selectedFile.name}
                  filePath={selectedFile.path}
                  onOpenRelatedXaml={(resolvedPath, displayName) =>
                    spawnFileOnCanvas(displayName, resolvedPath)
                  }
                />
              </div>
            ) : (
              <pre className="flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-zinc-200 select-text">
                {selectedFile.text}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* Bottom Search Bar + Split Pane Toggle (exact Image 2 footer) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="flex items-center gap-2 border-t border-white/8 bg-[#222226] px-2.5 py-2"
      >
        <div className="flex flex-1 items-center gap-2 rounded-full bg-white/[0.06] px-3 py-1 text-xs text-zinc-200 ring-1 ring-white/[0.06] focus-within:ring-[#0a84ff]/60">
          <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            className="min-w-0 flex-1 bg-transparent text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
          />
        </div>
        <button
          type="button"
          onClick={() => patchTree({ showPreview: !content.showPreview })}
          title="Alternar painel de preview"
          className={`rounded-md p-1.5 transition ${
            content.showPreview ? 'bg-white/12 text-[#0a84ff]' : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </NodeShell>
  );
};
