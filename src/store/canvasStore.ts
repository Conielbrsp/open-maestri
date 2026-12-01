import { atom } from 'jotai';
import type {
  AppPersistedState,
  Band,
  CanvasNode,
  ConnectionStyle,
  DaemonStatus,
  Floor,
  FreehandDrawing,
  MessageFlight,
  Point,
  RuntimeDefaults,
  TerminalActivityState,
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
  const text1 = uid('node');

  const ground: Floor = {
    id: groundId,
    name: 'Térreo',
    branch: 'main',
    cwd: homeDir,
    statusState: 'working',
    statusText: 'Pronto para orquestração multi-agente',
    camera: { x: -80, y: -40, zoom: 1 },
    drawings: [],
    nodes: [
      {
        id: text1,
        zIndex: 0,
        frame: { x: 60, y: 12, width: 260, height: 64 },
        content: {
          kind: 'textBlock',
          name: 'Título',
          text: 'OpenMaestri',
          fontSize: 32,
          color: '#f4f4f5'
        }
      },
      {
        id: term1,
        zIndex: 1,
        frame: { x: 60, y: 96, width: 540, height: 350 },
        content: {
          kind: 'terminal',
          name: 'Maestro',
          preset: 'shell',
          command: '',
          cwd: homeDir,
          runLocation: 'workspace',
          monitorActivity: true,
          isMaestro: true,
          fontSize: 13,
          role: 'Coordenador principal. Delega tarefas aos agentes conectados via CLI omaestri.',
          color: '#3b82f6',
          viewMode: 'terminal',
          chatHistory: [
            {
              id: uid('msg'),
              role: 'agent',
              sender: 'Maestro',
              text: 'Terminal pronto! Clique com o botão direito em qualquer elemento para abrir o menu completo ou use o botão de Andares 3D no canto inferior direito.',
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
          runLocation: 'workspace',
          monitorActivity: true,
          isMaestro: false,
          fontSize: 13,
          role: 'Pesquisador e revisor de código.',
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
          name: 'Notas da Arquitetura',
          color: 'amber',
          locked: false,
          preview: false,
          markdown:
            '# OpenMaestri\n\n- **Botão direito** em qualquer nó abre o menu completo\n- **Andares 3D** no botão de camadas (canto inferior direito)\n- **Novo Terminal** com presets e abas Detalhes / Aparência / Agente\n- **Ctrl + K** abre a Paleta de Comandos'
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
          viewportPreset: 'desktop',
          isMuted: false,
          showSizeBadge: false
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
    name: 'Espaço Principal',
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
    workspaces: [ws],
    partituras: []
  };
}

export const appStateAtom = atom<AppPersistedState>(createInitialState(''));
export const selectedNodeIdsAtom = atom<Set<string>>(new Set<string>());
export const toolModeAtom = atom<ToolMode>('select');
export const drawToolAtom = atom<'pen' | 'brush' | 'smart' | 'arrow' | 'line' | 'rect'>('pen');
export const drawColorAtom = atom<string>('#ef4444');
export const drawWidthAtom = atom<number>(3);
export const drawDashedAtom = atom<boolean>(false);
export const drawFilledAtom = atom<boolean>(false);
export const commandPaletteOpenAtom = atom<boolean>(false);
export const sidebarOpenAtom = atom<boolean>(true);
export const connectingFromNodeIdAtom = atom<string | null>(null);
export const connectingPointerAtom = atom<Point | null>(null);
export const messageFlightsAtom = atom<MessageFlight[]>([]);
export const floorOverviewOpenAtom = atom<boolean>(false);
export const newTerminalModalAtom = atom<{ open: boolean; editNodeId?: string | null; spawnAt?: Point | null }>({
  open: false,
  editNodeId: null,
  spawnAt: null
});
export const nodeContextMenuAtom = atom<{ nodeId: string; x: number; y: number } | null>(null);
export const copiedNodeAtom = atom<CanvasNode | null>(null);
export const toastMessageAtom = atom<string | null>(null);

export const defaultsAtom = atom<RuntimeDefaults>({
  homeDir: '',
  defaultShell: 'powershell.exe',
  cliPath: '',
  ipcPort: 0
});

/** Live FNV-1a activity per terminal id (busy / settled / idle). */
export const terminalActivityAtom = atom<Record<string, TerminalActivityState>>({});
/** Rust Core Daemon connection status (Named Pipe vs HTTP fallback). */
export const daemonStatusAtom = atom<DaemonStatus>({ connected: false, mode: 'http-fallback' });
/** Pending inter-agent asks reported by the Core Daemon. */
export const asksInFlightAtom = atom<AskInFlightInfo[]>([]);

export interface AskInFlightInfo {
  askId: string;
  fromTerminalId: string;
  toTerminalId: string;
  startedAt?: string;
  promptPreview?: string;
}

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

export const BAND_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#64748b'];
const BAND_PAD = 28;
const BAND_HEADER = 34;

/** Returns a band resized to tightly wrap its member nodes (no-op if it has none). */
export function fitBandToMembers(band: Band, nodes: CanvasNode[]): Band {
  const members = nodes.filter((n) => band.memberNodeIds.includes(n.id));
  if (members.length === 0) return band;
  const minX = Math.min(...members.map((n) => n.frame.x));
  const minY = Math.min(...members.map((n) => n.frame.y));
  const maxX = Math.max(...members.map((n) => n.frame.x + n.frame.width));
  const maxY = Math.max(...members.map((n) => n.frame.y + n.frame.height));
  return {
    ...band,
    x: minX - BAND_PAD,
    y: minY - BAND_PAD - BAND_HEADER,
    width: maxX - minX + BAND_PAD * 2,
    height: maxY - minY + BAND_PAD * 2 + BAND_HEADER
  };
}

/** Node ids whose center lies inside the band bounds. */
export function nodesInsideBand(band: Band, nodes: CanvasNode[]): string[] {
  return nodes
    .filter((n) => {
      const cx = n.frame.x + n.frame.width / 2;
      const cy = n.frame.y + n.frame.height / 2;
      return cx >= band.x && cx <= band.x + band.width && cy >= band.y && cy <= band.y + band.height;
    })
    .map((n) => n.id);
}

export function createBand(nodes: CanvasNode[], selectedIds: Set<string>, at: Point, index: number): Band {
  const base: Band = {
    id: uid('band'),
    title: `Banda ${index + 1}`,
    color: BAND_COLORS[index % BAND_COLORS.length],
    x: at.x,
    y: at.y,
    width: 640,
    height: 420,
    memberNodeIds: nodes.filter((n) => selectedIds.has(n.id)).map((n) => n.id)
  };
  return fitBandToMembers(base, nodes);
}
