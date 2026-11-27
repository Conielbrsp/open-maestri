import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AppPersistedState } from '../src/types';

const execFileAsync = promisify(execFile);

interface PtySession {
  id: string;
  workspaceId: string;
  mode: 'pty' | 'pipe';
  write: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  kill: () => void;
  buffer: string;
}

const sessions = new Map<string, PtySession>();
let mainWindow: BrowserWindow | null = null;
let cachedState: AppPersistedState | null = null;
let ipcPort = 0;

function getStateFilePath(): string {
  return path.join(app.getPath('userData'), 'open-maestri-state.json');
}

function loadStateFromDisk(): AppPersistedState | null {
  const file = getStateFilePath();
  if (!fs.existsSync(file)) return null;
  try {
    const raw = fs.readFileSync(file, 'utf8');
    cachedState = JSON.parse(raw) as AppPersistedState;
    return cachedState;
  } catch {
    return null;
  }
}

function saveStateToDisk(state: AppPersistedState): void {
  cachedState = state;
  const file = getStateFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8');
}

function getDefaultShell(): string {
  if (process.platform === 'win32') {
    const pwsh = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
    if (fs.existsSync(pwsh)) return pwsh;
    return process.env.ComSpec || 'powershell.exe';
  }
  return process.env.SHELL || '/bin/bash';
}

function getCliScriptPath(): string {
  return path.resolve(__dirname, '..', 'cli', 'omaestri.mjs');
}

function appendBuffer(session: PtySession, chunk: string): void {
  session.buffer += chunk;
  if (session.buffer.length > 64_000) {
    session.buffer = session.buffer.slice(session.buffer.length - 48_000);
  }
}

function spawnTerminalSession(opts: {
  terminalId: string;
  workspaceId: string;
  cwd: string;
  command?: string;
  cols?: number;
  rows?: number;
}): { ok: boolean; pid?: number; mode: 'pty' | 'pipe'; error?: string } {
  const existing = sessions.get(opts.terminalId);
  if (existing) {
    return { ok: true, mode: existing.mode };
  }

  const shell = process.platform === 'win32' ? 'powershell.exe' : getDefaultShell();
  const safeCwd = opts.cwd && fs.existsSync(opts.cwd) ? opts.cwd : os.homedir();
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'OpenMaestri',
    OPEN_MAESTRI_PORT: String(ipcPort),
    OPEN_MAESTRI_TERMINAL_ID: opts.terminalId,
    OPEN_MAESTRI_WORKSPACE_ID: opts.workspaceId,
    OPEN_MAESTRI_CLI: getCliScriptPath()
  };

  // Try real ConPTY via node-pty first; cleanly fall back to child_process pipe if unavailable
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodePty = require('node-pty') as {
      spawn: (
        file: string,
        args: string[],
        options: Record<string, unknown>
      ) => {
        pid: number;
        onData: (cb: (data: string) => void) => void;
        onExit: (cb: (ev: { exitCode: number }) => void) => void;
        write: (data: string) => void;
        resize: (cols: number, rows: number) => void;
        kill: () => void;
      };
    };

    const args = process.platform === 'win32' ? ['-NoLogo'] : [];
    const ptyProc = nodePty.spawn(shell, args, {
      name: 'xterm-256color',
      cols: opts.cols ?? 90,
      rows: opts.rows ?? 26,
      cwd: safeCwd,
      env
    });

    const session: PtySession = {
      id: opts.terminalId,
      workspaceId: opts.workspaceId,
      mode: 'pty',
      write: (data) => ptyProc.write(data),
      resize: (cols, rows) => {
        try {
          ptyProc.resize(Math.max(10, cols), Math.max(4, rows));
        } catch {
          // ignore resize errors on closing pty
        }
      },
      kill: () => {
        try {
          ptyProc.kill();
        } catch {
          // ignore
        }
      },
      buffer: ''
    };

    sessions.set(opts.terminalId, session);

    ptyProc.onData((data) => {
      appendBuffer(session, data);
      mainWindow?.webContents.send('omaestri:pty:data', { terminalId: opts.terminalId, data });
    });

    ptyProc.onExit(({ exitCode }) => {
      sessions.delete(opts.terminalId);
      mainWindow?.webContents.send('omaestri:pty:exit', { terminalId: opts.terminalId, code: exitCode });
    });

    if (opts.command && opts.command.trim().length > 0) {
      setTimeout(() => session.write(`${opts.command!.trim()}\r`), 350);
    }

    return { ok: true, pid: ptyProc.pid, mode: 'pty' };
  } catch {
    // Fallback to interactive PowerShell/sh pipe
    const args = process.platform === 'win32' ? ['-NoLogo', '-NoExit'] : ['-i'];
    const child: ChildProcessWithoutNullStreams = spawn(shell, args, {
      cwd: safeCwd,
      env,
      windowsHide: true
    });

    const session: PtySession = {
      id: opts.terminalId,
      workspaceId: opts.workspaceId,
      mode: 'pipe',
      write: (data) => {
        const normalized = data.replace(/\r/g, '\n');
        child.stdin.write(normalized);
      },
      resize: () => {},
      kill: () => child.kill(),
      buffer: ''
    };

    sessions.set(opts.terminalId, session);

    const onChunk = (chunk: Buffer) => {
      const text = chunk.toString('utf8').replace(/\r?\n/g, '\r\n');
      appendBuffer(session, text);
      mainWindow?.webContents.send('omaestri:pty:data', { terminalId: opts.terminalId, data: text });
    };

    child.stdout.on('data', onChunk);
    child.stderr.on('data', onChunk);
    child.on('exit', (code) => {
      sessions.delete(opts.terminalId);
      mainWindow?.webContents.send('omaestri:pty:exit', { terminalId: opts.terminalId, code: code ?? 0 });
    });

    if (opts.command && opts.command.trim().length > 0) {
      setTimeout(() => session.write(`${opts.command!.trim()}\n`), 300);
    }

    return { ok: true, pid: child.pid, mode: 'pipe' };
  }
}

