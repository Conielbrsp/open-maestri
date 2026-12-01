/**
 * CoreDaemonSupervisor — runs the dual-mode Rust `open-maestri --serve` Core
 * Daemon as a child process and talks to it over NDJSON stdio.
 *
 *  Main -> Daemon : state, ptyOutput, queryResult, connect, ropeCut
 *  Daemon -> Main : ready, deliverPrompt, ptyWrite, query, connect, ropeCut,
 *                   placeNode, asksInFlight
 *
 * Agent CLIs connect to the daemon over a Windows Named Pipe / Unix socket
 * advertised in the `ready` frame (`OPEN_MAESTRI_PIPE`). If the binary is not
 * built yet, the supervisor stays in `http-fallback` mode and the app keeps
 * working through the legacy local HTTP CLI server.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { SafeRpcFramer } from './rpcFramer';
import type { SpatialSnapshotWire } from './stateAdapter';

export type DaemonFrame = { type: string; [key: string]: unknown };

export interface DaemonStatusInfo {
  connected: boolean;
  mode: 'rust-daemon' | 'http-fallback';
  socketPath?: string;
  envVarName?: string;
  pid?: number;
  binaryPath?: string | null;
  lastError?: string;
}

export interface DeliverPromptFrame {
  type: 'deliverPrompt';
  askId: string;
  fromTerminalId: string;
  fromName: string;
  toTerminalId: string;
  toName: string;
  prompt: string;
  replyExpected: boolean;
  raw?: boolean;
}

export function resolveCoreBinary(repoRoot: string): string | null {
  const bin = process.platform === 'win32' ? 'open-maestri.exe' : 'open-maestri';
  const envOverride = process.env.OPEN_MAESTRI_CORE_BIN?.trim();
  if (envOverride && fs.existsSync(envOverride)) return path.resolve(envOverride);

  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    resourcesPath ? path.join(resourcesPath, 'cli', bin) : '',
    path.join(repoRoot, 'target', 'release', bin),
    path.join(repoRoot, 'target', 'debug', bin)
  ].filter(Boolean);
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

export class CoreDaemonSupervisor extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null;
  private readonly framer = new SafeRpcFramer<DaemonFrame>();
  private status: DaemonStatusInfo = { connected: false, mode: 'http-fallback' };
  private stopping = false;
  private restarts = 0;
  private lastSnapshot: SpatialSnapshotWire | null = null;

  constructor(
    private readonly opts: {
      repoRoot: string;
      binaryPath?: string;
      readyTimeoutMs?: number;
      maxRestarts?: number;
    }
  ) {
    super();
  }

  getStatus(): DaemonStatusInfo {
    return { ...this.status };
  }

  isConnected(): boolean {
    return this.status.connected && this.child !== null;
  }

  /** Environment variables to inject into every PTY so agent CLIs find the daemon. */
  getPtyEnv(): Record<string, string> {
    if (!this.isConnected() || !this.status.socketPath) return {};
    const env: Record<string, string> = {
      [this.status.envVarName || 'OPEN_MAESTRI_PIPE']: this.status.socketPath
    };
    if (process.platform !== 'win32') env.OPEN_MAESTRI_SOCKET = this.status.socketPath;
    if (this.status.binaryPath) env.OPEN_MAESTRI_CORE_BIN = this.status.binaryPath;
    return env;
  }

  async start(): Promise<DaemonStatusInfo> {
    this.stopping = false;
    const binaryPath = this.opts.binaryPath ?? resolveCoreBinary(this.opts.repoRoot);
    if (!binaryPath) {
      this.setStatus({
        connected: false,
        mode: 'http-fallback',
        binaryPath: null,
        lastError: 'Rust core binary not found (run npm run build:core); using HTTP fallback'
      });
      return this.getStatus();
    }
    return this.spawnDaemon(binaryPath);
  }

  async stop(): Promise<void> {
    this.stopping = true;
    const proc = this.child;
    this.child = null;
    if (proc && !proc.killed) {
      try {
        proc.stdin.end();
        proc.kill();
      } catch {
        // ignore
      }
    }
    this.setStatus({ ...this.status, connected: false });
  }

  send(frame: DaemonFrame): boolean {
    if (!this.child || !this.child.stdin.writable || !this.status.connected) return false;
    try {
      this.child.stdin.write(SafeRpcFramer.encode(frame), 'utf8');
      return true;
    } catch (err) {
      this.emit('protocolError', err instanceof Error ? err : new Error(String(err)));
      return false;
    }
  }

  syncState(snapshot: SpatialSnapshotWire): boolean {
    this.lastSnapshot = snapshot;
    return this.send({ type: 'state', ...snapshot });
  }

  sendPtyOutput(terminalId: string, chunk: string): boolean {
    return this.send({ type: 'ptyOutput', terminalId, chunk, timestamp: new Date().toISOString() });
  }

  /** Resolves a waiting `ask` (requestId === askId) with the target terminal's reply. */
  resolveAsk(askId: string, output: string): boolean {
    return this.send({ type: 'queryResult', requestId: askId, ok: true, data: { output } });
  }

  private setStatus(next: DaemonStatusInfo): void {
    this.status = next;
    this.emit('status', this.getStatus());
  }

  private spawnDaemon(binaryPath: string): Promise<DaemonStatusInfo> {
    return new Promise((resolve) => {
      this.framer.reset();
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(readyTimer);
        resolve(this.getStatus());
      };

      let proc: ChildProcessWithoutNullStreams;
      try {
        proc = spawn(binaryPath, ['--serve'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      } catch (err) {
        this.setStatus({
          connected: false,
          mode: 'http-fallback',
          binaryPath,
          lastError: `Failed to spawn core daemon: ${err instanceof Error ? err.message : String(err)}`
        });
        resolve(this.getStatus());
        return;
      }
      this.child = proc;

      const readyTimer = setTimeout(() => {
        if (!this.status.connected) {
          try {
            proc.kill();
          } catch {
            // ignore
          }
          this.setStatus({ connected: false, mode: 'http-fallback', binaryPath, lastError: 'Core daemon ready timeout' });
          finish();
        }
      }, this.opts.readyTimeoutMs ?? 5000);
      readyTimer.unref?.();

      proc.stdout.setEncoding('utf8');
      proc.stderr.setEncoding('utf8');
      proc.stdin.on('error', (err) => {
        if (!this.stopping) this.emit('protocolError', err);
      });
      proc.stdout.on('data', (chunk: string) => {
        const { frames, errors } = this.framer.push(chunk);
        errors.forEach((e) => this.emit('protocolError', e.error));
        for (const frame of frames) {
          if (frame.type === 'ready') {
            this.restarts = 0;
            this.setStatus({
              connected: true,
              mode: 'rust-daemon',
              socketPath: String(frame.envVarValue ?? ''),
              envVarName: String(frame.envVarName ?? 'OPEN_MAESTRI_PIPE'),
              pid: Number(frame.pid ?? proc.pid),
              binaryPath
            });
            if (this.lastSnapshot) this.syncState(this.lastSnapshot);
            this.emit('ready', frame);
            finish();
          } else {
            this.emit(frame.type, frame);
          }
        }
      });
      proc.stderr.on('data', (chunk: string) => this.emit('stderr', chunk));
      proc.on('error', (err) => {
        this.setStatus({ connected: false, mode: 'http-fallback', binaryPath, lastError: err.message });
        finish();
      });
      proc.on('close', (code) => {
        if (this.child === proc) this.child = null;
        const wasConnected = this.status.connected;
        this.setStatus({
          connected: false,
          mode: 'http-fallback',
          binaryPath,
          lastError: `Core daemon exited (code=${code ?? 'null'})`
        });
        finish();
        if (!this.stopping && wasConnected && this.restarts < (this.opts.maxRestarts ?? 3)) {
          this.restarts += 1;
          const t = setTimeout(() => void this.spawnDaemon(binaryPath), 500 * 2 ** (this.restarts - 1));
          t.unref?.();
        }
      });
    });
  }
}
