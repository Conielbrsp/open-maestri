import React, { useEffect, useRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { Crown, Inbox, MessageSquare, Send, Terminal } from 'lucide-react';
import { appStateAtom, asksInFlightAtom, terminalActivityAtom, uid, updateActiveFloor } from '../store/canvasStore';
import type { CanvasNode, TerminalContent } from '../types';
import { NodeShell } from './NodeShell';

const AGENT_SWATCHES = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

interface Props {
  node: CanvasNode;
  workspaceId: string;
  zoom: number;
  isSelected: boolean;
  isVisible: boolean;
}

export const TerminalNode: React.FC<Props> = ({ node, workspaceId, zoom, isSelected, isVisible }) => {
  const content = node.content as TerminalContent;
  const setAppState = useSetAtom(appStateAtom);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const [status, setStatus] = useState<'booting' | 'live' | 'exited'>('booting');
  const [chatInput, setChatInput] = useState('');
  const activity = useAtomValue(terminalActivityAtom)[node.id] ?? 'idle';
  const incomingAsk = useAtomValue(asksInFlightAtom).find((a) => a.toTerminalId === node.id);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || termRef.current) return;

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 13,
      lineHeight: 1.32,
      fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
      allowProposedApi: true,
      scrollback: 5000,
      theme: {
        background: '#141417',
        foreground: '#e4e4e7',
        cursor: content.color || '#3b82f6',
        selectionBackground: 'rgba(59, 130, 246, 0.3)',
        black: '#18181b',
        brightBlack: '#52525b',
        red: '#f87171',
        green: '#34d399',
        yellow: '#fbbf24',
        blue: '#60a5fa',
        magenta: '#c084fc',
        cyan: '#22d3ee',
        white: '#e4e4e7'
      }
    });

    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);

    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => webgl.dispose());
      term.loadAddon(webgl);
    } catch {
      // Fallback to canvas/DOM renderer
    }

    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    const inputDisp = term.onData((data) => {
      window.openMaestri?.pty.write(node.id, data);
    });

    // Scrollback hydration: buffer live chunks until the host returns the raw
    // scrollback snapshot. IPC replies are ordered after earlier sends, so any
    // chunk queued before the reply is already contained in the snapshot.
    let hydrating = Boolean(window.openMaestri?.pty.getScrollback);
    const unsubData = window.openMaestri?.pty.onData(({ terminalId, data }) => {
      if (terminalId !== node.id || hydrating) return;
      term.write(data);
    });
    if (hydrating) {
      void window.openMaestri!.pty.getScrollback!(node.id)
        .then((scrollback) => {
          if (scrollback) term.write(scrollback);
        })
        .catch(() => {})
        .finally(() => {
          hydrating = false;
        });
    }

    const unsubExit = window.openMaestri?.pty.onExit(({ terminalId, code }) => {
      if (terminalId === node.id) {
        setStatus('exited');
        term.writeln(`\r\n\x1b[90m[process exited with code ${code}]\x1b[0m`);
      }
    });

    if (window.openMaestri) {
      window.openMaestri.pty
        .spawn({
          terminalId: node.id,
          workspaceId,
          cwd: content.cwd,
          command: content.command,
          cols: term.cols,
          rows: term.rows
        })
        .then((res) => {
          setStatus(res.ok ? 'live' : 'exited');
          if (!res.ok) term.writeln(`\x1b[31mFailed to spawn shell: ${res.error}\x1b[0m`);
        })
        .catch(() => setStatus('exited'));
    } else {
      setStatus('live');
      term.writeln('\x1b[36mOpenMaestri Preview Mode\x1b[0m');
    }

    const ro = new ResizeObserver(() => {
      try {
        fit.fit();
        window.openMaestri?.pty.resize(node.id, term.cols, term.rows);
      } catch {
        // ignore
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      inputDisp.dispose();
      unsubData?.();
      unsubExit?.();
      term.dispose();
      termRef.current = null;
    };
  }, [node.id]);

  useEffect(() => {
    if (!isVisible || !fitRef.current || !termRef.current) return;
    const t = window.setTimeout(() => {
      try {
        fitRef.current?.fit();
        if (termRef.current) {
          window.openMaestri?.pty.resize(node.id, termRef.current.cols, termRef.current.rows);
        }
      } catch {
        // ignore
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, [node.frame.width, node.frame.height, isVisible, node.id]);

  const patchTerminal = (patch: Partial<TerminalContent>) => {
    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) =>
          n.id === node.id && n.content.kind === 'terminal'
            ? { ...n, content: { ...n.content, ...patch } }
            : n
        )
      }))
    );
  };

  const sendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatInput('');
    window.openMaestri?.pty.write(node.id, `${text}\r`);
    patchTerminal({
      chatHistory: [
        ...content.chatHistory,
        { id: uid('msg'), role: 'user', sender: 'You', text, ts: Date.now() }
      ]
    });
  };

  if (!isVisible) {
    return <div className="hidden" ref={hostRef} />;
  }

  return (
    <NodeShell
      node={node}
      zoom={zoom}
      isSelected={isSelected}
      surfaceStyle={{ backgroundColor: '#141417' }}
      headerStyle={{
        background: `linear-gradient(90deg, ${content.color}20 0%, rgba(28,28,32,0.95) 55%)`,
        borderBottom: '0.5px solid rgba(255,255,255,0.08)'
      }}
      contextualToolbar={
        <>
          <div className="flex items-center gap-1 px-1">
            {AGENT_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => patchTerminal({ color: c })}
                className={`h-3 w-3 rounded-full transition-transform hover:scale-125 ${
                  content.color === c ? 'scale-125 ring-2 ring-white/80' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="mx-0.5 h-3.5 w-px bg-white/15" />
          <div className="flex items-center rounded-full bg-black/25 p-0.5 text-[10.5px]">
            <button
              type="button"
              onClick={() => patchTerminal({ viewMode: 'terminal' })}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                content.viewMode === 'terminal' ? 'bg-white/15 font-medium text-white' : 'text-[var(--muted)]'
              }`}
            >
              <Terminal className="h-2.5 w-2.5" /> Term
            </button>
            <button
              type="button"
              onClick={() => patchTerminal({ viewMode: 'chat' })}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                content.viewMode === 'chat' ? 'bg-white/15 font-medium text-white' : 'text-[var(--muted)]'
              }`}
            >
              <MessageSquare className="h-2.5 w-2.5" /> Chat
            </button>
          </div>
        </>
      }
      headerLeft={
        <>
          <span
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-md text-white shadow-xs"
            style={{ backgroundColor: content.color }}
          >
            {content.isMaestro || content.name.toLowerCase() === 'maestro' ? (
              <Crown className="h-2.5 w-2.5" />
            ) : (
              <Terminal className="h-2.5 w-2.5" />
            )}
          </span>
          <input
            value={content.name}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => patchTerminal({ name: e.target.value })}
            className="min-w-0 bg-transparent text-xs font-semibold text-zinc-100 outline-none"
            style={{ width: `${Math.max(6, content.name.length + 1)}ch` }}
          />
          <span className="rounded-full bg-white/8 px-1.5 py-0.5 text-[10px] text-zinc-400">
            {content.preset}
          </span>
        </>
      }
      headerRight={
        <span className="flex items-center gap-1.5">
          {incomingAsk && (
            <span
              title={`Pergunta de outro agente em andamento${incomingAsk.promptPreview ? `: ${incomingAsk.promptPreview}` : ''}`}
              className="flex animate-pulse items-center gap-1 rounded-full bg-violet-500/25 px-1.5 py-0.5 text-[10px] font-medium text-violet-300"
            >
              <Inbox className="h-2.5 w-2.5" /> ask
            </span>
          )}
          {status === 'live' && (
            <span
              title={`Atividade (FNV-1a): ${activity}`}
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                activity === 'busy'
                  ? 'animate-pulse bg-amber-500/20 text-amber-300'
                  : activity === 'settled'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-white/8 text-zinc-400'
              }`}
            >
              {activity === 'busy' ? 'trabalhando' : activity === 'settled' ? 'pronto' : 'ocioso'}
            </span>
          )}
          <span
            title={status}
            className={`h-2 w-2 rounded-full ${
              status === 'live' ? 'bg-emerald-400' : status === 'booting' ? 'animate-pulse bg-amber-400' : 'bg-rose-400'
            }`}
          />
        </span>
      }
    >
      <div
        ref={hostRef}
        className={`h-full w-full bg-[#141417] ${content.viewMode === 'chat' ? 'hidden' : 'block'}`}
      />

      {content.viewMode === 'chat' && (
        <div className="flex h-full flex-col bg-[#1a1a1f] text-zinc-100">
          {content.role && (
            <div className="border-b border-white/8 px-3.5 py-1.5 text-[11px] text-zinc-400">
              {content.role}
            </div>
          )}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs select-text">
            {content.chatHistory.length === 0 ? (
              <div className="py-10 text-center text-zinc-500">
                Type below to send prompts directly into <strong className="text-zinc-300">{content.name}</strong>.
              </div>
            ) : (
              content.chatHistory.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-auto text-white'
                      : 'bg-white/8 text-zinc-100'
                  }`}
                  style={m.role === 'user' ? { backgroundColor: content.color } : undefined}
                >
                  <div className="mb-0.5 text-[10px] opacity-70">{m.sender}</div>
                  <div className="whitespace-pre-wrap">{m.text}</div>
                </div>
              ))
            )}
          </div>
          <form onSubmit={sendChatMessage} className="flex items-center gap-2 border-t border-white/8 p-2.5">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={`Message ${content.name}...`}
              className="flex-1 rounded-xl bg-white/8 px-3 py-1.5 text-xs text-zinc-100 outline-none placeholder:text-zinc-500 focus:ring-1 focus:ring-white/25"
            />
            <button
              type="submit"
              className="flex h-7 w-7 items-center justify-center rounded-xl text-white transition hover:opacity-90"
              style={{ backgroundColor: content.color }}
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </NodeShell>
  );
};
