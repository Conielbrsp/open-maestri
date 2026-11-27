import React, { useEffect, useState } from 'react';
import { useAtom } from 'jotai';
import { Globe, LayoutGrid, Moon, PenTool, Search, StickyNote, Sun, Terminal } from 'lucide-react';
import { commandPaletteOpenAtom } from '../store/canvasStore';

export interface PaletteCommand {
  id: string;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface Props {
  commands: PaletteCommand[];
}

export const CommandPalette: React.FC<Props> = ({ commands }) => {
  const [open, setOpen] = useAtom(commandPaletteOpenAtom);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery('');
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const filtered = commands.filter((c) => c.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-24 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[480px] max-w-[92vw] overflow-hidden rounded-2xl border shadow-2xl"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)' }}
      >
        <div className="flex items-center gap-2 border-b px-3.5 py-2.5" style={{ borderColor: 'var(--border)' }}>
          <Search className="h-4 w-4 text-[var(--muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command..."
            className="flex-1 bg-transparent text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
          />
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[var(--muted)]">ESC</kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.map((cmd) => (
            <button
              key={cmd.id}
              type="button"
              onClick={() => {
                cmd.run();
                setOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent-soft)]"
            >
              <span className="flex items-center gap-2.5">
                {cmd.icon}
                {cmd.label}
              </span>
              {cmd.shortcut && (
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                  {cmd.shortcut}
                </kbd>
              )}
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="py-6 text-center text-xs text-[var(--muted)]">No matching commands</div>
          )}
        </div>
      </div>
    </div>
  );
};

export const PALETTE_ICONS = {
  terminal: <Terminal className="h-3.5 w-3.5 text-indigo-400" />,
  note: <StickyNote className="h-3.5 w-3.5 text-amber-400" />,
  portal: <Globe className="h-3.5 w-3.5 text-sky-400" />,
  draw: <PenTool className="h-3.5 w-3.5 text-rose-400" />,
  tidy: <LayoutGrid className="h-3.5 w-3.5 text-emerald-400" />,
  sun: <Sun className="h-3.5 w-3.5 text-amber-300" />,
  moon: <Moon className="h-3.5 w-3.5 text-indigo-300" />
};
