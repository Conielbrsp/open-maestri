import React, { useEffect, useState } from 'react';
import { useSetAtom } from 'jotai';
import { ExternalLink, FileCode2, FileText, FolderOpen, Workflow } from 'lucide-react';
import { appStateAtom, uid, updateActiveFloor } from '../store/canvasStore';
import type { CanvasNode, FileNodeContent } from '../types';
import { NodeShell } from './NodeShell';
import { XamlWorkflowView } from './XamlWorkflowView';

const TEXT_EXTS = new Set([
  '.txt', '.md', '.json', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.rs', '.go', '.css', '.html', '.yml', '.yaml', '.toml', '.env', '.sh', '.ps1', '.sql',
  '.xaml', '.xml'
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface Props {
  node: CanvasNode;
  zoom: number;
  isSelected: boolean;
}

export const FileNode: React.FC<Props> = ({ node, zoom, isSelected }) => {
  const content = node.content as FileNodeContent;
  const setAppState = useSetAtom(appStateAtom);
  const [preview, setPreview] = useState<string | null>(null);

  const openRelatedXaml = (resolvedPath: string, displayName: string) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => {
        // Focus existing node if already open on this floor
        const existing = fl.nodes.find(
          (n) => n.content.kind === 'file' && n.content.filePath.toLowerCase() === resolvedPath.toLowerCase()
        );
        if (existing) {
          const maxZ = fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0);
          return {
            ...fl,
            nodes: fl.nodes.map((n) => (n.id === existing.id ? { ...n, zIndex: maxZ + 1 } : n))
          };
        }
        const maxZ = fl.nodes.reduce((m, n) => Math.max(m, n.zIndex), 0);
        const newId = uid('node');
        return {
          ...fl,
          nodes: [
            ...fl.nodes,
            {
              id: newId,
              zIndex: maxZ + 1,
              frame: {
                x: node.frame.x + node.frame.width + 48,
                y: node.frame.y,
                width: 760,
                height: 600
              },
              content: {
                kind: 'file',
                name: displayName,
                filePath: resolvedPath,
                ext: '.xaml',
                size: 0
              }
            }
          ],
          connections: [
            ...fl.connections,
            { id: uid('conn'), fromNodeId: node.id, toNodeId: newId }
          ]
        };
      })
    );
  };

  const isXaml = content.ext.toLowerCase() === '.xaml';
  const isText = TEXT_EXTS.has(content.ext.toLowerCase());

  useEffect(() => {
    if (!isText || !window.openMaestri?.fs) return;
    let alive = true;
    window.openMaestri.fs.readFile(content.filePath).then((res) => {
      if (alive && res.ok) setPreview(res.content);
    });
    return () => {
      alive = false;
    };
  }, [content.filePath, isText]);

  return (
    <NodeShell
      node={node}
      zoom={zoom}
      isSelected={isSelected}
      headerStyle={{ backgroundColor: 'var(--surface-elevated)' }}
      headerLeft={
        <>
          {isXaml ? (
            <Workflow className="h-3.5 w-3.5 shrink-0 text-orange-400" />
          ) : isText ? (
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-blue-400" />
          ) : (
            <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
          )}
          <span className="truncate text-xs font-semibold text-[var(--foreground)]">{content.name}</span>
          <span className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted)]">
            {formatBytes(content.size)}
          </span>
        </>
      }
      headerRight={
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => void window.openMaestri?.shell?.revealPath?.(content.filePath)}
            title="Mostrar no Explorer"
            className="rounded p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            <FolderOpen className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => void window.openMaestri?.shell?.openPath?.(content.filePath)}
            title="Abrir arquivo"
            className="rounded p-1 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--foreground)]"
          >
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      }
    >
      {preview !== null ? (
        isXaml ? (
          <XamlWorkflowView
            xmlText={preview}
            fileName={content.name}
            filePath={content.filePath}
            onOpenRelatedXaml={openRelatedXaml}
          />
        ) : (
          <pre className="h-full w-full overflow-auto bg-[#16161a] p-3 font-mono text-[11.5px] leading-relaxed text-zinc-200 select-text">
            {preview}
          </pre>
        )
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
          <FileText className="h-9 w-9 text-zinc-400" />
          <div className="max-w-full truncate text-xs font-medium text-[var(--foreground)]">{content.name}</div>
          <div className="max-w-full truncate font-mono text-[10px] text-[var(--muted)]">{content.filePath}</div>
          <button
            type="button"
            onClick={() => void window.openMaestri?.shell?.openPath?.(content.filePath)}
            className="mt-1 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-white/15"
          >
            Abrir no Sistema
          </button>
        </div>
      )}
    </NodeShell>
  );
};
