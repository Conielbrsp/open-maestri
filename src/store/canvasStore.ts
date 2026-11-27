import { atom } from 'jotai';
import type {
  AppPersistedState,
  CanvasNode,
  ConnectionStyle,
  Floor,
  FreehandDrawing,
  MessageFlight,
  Point,
  ThemeMode,
  ToolMode,
  Workspace
} from '../types';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createInitialState(homeDir: string): AppPersistedState {
  const wsId = uid('ws');
  const groundId = uid('fl');
  const term1 = uid('node');
  const term2 = uid('node');
  const note1 = uid('node');
  const portal1 = uid('node');

  const ground: Floor = {
    id: groundId,
    name: 'Ground',
    branch: 'main',
    cwd: homeDir,
    statusState: 'working',
    statusText: 'Ready for multi-agent orchestration',
    camera: { x: -80, y: -40, zoom: 1 },
    drawings: [],
    nodes: [
      {
        id: term1,
        zIndex: 1,
        frame: { x: 60, y: 80, width: 540, height: 360 },
        content: {
          kind: 'terminal',
          name: 'Maestro',
          preset: 'shell',
          command: '',
          cwd: homeDir,
          role: 'Lead coordinator. Delegates work to connected agents via omaestri CLI.',
          color: '#6366f1',
          viewMode: 'terminal',
          chatHistory: [
            {
              id: uid('msg'),
              role: 'agent',
              sender: 'Maestro',
              text: 'Terminal ready. Use the floating Composer below or switch between Terminal and Chat views!',
              ts: Date.now()
            }
          ]
        }
      },
      {
        id: term2,
        zIndex: 2,
        frame: { x: 680, y: 120, width: 520, height: 340 },
        content: {
          kind: 'terminal',
          name: 'Scout',
          preset: 'shell',
          command: '',
          cwd: homeDir,
          role: 'Researcher & code reviewer.',
          color: '#10b981',
          viewMode: 'terminal',
          chatHistory: []
        }
      },
      {
        id: note1,
        zIndex: 3,
        frame: { x: 60, y: 490, width: 340, height: 240 },
        content: {
          kind: 'stickyNote',
          name: 'Architecture Notes',
          color: 'amber',
          locked: false,
          preview: false,
          markdown:
            '# OpenMaestri Workspace\n\n- Drag nodes or pan with **Space + Drag** / middle-click\n- Zoom with **Ctrl + Wheel** (crisp native mode at 100%)\n- Wire agents in **Connect Mode (C)**\n- Press **Ctrl + K** for the Command Palette\n- Inside any terminal run:\n  `node "$env:OPEN_MAESTRI_CLI" list`'
        }
      },
      {
        id: portal1,
        zIndex: 4,
        frame: { x: 460, y: 500, width: 520, height: 340 },
        content: {
          kind: 'portal',
          name: 'Docs Portal',
          url: 'https://example.com',
          partition: 'persist:portal-default',
          viewportPreset: 'desktop'
        }
      }
    ],
    connections: [
      { id: uid('rope'), fromNodeId: term1, toNodeId: term2 },
      { id: uid('rope'), fromNodeId: term1, toNodeId: note1 },
      { id: uid('rope'), fromNodeId: term2, toNodeId: portal1 }
    ]
  };

  const ws: Workspace = {
    id: wsId,
    name: 'Main Workspace',
    rootDir: homeDir,
    activeFloorId: groundId,
    floors: [ground]
  };

  return {
    theme: 'dark',
    connectionStyle: 'rope',
    showGrid: true,
    showMinimap: true,
    activeWorkspaceId: wsId,
    workspaces: [ws]
  };
}

export const appStateAtom = atom<AppPersistedState>(createInitialState(''));
export const selectedNodeIdsAtom = atom<Set<string>>(new Set<string>());
export const toolModeAtom = atom<ToolMode>('select');
export const drawColorAtom = atom<string>('#f59e0b');
export const commandPaletteOpenAtom = atom<boolean>(false);
export const sidebarOpenAtom = atom<boolean>(true);
export const connectingFromNodeIdAtom = atom<string | null>(null);
export const connectingPointerAtom = atom<Point | null>(null);
export const messageFlightsAtom = atom<MessageFlight[]>([]);
export const defaultsAtom = atom<{ homeDir: string; defaultShell: string; cliPath: string; ipcPort: number }>({
  homeDir: '',
  defaultShell: 'powershell.exe',
  cliPath: '',
  ipcPort: 0
});

export const activeWorkspaceAtom = atom((get) => {
  const s = get(appStateAtom);
  return s.workspaces.find((w) => w.id === s.activeWorkspaceId) ?? s.workspaces[0];
});

export const activeFloorAtom = atom((get) => {
  const ws = get(activeWorkspaceAtom);
  if (!ws) return null;
  return ws.floors.find((f) => f.id === ws.activeFloorId) ?? ws.floors[0] ?? null;
});

export function updateActiveFloor(
  state: AppPersistedState,
  updater: (floor: Floor, ws: Workspace) => Floor
): AppPersistedState {
  return {
    ...state,
    workspaces: state.workspaces.map((ws) => {
      if (ws.id !== state.activeWorkspaceId) return ws;
      return {
        ...ws,
        floors: ws.floors.map((fl) => (fl.id === ws.activeFloorId ? updater(fl, ws) : fl))
      };
    })
  };
}

export function tidyFloorNodes(nodes: CanvasNode[]): CanvasNode[] {
  const sorted = [...nodes].sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x);
  const cols = Math.max(1, Math.ceil(Math.sqrt(sorted.length)));
  const gapX = 56;
  const gapY = 56;
  let curX = 60;
  let curY = 60;
  let rowHeight = 0;

  return sorted.map((node, idx) => {
    if (idx > 0 && idx % cols === 0) {
      curX = 60;
      curY += rowHeight + gapY;
      rowHeight = 0;
    }
    const updated: CanvasNode = {
      ...node,
      frame: { ...node.frame, x: curX, y: curY }
    };
    curX += node.frame.width + gapX;
    rowHeight = Math.max(rowHeight, node.frame.height);
    return updated;
  });
}

export type SetThemeAction = ThemeMode;
export type SetConnectionStyleAction = ConnectionStyle;
export type DrawingDraft = FreehandDrawing;
