export type ThemeMode = 'dark' | 'light';
export type ConnectionStyle = 'rope' | 'circuit';
export type FloorStatusState = 'idle' | 'working' | 'blocked' | 'review' | 'done';
export type NodeKind = 'terminal' | 'stickyNote' | 'portal' | 'textBlock';
export type ToolMode = 'select' | 'connect' | 'draw';
export type TerminalPreset = 'shell' | 'claude' | 'codex' | 'antigravity' | 'opencode' | 'gemini';

export interface Point {
  x: number;
  y: number;
}

export interface NodeFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'peer';
  sender: string;
  text: string;
  ts: number;
}

export interface TerminalContent {
  kind: 'terminal';
  name: string;
  preset: TerminalPreset;
  command: string;
  cwd: string;
  runLocation?: 'workspace' | 'local' | 'wsl';
  monitorActivity?: boolean;
  isMaestro?: boolean;
  fontSize?: number;
  role: string;
  color: string;
  viewMode: 'terminal' | 'chat';
  chatHistory: ChatMessage[];
}

export interface StickyNoteContent {
  kind: 'stickyNote';
  name: string;
  markdown: string;
  color: 'amber' | 'blue' | 'emerald' | 'rose' | 'violet' | 'slate';
  locked: boolean;
  preview: boolean;
}

export interface PortalContent {
  kind: 'portal';
  name: string;
  url: string;
  partition: string;
  viewportPreset: 'desktop' | 'mobile' | 'tablet';
  isMuted?: boolean;
  showSizeBadge?: boolean;
  reloadNonce?: number;
}

export interface TextBlockContent {
  kind: 'textBlock';
  name: string;
  text: string;
  fontSize: number;
  color: string;
}

export type CanvasNodeContent = TerminalContent | StickyNoteContent | PortalContent | TextBlockContent;

export interface CanvasNode {
  id: string;
  frame: NodeFrame;
  zIndex: number;
  isLocked?: boolean;
  chromeHidden?: boolean;
  isUnloaded?: boolean;
  content: CanvasNodeContent;
}

export interface RopeConnection {
  id: string;
  fromNodeId: string;
  toNodeId: string;
}

export interface FreehandDrawing {
  id: string;
  color: string;
  width: number;
  points: Point[];
}

export interface Partitura {
  id: string;
  name: string;
  nodes: CanvasNode[];
  connections: RopeConnection[];
  createdAt: number;
}

export interface Floor {
  id: string;
  name: string;
  branch: string;
  cwd: string;
  statusState: FloorStatusState;
  statusText: string;
  nodes: CanvasNode[];
  connections: RopeConnection[];
  drawings: FreehandDrawing[];
  camera: { x: number; y: number; zoom: number };
}

export interface Workspace {
  id: string;
  name: string;
  rootDir: string;
  activeFloorId: string;
  floors: Floor[];
}

export interface AppPersistedState {
  theme: ThemeMode;
  connectionStyle: ConnectionStyle;
  showGrid: boolean;
  showMinimap: boolean;
  activeWorkspaceId: string;
  workspaces: Workspace[];
  partituras?: Partitura[];
}

export interface MessageFlight {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  text: string;
  color: string;
  startedAt: number;
}

export interface OpenMaestriBridge {
  state: {
    load(): Promise<AppPersistedState | null>;
    save(state: AppPersistedState): Promise<void>;
    getDefaults(): Promise<{ homeDir: string; defaultShell: string; cliPath: string; ipcPort: number }>;
  };
  pty: {
    spawn(opts: {
      terminalId: string;
      workspaceId: string;
      cwd: string;
      command?: string;
      cols?: number;
      rows?: number;
    }): Promise<{ ok: boolean; pid?: number; mode: 'pty' | 'pipe'; error?: string }>;
    write(terminalId: string, data: string): void;
    resize(terminalId: string, cols: number, rows: number): void;
    kill(terminalId: string): Promise<void>;
    getBuffer(terminalId: string): Promise<string>;
    onData(listener: (payload: { terminalId: string; data: string }) => void): () => void;
    onExit(listener: (payload: { terminalId: string; code: number }) => void): () => void;
  };
  floor: {
    createGitWorktree(opts: { rootDir: string; branchName: string; floorSlug: string }): Promise<{
      ok: boolean;
      path?: string;
      error?: string;
    }>;
  };
  cli: {
    onExternalAction(
      listener: (event: {
        type: 'ask' | 'noteWrite' | 'noteCreate' | 'portalNavigate' | 'floorStatus';
        payload: Record<string, unknown>;
      }) => void
    ): () => void;
  };
  dialog: {
    pickDirectory(): Promise<string | null>;
  };
  window: {
    minimize(): void;
    maximize(): void;
    close(): void;
  };
}

declare global {
  interface Window {
    openMaestri: OpenMaestriBridge;
  }
}
