import React, { useEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { ArrowLeft, ArrowRight, Globe, Monitor, RotateCw, Smartphone, Tablet, VolumeX } from 'lucide-react';
import { appStateAtom, updateActiveFloor } from '../store/canvasStore';
import type { CanvasNode, PortalContent } from '../types';
import { NodeShell } from './NodeShell';

interface Props {
  node: CanvasNode;
  zoom: number;
  isSelected: boolean;
  isPointerActive: boolean;
}

export const PortalNode: React.FC<Props> = ({ node, zoom, isSelected, isPointerActive }) => {
  const content = node.content as PortalContent;
  const setAppState = useSetAtom(appStateAtom);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const webviewRef = useRef<HTMLElement | null>(null);
  const [urlDraft, setUrlDraft] = useState(content.url);

  useEffect(() => {
    setUrlDraft(content.url);
  }, [content.url]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || node.isUnloaded) return;

    const wv = document.createElement('webview');
    wv.setAttribute('src', content.url || 'https://example.com');
    wv.setAttribute('partition', content.partition || 'persist:portal-default');
    wv.setAttribute('allowpopups', 'true');
    wv.style.width = '100%';
    wv.style.height = '100%';
    wv.style.display = 'flex';
    wv.style.pointerEvents = isPointerActive ? 'auto' : 'none';

    container.innerHTML = '';
    container.appendChild(wv);
    webviewRef.current = wv;

    return () => {
      container.innerHTML = '';
      webviewRef.current = null;
    };
  }, [node.id, node.isUnloaded, content.partition]);

  useEffect(() => {
    if (webviewRef.current) {
      webviewRef.current.style.pointerEvents = isPointerActive ? 'auto' : 'none';
    }
  }, [isPointerActive]);

  useEffect(() => {
    const wv = webviewRef.current as unknown as { setAudioMuted?: (m: boolean) => void; reload?: () => void } | null;
    try {
      wv?.setAudioMuted?.(Boolean(content.isMuted));
    } catch {
      // webview may still be initializing
    }
  }, [content.isMuted]);

  useEffect(() => {
    if (!content.reloadNonce) return;
    const wv = webviewRef.current as unknown as { reload?: () => void } | null;
    wv?.reload?.();
  }, [content.reloadNonce]);

  useEffect(() => {
    if (webviewRef.current && content.url) {
      const current = webviewRef.current.getAttribute('src');
      if (current !== content.url) webviewRef.current.setAttribute('src', content.url);
    }
  }, [content.url]);

  const navigate = (e: React.FormEvent) => {
    e.preventDefault();
    let next = urlDraft.trim();
    if (!next) return;
    if (!/^https?:\/\//i.test(next)) next = `https://${next}`;
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) =>
          n.id === node.id && n.content.kind === 'portal'
            ? { ...n, content: { ...n.content, url: next } }
            : n
        )
      }))
    );
  };

  const applyViewportPreset = (preset: PortalContent['viewportPreset']) => {
    const dims =
      preset === 'mobile'
        ? { width: 390, height: 740 }
        : preset === 'tablet'
          ? { width: 768, height: 640 }
          : { width: 640, height: 440 };

    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) =>
          n.id === node.id && n.content.kind === 'portal'
            ? {
                ...n,
                frame: { ...n.frame, width: dims.width, height: dims.height },
                content: { ...n.content, viewportPreset: preset }
              }
            : n
        )
      }))
    );
  };

  const wvCall = (method: 'goBack' | 'goForward' | 'reload') => {
    const wv = webviewRef.current as unknown as Record<string, (() => void) | undefined> | null;
    wv?.[method]?.();
  };

  return (
    <NodeShell
      node={node}
      zoom={zoom}
      isSelected={isSelected}
      headerStyle={{ backgroundColor: 'var(--surface-elevated)' }}
      contextualToolbar={
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => applyViewportPreset('desktop')}
            title="Desktop"
            className={`rounded-full p-1 ${content.viewportPreset === 'desktop' ? 'bg-white/15 text-sky-400' : 'text-[var(--muted)] hover:bg-white/10'}`}
          >
            <Monitor className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => applyViewportPreset('tablet')}
            title="Tablet"
            className={`rounded-full p-1 ${content.viewportPreset === 'tablet' ? 'bg-white/15 text-sky-400' : 'text-[var(--muted)] hover:bg-white/10'}`}
          >
            <Tablet className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => applyViewportPreset('mobile')}
            title="Mobile (390px)"
            className={`rounded-full p-1 ${content.viewportPreset === 'mobile' ? 'bg-white/15 text-sky-400' : 'text-[var(--muted)] hover:bg-white/10'}`}
          >
            <Smartphone className="h-3 w-3" />
          </button>
        </div>
      }
      headerLeft={
        <>
          <Globe className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate text-xs font-semibold text-[var(--foreground)]">{content.name}</span>
          {content.isMuted && <VolumeX className="h-3 w-3 shrink-0 text-amber-400" />}
        </>
      }
      headerRight={
        <form onSubmit={navigate} className="flex items-center gap-1">
          <button type="button" onClick={() => wvCall('goBack')} className="rounded p-0.5 text-[var(--muted)] hover:bg-white/10">
            <ArrowLeft className="h-3 w-3" />
          </button>
          <button type="button" onClick={() => wvCall('goForward')} className="rounded p-0.5 text-[var(--muted)] hover:bg-white/10">
            <ArrowRight className="h-3 w-3" />
          </button>
          <button type="button" onClick={() => wvCall('reload')} className="rounded p-0.5 text-[var(--muted)] hover:bg-white/10">
            <RotateCw className="h-3 w-3" />
          </button>
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            className="w-40 rounded-md bg-black/20 px-2 py-0.5 font-mono text-[10.5px] text-[var(--foreground)] outline-none transition-all focus:w-56 focus:ring-1 focus:ring-sky-500"
          />
        </form>
      }
    >
      <div ref={containerRef} className="relative flex-1 bg-white" />
      {content.showSizeBadge && (
        <div className="pointer-events-none absolute top-2 right-2 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] text-white">
          {node.frame.width} × {node.frame.height}
        </div>
      )}
      {!isPointerActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center">
          <span className="rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] text-white/90 backdrop-blur-xs">
            Clique para interagir
          </span>
        </div>
      )}
    </NodeShell>
  );
};
