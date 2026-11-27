import React, { useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { ArrowUp, Sparkles } from 'lucide-react';
import {
  activeFloorAtom,
  appStateAtom,
  messageFlightsAtom,
  selectedNodeIdsAtom,
  uid,
  updateActiveFloor
} from '../store/canvasStore';

export const AgentPromptComposer: React.FC = () => {
  const floor = useAtomValue(activeFloorAtom);
  const selectedIds = useAtomValue(selectedNodeIdsAtom);
  const setAppState = useSetAtom(appStateAtom);
  const setFlights = useSetAtom(messageFlightsAtom);
  const [text, setText] = useState('');

  if (!floor) return null;

  const terminals = floor.nodes.filter((n) => n.content.kind === 'terminal');
  if (terminals.length === 0) return null;

  const selectedTerminals = terminals.filter((t) => selectedIds.has(t.id));
  const targets = selectedTerminals.length > 0 ? selectedTerminals : [terminals[0]];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = text.trim();
    if (!prompt) return;
    setText('');

    const now = Date.now();
    for (const target of targets) {
      window.openMaestri?.pty.write(target.id, `${prompt}\r`);
      const peerConn = floor.connections.find(
        (c) => c.fromNodeId === target.id || c.toNodeId === target.id
      );
      if (peerConn) {
        setFlights((prev) => [
          ...prev,
          {
            id: uid('flt'),
            fromNodeId: peerConn.fromNodeId,
            toNodeId: peerConn.toNodeId,
            text: prompt,
            color: target.content.kind === 'terminal' ? target.content.color : '#3b82f6',
            startedAt: now
          }
        ]);
      }
    }

    setAppState((prev) =>
      updateActiveFloor(prev, (fl) => ({
        ...fl,
        nodes: fl.nodes.map((n) => {
          if (n.content.kind !== 'terminal' || !targets.some((t) => t.id === n.id)) return n;
          return {
            ...n,
            content: {
              ...n.content,
              chatHistory: [
                ...n.content.chatHistory,
                { id: uid('msg'), role: 'user', sender: 'Composer', text: prompt, ts: now }
              ]
            }
          };
        })
      }))
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="glass-pill pointer-events-auto absolute bottom-4 left-1/2 z-40 flex w-[520px] max-w-[82vw] -translate-x-1/2 items-center gap-2 rounded-full py-1.5 pr-1.5 pl-3.5"
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
      <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
        {targets.length === 1 ? targets[0].content.name : `${targets.length} agents`}
      </span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ask or command selected agent..."
        className="min-w-0 flex-1 bg-transparent text-xs text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
      />
      <button
        type="submit"
        disabled={!text.trim()}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white transition hover:opacity-90 disabled:opacity-30"
      >
        <ArrowUp className="h-3.5 w-3.5" />
      </button>
    </form>
  );
};
