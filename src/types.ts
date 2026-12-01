export type ThemeMode = 'dark' | 'light';
export type ConnectionStyle = 'rope' | 'circuit';
export type FloorStatusState = 'idle' | 'working' | 'blocked' | 'review' | 'done';
export type NodeKind = 'terminal' | 'stickyNote' | 'portal' | 'textBlock' | 'file' | 'fileTree';
export type ToolMode = 'select' | 'connect' | 'draw';
export type DrawToolKind = 'pen' | 'brush' | 'smart' | 'arrow' | 'line' | 'rect';
export type TerminalPreset = 'shell' | 'claude' | 'codex' | 'antigravity' | 'opencode' | 'gemini';
export type TerminalActivityState = 'idle' | 'busy' | 'settled';

export interface DaemonStatus {
  connected: boolean;
  mode: 'rust-daemon' | 'http-fallback';
  pipePath?: string;
  endpoint?: string;
  pid?: number;
  error?: string;
}

export interface RuntimeDefaults {
  homeDir: string;
  defaultShell: string;
  cliPath: string;
  ipcPort: number;
  pipePath?: string;
  daemonMode?: 'rust-daemon' | 'http-fallback';
}

export interface ExternalCliActionEvent {
  type:
    | 'ask'
    | 'noteWrite'
    | 'noteCreate'
    | 'portalNavigate'
    | 'floorStatus'
    | 'bandCreate'
    | 'asksInFlight';
  payload: Record<string, unknown>;
}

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

export interface StickyNotePage {
  id: string;
  title: string;
  markdown: string;
}

export interface StickyNoteContent {
  kind: 'stickyNote';
  name: string;
  markdown: string;
  color: 'amber' | 'blue' | 'emerald' | 'rose' | 'violet' | 'slate';
  locked: boolean;
  preview: boolean;
  fontSize?: number;
  fontFamily?: 'mono' | 'sans';
  pages?: StickyNotePage[];
  activePageIndex?: number;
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

export interface FileNodeContent {
  kind: 'file';
  name: string;
  filePath: string;
  ext: string;
  size: number;
}

export interface FileTreeContent {
  kind: 'fileTree';
  name: string;
  rootPath: string;
  viewMode?: 'list' | 'grid';
  showPreview?: boolean;
}

export interface FsEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
}

export interface GitDirStatus {
  ok: boolean;
  branch: string;
  changedCount: number;
  changedTop: string[];
}

export type CanvasNodeContent =
  | TerminalContent
  | StickyNoteContent
  | PortalContent
  | TextBlockContent
  | FileNodeContent
  | FileTreeContent;

export interface CanvasNode {
  id: string;
  frame: NodeFrame;
  zIndex: number;
  isLocked?: boolean;
  chromeHidden?: boolean;
  isUnloaded?: boolean;
  content: CanvasNodeContent;
}

export interface Band {
  id: string;
  title: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  memberNodeIds: string[];
  collapsed?: boolean;
}

export interface RopeConnection {
  id: string;
  fromNodeId: string;
  toNodeId: string;
}

export interface FreehandDrawing {
  id: string;
  shape?: DrawToolKind;
  color: string;
  width: number;
  dashed?: boolean;
  filled?: boolean;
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
  bands?: Band[];
  connections: RopeConnection[];
  drawings: FreehandDrawing[];
  camera: { x: number; y: number; zoom: number };
}

export interface Workspace {
  id: string;
  name: string;
  rootDir: string;
  color?: string;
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
    getDefaults(): Promise<RuntimeDefaults>;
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
    getScrollback?(terminalId: string): Promise<string>;
    onData(listener: (payload: { terminalId: string; data: string }) => void): () => void;
    onExit(listener: (payload: { terminalId: string; code: number }) => void): () => void;
    onActivity?(
      listener: (payload: { terminalId: string; activity: TerminalActivityState; hash?: number }) => void
    ): () => void;
  };
  daemon?: {
    getStatus(): Promise<DaemonStatus>;
    onStatus(listener: (status: DaemonStatus) => void): () => void;
  };
  floor: {
    createGitWorktree(opts: { rootDir: string; branchName: string; floorSlug: string }): Promise<{
      ok: boolean;
      path?: string;
      error?: string;
    }>;
  };
  cli: {
    onExternalAction(listener: (event: ExternalCliActionEvent) => void): () => void;
  };
  shell?: {
    openExternal(url: string): Promise<void>;
    revealPath?(targetPath: string): Promise<void>;
    openPath?(targetPath: string): Promise<void>;
  };
  fs?: {
    listDir(dirPath: string): Promise<{ ok: boolean; entries: FsEntry[]; error?: string }>;
    readFile(filePath: string): Promise<{ ok: boolean; content: string; truncated: boolean; error?: string }>;
    gitStatus(rootDir: string): Promise<GitDirStatus>;
  };
  dialog: {
    pickDirectory(): Promise<string | null>;
    pickFiles?(): Promise<{ path: string; name: string; ext: string; size: number }[]>;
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
