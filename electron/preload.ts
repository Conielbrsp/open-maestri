import { contextBridge, ipcRenderer } from 'electron';
import type { AppPersistedState, OpenMaestriBridge } from '../src/types';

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
    onData: (listener) => {
      const handler = (_ev: Electron.IpcRendererEvent, payload: { terminalId: string; data: string }) =>
        listener(payload);
      ipcRenderer.on('omaestri:pty:data', handler);
      return () => ipcRenderer.removeListener('omaestri:pty:data', handler);
    },
    onExit: (listener) => {
      const handler = (_ev: Electron.IpcRendererEvent, payload: { terminalId: string; code: number }) =>
        listener(payload);
      ipcRenderer.on('omaestri:pty:exit', handler);
      return () => ipcRenderer.removeListener('omaestri:pty:exit', handler);
    }
  },
  floor: {
    createGitWorktree: (opts) => ipcRenderer.invoke('omaestri:floor:createWorktree', opts)
  },
  cli: {
    onExternalAction: (listener) => {
      const handler = (
        _ev: Electron.IpcRendererEvent,
        event: {
          type: 'ask' | 'noteWrite' | 'noteCreate' | 'portalNavigate' | 'floorStatus';
          payload: Record<string, unknown>;
        }
      ) => listener(event);
      ipcRenderer.on('omaestri:cli:action', handler);
      return () => ipcRenderer.removeListener('omaestri:cli:action', handler);
    }
  },
  dialog: {
    pickDirectory: () => ipcRenderer.invoke('omaestri:dialog:pickDir')
  },
  window: {
    minimize: () => ipcRenderer.send('omaestri:window:minimize'),
    maximize: () => ipcRenderer.send('omaestri:window:maximize'),
    close: () => ipcRenderer.send('omaestri:window:close')
  }
};

contextBridge.exposeInMainWorld('openMaestri', bridge);
