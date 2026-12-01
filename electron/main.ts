import { app, BrowserWindow, dialog, ipcMain, protocol, session, shell } from 'electron';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AppPersistedState, DaemonStatus, TerminalActivityState } from '../src/types';
import { CoreDaemonSupervisor, type DaemonFrame, type DeliverPromptFrame } from './coreDaemonSupervisor';
import { TerminalIdleDetector, stripAnsi } from './idleDetector';
import { toSpatialSnapshot } from './stateAdapter';

const execFileAsync = promisify(execFile);

/** Repository root (dist-electron/ -> ..). Used to locate target/{release,debug}/open-maestri(.exe). */
const REPO_ROOT = path.resolve(__dirname, '..');
const MAX_BUFFER = 64_000;
const TRIM_BUFFER_TO = 48_000;
const ALLOWED_PARTITION = /^persist:(portal|ws|node)-[A-Za-z0-9_.-]+$/;

interface PtySession {
  id: string;
  workspaceId: string;
  mode: 'pty' | 'pipe';
  write: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  kill: () => void;
  buffer: string;
  idle: TerminalIdleDetector;
  activity: TerminalActivityState;
  /** Active reply captures for pending `ask` requests targeting this terminal. */
  captures: Set<{ text: string }>;
}

const sessions = new Map<string, PtySession>();
let mainWindow: BrowserWindow | null = null;
let cachedState: AppPersistedState | null = null;
let ipcPort = 0;

const daemon = new CoreDaemonSupervisor({ repoRoot: REPO_ROOT });

