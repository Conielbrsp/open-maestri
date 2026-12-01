import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppPersistedState,
  DaemonStatus,
  ExternalCliActionEvent,
  OpenMaestriBridge,
  TerminalActivityState
} from '../src/types';

/** Subscribe helper returning an unsubscribe function. */
function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_ev: Electron.IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const bridge: OpenMaestriBridge = {
  state: {
    load: () => ipcRenderer.invoke('omaestri:state:load'),
    save: (state: AppPersistedState) => ipcRenderer.invoke('omaestri:state:save', state),
    getDefaults: () => ipcRenderer.invoke('omaestri:state:defaults')
  },
  pty: {
    spawn: (opts) => ipcRenderer.invoke('omaestri:pty:spawn', opts),
    write: (terminalId, data) => ipcRenderer.send('omaestri:pty:write', { terminalId, data }),
    resize: (terminalId, cols, rows) => ipcRenderer.send('omaestri:pty:resize', { terminalId, cols, rows }),
    kill: (terminalId) => ipcRenderer.invoke('omaestri:pty:kill', terminalId),
    getBuffer: (terminalId) => ipcRenderer.invoke('omaestri:pty:buffer', terminalId),
    getScrollback: (terminalId) => ipcRenderer.invoke('omaestri:pty:scrollback', terminalId),
    onData: (listener) => subscribe<{ terminalId: string; data: string }>('omaestri:pty:data', listener),
    onExit: (listener) => subscribe<{ terminalId: string; code: number }>('omaestri:pty:exit', listener),
    onActivity: (listener) =>
      subscribe<{ terminalId: string; activity: TerminalActivityState; hash?: number }>('omaestri:pty:activity', listener)
  },
  daemon: {
    getStatus: () => ipcRenderer.invoke('omaestri:daemon:status'),
    onStatus: (listener) => subscribe<DaemonStatus>('omaestri:daemon:statusChanged', listener)
  },
  floor: {
    createGitWorktree: (opts) => ipcRenderer.invoke('omaestri:floor:createWorktree', opts)
  },
  cli: {
    onExternalAction: (listener) => subscribe<ExternalCliActionEvent>('omaestri:cli:action', listener)
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke('omaestri:shell:openExternal', url),
    revealPath: (targetPath) => ipcRenderer.invoke('omaestri:shell:revealPath', targetPath),
    openPath: (targetPath) => ipcRenderer.invoke('omaestri:shell:openPath', targetPath)
  },
  fs: {
    listDir: (dirPath) => ipcRenderer.invoke('omaestri:fs:listDir', dirPath),
    readFile: (filePath) => ipcRenderer.invoke('omaestri:fs:readFile', filePath),
    gitStatus: (rootDir) => ipcRenderer.invoke('omaestri:fs:gitStatus', rootDir)
  },
  dialog: {
    pickDirectory: () => ipcRenderer.invoke('omaestri:dialog:pickDir'),
    pickFiles: () => ipcRenderer.invoke('omaestri:dialog:pickFiles')
  },
  window: {
    minimize: () => ipcRenderer.send('omaestri:window:minimize'),
    maximize: () => ipcRenderer.send('omaestri:window:maximize'),
    close: () => ipcRenderer.send('omaestri:window:close')
  }
};

contextBridge.exposeInMainWorld('openMaestri', bridge);