function stripAnsi(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
}

function startLocalCliServer(): Promise<number> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      let rawBody = '';
      req.on('data', (c) => (rawBody += c.toString('utf8')));
      req.on('end', () => {
        const sendJson = (status: number, body: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(body));
        };

        let body: Record<string, unknown> = {};
        if (rawBody) {
          try {
            body = JSON.parse(rawBody) as Record<string, unknown>;
          } catch {
            return sendJson(400, { error: 'Invalid JSON body' });
          }
        }

        const state = cachedState;
        const activeWs = state?.workspaces.find((w) => w.id === state.activeWorkspaceId);
        const activeFloor = activeWs?.floors.find((f) => f.id === activeWs.activeFloorId);

        if (req.method === 'GET' && url.pathname === '/list') {
          if (!activeFloor) return sendJson(200, { nodes: [], connections: [] });
          const nodes = activeFloor.nodes.map((n) => ({
            id: n.id,
            kind: n.content.kind,
            name: n.content.name
          }));
          return sendJson(200, {
            workspace: activeWs?.name,
            floor: activeFloor.name,
            nodes,
            connections: activeFloor.connections
          });
        }

        if (req.method === 'POST' && url.pathname === '/ask') {
          const targetName = String(body.target || '');
          const prompt = String(body.prompt || '');
          const senderId = String(body.senderId || '');
          const targetNode = activeFloor?.nodes.find(
            (n) => n.content.kind === 'terminal' && n.content.name.toLowerCase() === targetName.toLowerCase()
          );
          if (!targetNode) return sendJson(404, { error: `Terminal "${targetName}" not found` });
          const sess = sessions.get(targetNode.id);
          if (sess) {
            sess.write(`${prompt}\r`);
          }
          mainWindow?.webContents.send('omaestri:cli:action', {
            type: 'ask',
            payload: { fromNodeId: senderId, toNodeId: targetNode.id, prompt }
          });
          return sendJson(200, { ok: true, targetId: targetNode.id, delivered: Boolean(sess) });
        }

        if (req.method === 'GET' && url.pathname === '/check') {
          const targetName = url.searchParams.get('target') || '';
          const targetNode = activeFloor?.nodes.find(
            (n) => n.content.kind === 'terminal' && n.content.name.toLowerCase() === targetName.toLowerCase()
          );
          if (!targetNode) return sendJson(404, { error: `Terminal "${targetName}" not found` });
          const sess = sessions.get(targetNode.id);
          const clean = stripAnsi(sess?.buffer || '').slice(-4000);
          return sendJson(200, { ok: true, name: targetNode.content.name, output: clean });
        }

        if (req.method === 'GET' && url.pathname === '/note/read') {
          const name = url.searchParams.get('name') || '';
          const note = activeFloor?.nodes.find(
            (n) => n.content.kind === 'stickyNote' && n.content.name.toLowerCase() === name.toLowerCase()
          );
          if (!note || note.content.kind !== 'stickyNote') {
            return sendJson(404, { error: `Note "${name}" not found` });
          }
          return sendJson(200, { ok: true, id: note.id, name: note.content.name, markdown: note.content.markdown });
        }

        if (req.method === 'POST' && url.pathname === '/note/write') {
          const name = String(body.name || '');
          const markdown = String(body.markdown || '');
          mainWindow?.webContents.send('omaestri:cli:action', {
            type: 'noteWrite',
            payload: { name, markdown }
          });
          return sendJson(200, { ok: true });
        }

        if (req.method === 'POST' && url.pathname === '/portal/navigate') {
          const name = String(body.name || '');
          const targetUrl = String(body.url || '');
          mainWindow?.webContents.send('omaestri:cli:action', {
            type: 'portalNavigate',
            payload: { name, url: targetUrl }
          });
          return sendJson(200, { ok: true });
        }

        return sendJson(404, { error: 'Unknown endpoint' });
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      ipcPort = typeof addr === 'object' && addr ? addr.port : 0;
      resolve(ipcPort);
    });
  });
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#18181b',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#18181b',
      symbolColor: '#a1a1aa',
      height: 36
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      backgroundThrottling: false
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.resolve(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('omaestri:state:load', () => loadStateFromDisk());
  ipcMain.handle('omaestri:state:save', (_ev, state: AppPersistedState) => {
    saveStateToDisk(state);
  });
  ipcMain.handle('omaestri:state:defaults', () => ({
    homeDir: os.homedir(),
    defaultShell: getDefaultShell(),
    cliPath: getCliScriptPath(),
    ipcPort
  }));

  ipcMain.handle('omaestri:pty:spawn', (_ev, opts) => spawnTerminalSession(opts));
  ipcMain.on('omaestri:pty:write', (_ev, { terminalId, data }: { terminalId: string; data: string }) => {
    sessions.get(terminalId)?.write(data);
  });
  ipcMain.on('omaestri:pty:resize', (_ev, { terminalId, cols, rows }: { terminalId: string; cols: number; rows: number }) => {
    sessions.get(terminalId)?.resize(cols, rows);
  });
  ipcMain.handle('omaestri:pty:kill', (_ev, terminalId: string) => {
    const sess = sessions.get(terminalId);
    if (sess) {
      sess.kill();
      sessions.delete(terminalId);
    }
  });
  ipcMain.handle('omaestri:pty:buffer', (_ev, terminalId: string) => {
    return stripAnsi(sessions.get(terminalId)?.buffer || '');
  });

  ipcMain.handle(
    'omaestri:floor:createWorktree',
    async (_ev, opts: { rootDir: string; branchName: string; floorSlug: string }) => {
      try {
        const worktreesDir = path.join(opts.rootDir, '.open-maestri', 'floors');
        fs.mkdirSync(worktreesDir, { recursive: true });
        const targetDir = path.join(worktreesDir, opts.floorSlug);
        await execFileAsync('git', ['worktree', 'add', '-b', opts.branchName, targetDir], {
          cwd: opts.rootDir
        });
        return { ok: true, path: targetDir };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle('omaestri:dialog:pickDir', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });

  ipcMain.on('omaestri:window:minimize', () => mainWindow?.minimize());
  ipcMain.on('omaestri:window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('omaestri:window:close', () => mainWindow?.close());
}

app.whenReady().then(async () => {
  await startLocalCliServer();
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  for (const sess of sessions.values()) sess.kill();
  sessions.clear();
  if (process.platform !== 'darwin') app.quit();
});