protocol.registerSchemesAsPrivileged([
  { scheme: 'open-maestri-asset', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'open-maestri-portal', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

// ---------------------------------------------------------------------------
// State persistence
// ---------------------------------------------------------------------------

function getStateFilePath(): string {
  return path.join(app.getPath('userData'), 'open-maestri-state.json');
}

function loadStateFromDisk(): AppPersistedState | null {
  const file = getStateFilePath();
  if (!fs.existsSync(file)) return null;
  try {
    cachedState = JSON.parse(fs.readFileSync(file, 'utf8')) as AppPersistedState;
    daemon.syncState(toSpatialSnapshot(cachedState));
    return cachedState;
  } catch {
    return null;
  }
}

/** Atomic write (temp file + rename) so a crash never leaves a half-written state file. */
function saveStateToDisk(state: AppPersistedState): void {
  cachedState = state;
  const file = getStateFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  try {
    fs.renameSync(tmp, file);
  } catch {
    fs.copyFileSync(tmp, file);
    fs.rmSync(tmp, { force: true });
  }
  daemon.syncState(toSpatialSnapshot(state));
}

// ---------------------------------------------------------------------------
// PTY sessions
// ---------------------------------------------------------------------------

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

function sendToRenderer(channel: string, payload: unknown): void {
  mainWindow?.webContents.send(channel, payload);
}

function sendCliAction(type: string, payload: Record<string, unknown>): void {
  sendToRenderer('omaestri:cli:action', { type, payload });
}

function appendBuffer(session: PtySession, chunk: string): void {
  session.buffer += chunk;
  if (session.buffer.length > MAX_BUFFER) {
    session.buffer = session.buffer.slice(session.buffer.length - TRIM_BUFFER_TO);
  }
  for (const cap of session.captures) {
    cap.text = (cap.text + chunk).slice(-MAX_BUFFER);
  }
  session.idle.observe(session.buffer);
  daemon.sendPtyOutput(session.id, chunk);
}

function handlePtyData(session: PtySession, data: string): void {
  appendBuffer(session, data);
  sendToRenderer('omaestri:pty:data', { terminalId: session.id, data });
}

function createSessionShell(
  terminalId: string,
  workspaceId: string,
  mode: 'pty' | 'pipe',
  io: Pick<PtySession, 'write' | 'resize' | 'kill'>
): PtySession {
  const session: PtySession = {
    id: terminalId,
    workspaceId,
    mode,
    ...io,
    buffer: '',
    activity: 'idle',
    captures: new Set(),
    idle: new TerminalIdleDetector({
      onStateChange: (state, hash) => {
        session.activity = state;
        sendToRenderer('omaestri:pty:activity', { terminalId, activity: state, hash });
      }
    })
  };
  return session;
}

function buildPtyEnv(terminalId: string, workspaceId: string): Record<string, string> {
  const daemonEnv = daemon.getPtyEnv();
  const coreBin = daemonEnv.OPEN_MAESTRI_CORE_BIN;
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const basePath = process.env[pathKey] ?? '';
  return {
    ...(process.env as Record<string, string>),
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'OpenMaestri',
    OPEN_MAESTRI_PORT: String(ipcPort),
    OPEN_MAESTRI_TERMINAL_ID: terminalId,
    OPEN_MAESTRI_NODE_ID: terminalId,
    OPEN_MAESTRI_WORKSPACE_ID: workspaceId,
    OPEN_MAESTRI_CLI: getCliScriptPath(),
    ...daemonEnv,
    // Expose the Rust `open-maestri` binary directly on PATH inside agent terminals.
    [pathKey]: coreBin ? `${path.dirname(coreBin)}${path.delimiter}${basePath}` : basePath
  };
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
  if (existing) return { ok: true, mode: existing.mode };

  const shellPath = process.platform === 'win32' ? 'powershell.exe' : getDefaultShell();
  const safeCwd = opts.cwd && fs.existsSync(opts.cwd) ? opts.cwd : os.homedir();
  const env = buildPtyEnv(opts.terminalId, opts.workspaceId);

  // Real ConPTY via node-pty first; clean fallback to a child_process pipe.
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

    const ptyProc = nodePty.spawn(shellPath, process.platform === 'win32' ? ['-NoLogo'] : [], {
      name: 'xterm-256color',
      cols: opts.cols ?? 90,
      rows: opts.rows ?? 26,
      cwd: safeCwd,
      env
    });

    const session = createSessionShell(opts.terminalId, opts.workspaceId, 'pty', {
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
      }
    });
    sessions.set(opts.terminalId, session);

    ptyProc.onData((data) => handlePtyData(session, data));
    ptyProc.onExit(({ exitCode }) => {
      session.idle.dispose();
      sessions.delete(opts.terminalId);
      sendToRenderer('omaestri:pty:exit', { terminalId: opts.terminalId, code: exitCode });
    });

    if (opts.command && opts.command.trim().length > 0) {
      setTimeout(() => session.write(`${opts.command!.trim()}\r`), 350);
    }
    return { ok: true, pid: ptyProc.pid, mode: 'pty' };
  } catch {
    const args = process.platform === 'win32' ? ['-NoLogo', '-NoExit'] : ['-i'];
    const child: ChildProcessWithoutNullStreams = spawn(shellPath, args, { cwd: safeCwd, env, windowsHide: true });

    const session = createSessionShell(opts.terminalId, opts.workspaceId, 'pipe', {
      write: (data) => child.stdin.write(data.replace(/\r/g, '\n')),
      resize: () => {},
      kill: () => child.kill()
    });
    sessions.set(opts.terminalId, session);

    const onChunk = (chunk: Buffer) => handlePtyData(session, chunk.toString('utf8').replace(/\r?\n/g, '\r\n'));
    child.stdout.on('data', onChunk);
    child.stderr.on('data', onChunk);
    child.on('exit', (code) => {
      session.idle.dispose();
      sessions.delete(opts.terminalId);
      sendToRenderer('omaestri:pty:exit', { terminalId: opts.terminalId, code: code ?? 0 });
    });

    if (opts.command && opts.command.trim().length > 0) {
      setTimeout(() => session.write(`${opts.command!.trim()}\n`), 300);
    }
    return { ok: true, pid: child.pid, mode: 'pipe' };
  }
}

// ---------------------------------------------------------------------------
// Prompt delivery (shared by Rust daemon + HTTP fallback)
// ---------------------------------------------------------------------------

/**
 * Writes a prompt into the target terminal. When `captureReply` is set, waits
 * until the FNV-1a idle detector reports the terminal has settled and returns
 * the visible reply text produced since delivery.
 */
async function deliverPrompt(
  targetId: string,
  prompt: string,
  captureReply: boolean,
  minWaitMs = 1500
): Promise<{ delivered: boolean; output?: string }> {
  const sess = sessions.get(targetId);
  if (!sess) return { delivered: false };

  const capture = { text: '' };
  if (captureReply) sess.captures.add(capture);
  sess.write(prompt);
  // Submit separately so TUIs treat the text as a paste followed by Enter.
  setTimeout(() => sess.write('\r'), 60);

  if (!captureReply) return { delivered: true };

  sess.idle.markActive();
  const started = Date.now();
  // Keep waiting until the terminal settles *after* the minimum think window.
  do {
    await sess.idle.waitForSettle();
  } while (sessions.has(targetId) && (Date.now() - started < minWaitMs || sess.idle.isBusy));

  sess.captures.delete(capture);
  const output = stripAnsi(capture.text).replace(/\n{3,}/g, '\n\n').trim().slice(-6000);
  return { delivered: true, output };
}

function findNodeByName(kind: 'terminal' | 'stickyNote' | 'portal', name: string) {
  const state = cachedState;
  if (!state) return null;
  const wanted = name.trim().toLowerCase();
  for (const ws of state.workspaces) {
    for (const fl of ws.floors) {
      const node = fl.nodes.find(
        (n) => n.content.kind === kind && (n.id === name || n.content.name.toLowerCase() === wanted)
      );
      if (node) return { node, ws, fl };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rust Core Daemon wiring
// ---------------------------------------------------------------------------

function wireDaemon(): void {
  daemon.on('status', (status: DaemonStatus) => sendToRenderer('omaestri:daemon:statusChanged', status));

  daemon.on('deliverPrompt', (frame: DeliverPromptFrame) => {
    sendCliAction('ask', { fromNodeId: frame.fromTerminalId, toNodeId: frame.toTerminalId, prompt: frame.prompt });
    void deliverPrompt(frame.toTerminalId, frame.prompt, frame.replyExpected).then((res) => {
      if (frame.replyExpected) {
        daemon.resolveAsk(
          frame.askId,
          res.delivered ? res.output ?? '' : `Terminal "${frame.toName}" is not running in OpenMaestri.`
        );
      }
    });
  });

  daemon.on('ptyWrite', (frame: DaemonFrame) => {
    sessions.get(String(frame.terminalId))?.write(String(frame.data ?? ''));
  });

  daemon.on('asksInFlight', (frame: DaemonFrame) => sendCliAction('asksInFlight', { asks: frame.asks ?? [] }));
  daemon.on('connect', (frame: DaemonFrame) =>
    sendCliAction('connect', { fromNodeId: frame.sourceId, toNodeId: frame.targetId, connectionId: frame.connectionId })
  );
  daemon.on('ropeCut', (frame: DaemonFrame) =>
    sendCliAction('ropeCut', { connectionId: frame.connectionId, fromNodeId: frame.sourceId, toNodeId: frame.targetId })
  );
  daemon.on('placeNode', (frame: DaemonFrame) => {
    const node = (frame.node ?? {}) as Record<string, unknown>;
    if (node.kind === 'note') {
      sendCliAction('noteCreate', {
        id: node.id,
        name: node.name,
        markdown: node.content ?? '',
        anchorNodeId: frame.anchorNodeId,
        connectToAnchor: frame.connectToAnchor ?? true
      });
    }
  });

  // Fire-and-forget notifications the daemon sends as `query` frames.
  daemon.on('query', (frame: DaemonFrame) => {
    const params = (frame.params ?? {}) as Record<string, unknown>;
    if (frame.method === 'note.write') {
      sendCliAction('noteWrite', { id: params.noteId, name: params.name, markdown: params.content ?? '' });
    } else if (frame.method === 'note.delete') {
      sendCliAction('noteDelete', { ids: params.removedIds ?? [] });
    }
  });

  daemon.on('stderr', (chunk: string) => {
    if (process.env.OPEN_MAESTRI_DEBUG) process.stderr.write(`[core] ${chunk}`);
  });
}

// ---------------------------------------------------------------------------
// HTTP fallback CLI server (127.0.0.1 only)
// ---------------------------------------------------------------------------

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
        const route = `${req.method} ${url.pathname}`;

        switch (route) {
          case 'GET /list': {
            if (!activeFloor) return sendJson(200, { nodes: [], connections: [] });
            return sendJson(200, {
              workspace: activeWs?.name,
              floor: activeFloor.name,
              nodes: activeFloor.nodes.map((n) => ({ id: n.id, kind: n.content.kind, name: n.content.name })),
              connections: activeFloor.connections
            });
          }

          case 'POST /ask': {
            const target = findNodeByName('terminal', String(body.target || ''));
            if (!target) return sendJson(404, { error: `Terminal "${String(body.target || '')}" not found` });
            const prompt = String(body.prompt || '');
            const senderId = String(body.senderId || '');
            if (body.raw) {
              sessions.get(target.node.id)?.write(prompt);
              return sendJson(200, { ok: true, targetId: target.node.id, delivered: sessions.has(target.node.id) });
            }
            sendCliAction('ask', { fromNodeId: senderId, toNodeId: target.node.id, prompt });
            const wait = body.wait !== false;
            void deliverPrompt(target.node.id, prompt, wait).then((r) =>
              sendJson(200, { ok: true, targetId: target.node.id, delivered: r.delivered, output: r.output })
            );
            return;
          }

          case 'GET /check': {
            const target = findNodeByName('terminal', url.searchParams.get('target') || '');
            if (!target) return sendJson(404, { error: 'Terminal not found' });
            const sess = sessions.get(target.node.id);
            return sendJson(200, {
              ok: true,
              name: target.node.content.name,
              activity: sess?.activity ?? 'idle',
              output: stripAnsi(sess?.buffer || '').slice(-4000)
            });
          }

          case 'GET /note/read': {
            const found = findNodeByName('stickyNote', url.searchParams.get('name') || '');
            if (!found || found.node.content.kind !== 'stickyNote') return sendJson(404, { error: 'Note not found' });
            return sendJson(200, {
              ok: true,
              id: found.node.id,
              name: found.node.content.name,
              locked: found.node.content.locked,
              markdown: found.node.content.markdown
            });
          }

          case 'POST /note/create': {
            sendCliAction('noteCreate', {
              name: String(body.name || ''),
              markdown: String(body.markdown || ''),
              anchorNodeId: String(body.senderId || ''),
              connectToAnchor: true
            });
            return sendJson(200, { ok: true });
          }

          case 'POST /note/write':
          case 'POST /note/edit': {
            const found = findNodeByName('stickyNote', String(body.name || ''));
            if (!found || found.node.content.kind !== 'stickyNote') return sendJson(404, { error: 'Note not found' });
            if (found.node.content.locked) return sendJson(423, { error: 'Note is locked' });
            let markdown = String(body.markdown ?? '');
            if (route === 'POST /note/edit') {
              const oldText = String(body.oldText ?? '');
              if (!found.node.content.markdown.includes(oldText)) return sendJson(409, { error: 'old text not found' });
              markdown = found.node.content.markdown.replace(oldText, String(body.newText ?? ''));
            }
            sendCliAction('noteWrite', { id: found.node.id, name: found.node.content.name, markdown });
            return sendJson(200, { ok: true });
          }

          case 'POST /note/delete': {
            const found = findNodeByName('stickyNote', String(body.name || ''));
            if (!found) return sendJson(404, { error: 'Note not found' });
            sendCliAction('noteDelete', { ids: [found.node.id] });
            return sendJson(200, { ok: true });
          }

          case 'POST /connect':
          case 'POST /cut': {
            const resolveAny = (q: string) =>
              findNodeByName('terminal', q) ?? findNodeByName('stickyNote', q) ?? findNodeByName('portal', q);
            const from = resolveAny(String(body.from || ''));
            const to = resolveAny(String(body.to || ''));
            if (!from || !to) return sendJson(404, { error: 'Node not found' });
            sendCliAction(route === 'POST /connect' ? 'connect' : 'ropeCut', {
              fromNodeId: from.node.id,
              toNodeId: to.node.id
            });
            return sendJson(200, { ok: true });
          }

          case 'POST /portal/navigate': {
            sendCliAction('portalNavigate', { name: String(body.name || ''), url: String(body.url || '') });
            return sendJson(200, { ok: true });
          }

          case 'GET /debug':
            return sendJson(200, {
              ok: true,
              httpPort: ipcPort,
              daemon: daemon.getStatus(),
              sessions: [...sessions.values()].map((s) => ({ id: s.id, mode: s.mode, activity: s.activity }))
            });

          default:
            return sendJson(404, { error: 'Unknown endpoint' });
        }
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      ipcPort = typeof addr === 'object' && addr ? addr.port : 0;
      resolve(ipcPort);
    });
  });
}

// ---------------------------------------------------------------------------
// Window, security hardening & IPC
// ---------------------------------------------------------------------------

function hardenSessions(): void {
  // Webviews may only use isolated portal partitions and never get Node or a preload.
  app.on('web-contents-created', (_ev, contents) => {
    contents.on('will-attach-webview', (event, webPreferences, params) => {
      delete (webPreferences as { preload?: string }).preload;
      webPreferences.nodeIntegration = false;
      webPreferences.contextIsolation = true;
      webPreferences.sandbox = true;
      const partition = String(params.partition || '');
      if (!ALLOWED_PARTITION.test(partition)) {
        event.preventDefault();
        return;
      }
      if (!/^(https?:|open-maestri-portal:|about:blank)/i.test(String(params.src || 'about:blank'))) {
        event.preventDefault();
      }
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
  });

  app.on('session-created', (sess) => {
    sess.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(['clipboard-sanitized-write', 'fullscreen'].includes(permission));
    });
  });
}

function registerSchemes(): void {
  const assetRoot = path.resolve(app.getPath('userData'), 'assets');
  fs.mkdirSync(assetRoot, { recursive: true });
  session.defaultSession.protocol.handle('open-maestri-asset', (request) => {
    const rel = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '');
    const target = path.resolve(assetRoot, rel);
    // Anti path-traversal: must remain inside the asset root.
    if (target !== assetRoot && !target.startsWith(assetRoot + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) return new Response('Not found', { status: 404 });
    return new Response(fs.readFileSync(target));
  });
  session.defaultSession.protocol.handle(
    'open-maestri-portal',
    () =>
      new Response(
        '<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;background:#18181b;color:#e4e4e7;display:grid;place-items:center;height:100vh;margin:0"><div>OpenMaestri Portal</div></body>',
        { headers: { 'Content-Type': 'text/html' } }
      )
  );
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#18181b',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#18181b', symbolColor: '#a1a1aa', height: 36 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      backgroundThrottling: false
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(path.resolve(__dirname, '..', 'dist', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('omaestri:state:load', () => loadStateFromDisk());
  ipcMain.handle('omaestri:state:save', (_ev, state: AppPersistedState) => saveStateToDisk(state));
  ipcMain.handle('omaestri:state:defaults', () => {
    const st = daemon.getStatus();
    return {
      homeDir: os.homedir(),
      defaultShell: getDefaultShell(),
      cliPath: getCliScriptPath(),
      ipcPort,
      daemonMode: st.mode,
      socketPath: st.socketPath,
      coreBinPath: st.binaryPath ?? null
    };
  });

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
      sess.idle.dispose();
      sessions.delete(terminalId);
    }
  });
  ipcMain.handle('omaestri:pty:buffer', (_ev, terminalId: string) => stripAnsi(sessions.get(terminalId)?.buffer || ''));
  /** Raw (ANSI-preserving) scrollback for re-hydrating an xterm after a remount. */
  ipcMain.handle('omaestri:pty:scrollback', (_ev, terminalId: string) => sessions.get(terminalId)?.buffer || '');

  ipcMain.handle('omaestri:daemon:status', () => daemon.getStatus());

  ipcMain.handle('omaestri:shell:openExternal', async (_ev, url: string) => {
    if (/^https?:\/\//i.test(String(url))) await shell.openExternal(String(url));
  });

  ipcMain.handle(
    'omaestri:floor:createWorktree',
    async (_ev, opts: { rootDir: string; branchName: string; floorSlug: string }) => {
      try {
        const worktreesDir = path.join(opts.rootDir, '.open-maestri', 'floors');
        fs.mkdirSync(worktreesDir, { recursive: true });
        const targetDir = path.join(worktreesDir, opts.floorSlug);
        await execFileAsync('git', ['worktree', 'add', '-b', opts.branchName, targetDir], { cwd: opts.rootDir });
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

  ipcMain.handle('omaestri:dialog:pickFiles', async () => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Abrir',
      properties: ['openFile', 'multiSelections']
    });
    if (result.canceled) return [];
    return result.filePaths.map((p) => {
      let size = 0;
      try {
        size = fs.statSync(p).size;
      } catch {
        // ignore stat errors
      }
      return { path: p, name: path.basename(p), ext: path.extname(p).toLowerCase(), size };
    });
  });

  ipcMain.handle('omaestri:fs:listDir', async (_ev, dirPath: string) => {
    try {
      const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
      const mapped = entries.map((ent) => {
        const full = path.join(dirPath, ent.name);
        let size = 0;
        if (!ent.isDirectory()) {
          try {
            size = fs.statSync(full).size;
          } catch {
            // ignore
          }
        }
        return { name: ent.name, path: full, isDirectory: ent.isDirectory(), size };
      });
      mapped.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
      return { ok: true, entries: mapped };
    } catch (err) {
      return { ok: false, entries: [], error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('omaestri:fs:readFile', async (_ev, filePath: string) => {
    try {
      const stat = await fs.promises.stat(filePath);
      if (stat.size > 128_000) {
        const fd = await fs.promises.open(filePath, 'r');
        const buf = Buffer.alloc(65_536);
        const { bytesRead } = await fd.read(buf, 0, buf.length, 0);
        await fd.close();
        return { ok: true, content: buf.subarray(0, bytesRead).toString('utf8'), truncated: true };
      }
      const content = await fs.promises.readFile(filePath, 'utf8');
      return { ok: true, content, truncated: false };
    } catch (err) {
      return { ok: false, content: '', truncated: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('omaestri:fs:gitStatus', async (_ev, rootDir: string) => {
    try {
      const [{ stdout: br }, { stdout: st }] = await Promise.all([
        execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: rootDir }),
        execFileAsync('git', ['status', '--porcelain'], { cwd: rootDir })
      ]);
      const lines = st.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const changedTop = new Set<string>();
      for (const l of lines) {
        const rel = l.slice(3).trim().replace(/^"|"$/g, '');
        const seg = rel.split(/[\\/]/)[0];
        if (seg) changedTop.add(seg);
      }
      return { ok: true, branch: br.trim(), changedCount: lines.length, changedTop: [...changedTop] };
    } catch {
      return { ok: false, branch: '', changedCount: 0, changedTop: [] };
    }
  });

  ipcMain.handle('omaestri:shell:revealPath', (_ev, targetPath: string) => {
    if (targetPath) shell.showItemInFolder(String(targetPath));
  });

  ipcMain.handle('omaestri:shell:openPath', async (_ev, targetPath: string) => {
    if (targetPath) await shell.openPath(String(targetPath));
  });

  ipcMain.on('omaestri:window:minimize', () => mainWindow?.minimize());
  ipcMain.on('omaestri:window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('omaestri:window:close', () => mainWindow?.close());
}

hardenSessions();

app.whenReady().then(async () => {
  registerSchemes();
  wireDaemon();
  await startLocalCliServer();
  // Start the Rust Core Daemon before any terminal spawns so PTYs inherit OPEN_MAESTRI_PIPE.
  await daemon.start();
  if (cachedState) daemon.syncState(toSpatialSnapshot(cachedState));
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  for (const sess of sessions.values()) {
    sess.kill();
    sess.idle.dispose();
  }
  sessions.clear();
  void daemon.stop();
  if (process.platform !== 'darwin') app.quit();
});
