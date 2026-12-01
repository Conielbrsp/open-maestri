import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, before, after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

let tmpDir;
let rpcFramerMod;
let idleDetectorMod;
let stateAdapterMod;
let supervisorMod;

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-maestri-test-'));
  const entries = [
    ['rpcFramer', 'electron/rpcFramer.ts'],
    ['idleDetector', 'electron/idleDetector.ts'],
    ['stateAdapter', 'electron/stateAdapter.ts'],
    ['coreDaemonSupervisor', 'electron/coreDaemonSupervisor.ts']
  ];
  await Promise.all(
    entries.map(([name, rel]) =>
      esbuild.build({
        entryPoints: [path.join(repoRoot, rel)],
        bundle: true,
        platform: 'node',
        format: 'esm',
        outfile: path.join(tmpDir, `${name}.mjs`)
      })
    )
  );
  rpcFramerMod = await import(pathToFileURL(path.join(tmpDir, 'rpcFramer.mjs')).href);
  idleDetectorMod = await import(pathToFileURL(path.join(tmpDir, 'idleDetector.mjs')).href);
  stateAdapterMod = await import(pathToFileURL(path.join(tmpDir, 'stateAdapter.mjs')).href);
  supervisorMod = await import(pathToFileURL(path.join(tmpDir, 'coreDaemonSupervisor.mjs')).href);
});

after(() => {
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('SafeRpcFramer', () => {
  it('decodes chunked NDJSON frames with CRLF and isolates malformed lines', () => {
    const { SafeRpcFramer } = rpcFramerMod;
    const framer = new SafeRpcFramer(4096);
    const wire = `${SafeRpcFramer.encode({ type: 'ready', pid: 1 })}not-json\r\n${SafeRpcFramer.encode({ type: 'ping' })}`;
    const mid = Math.floor(wire.length / 2);

    const r1 = framer.push(wire.slice(0, mid));
    const r2 = framer.push(wire.slice(mid));
    const frames = [...r1.frames, ...r2.frames];
    const errors = [...r1.errors, ...r2.errors];

    assert.equal(frames.length, 2);
    assert.equal(frames[0].type, 'ready');
    assert.equal(frames[1].type, 'ping');
    assert.equal(errors.length, 1);
    assert.equal(framer.pending(), '');
  });

  it('rejects frames exceeding maxFrameBytes', () => {
    const { SafeRpcFramer } = rpcFramerMod;
    const framer = new SafeRpcFramer(32);
    const res = framer.push(`${JSON.stringify({ type: 'x', big: 'a'.repeat(64) })}\n`);
    assert.equal(res.frames.length, 0);
    assert.equal(res.errors.length, 1);
  });
});

describe('TerminalIdleDetector (FNV-1a)', () => {
  it('computes deterministic hashes ignoring ANSI escape codes', () => {
    const { fingerprintVisibleContent } = idleDetectorMod;
    const plain = 'Build succeeded\nPS C:\\> ';
    const colored = '\x1b[32mBuild succeeded\x1b[0m\r\n\x1b]0;PowerShell\x07PS C:\\> ';
    assert.equal(fingerprintVisibleContent(plain), fingerprintVisibleContent(colored));
  });

  it('transitions busy -> settled and resolves waitForSettle()', async () => {
    const { TerminalIdleDetector } = idleDetectorMod;
    const states = [];
    const detector = new TerminalIdleDetector({
      idleThresholdMs: 60,
      onStateChange: (s) => states.push(s)
    });
    const waiter = detector.waitForSettle();
    detector.observe('Working on task...');
    assert.equal(detector.isBusy, true);
    await waiter;
    assert.equal(detector.isBusy, false);
    assert.deepEqual(states, ['busy', 'settled']);
    detector.dispose();
  });
});

describe('toSpatialSnapshot', () => {
  it('maps terminals, Fichário notes, portals, bands and connections while omitting textBlocks', () => {
    const { toSpatialSnapshot } = stateAdapterMod;
    const snap = toSpatialSnapshot({
      theme: 'dark',
      connectionStyle: 'rope',
      showGrid: true,
      showMinimap: true,
      activeWorkspaceId: 'ws-1',
      workspaces: [
        {
          id: 'ws-1',
          name: 'Main',
          rootDir: 'C:\\repo',
          activeFloorId: 'fl-1',
          floors: [
            {
              id: 'fl-1',
              name: 'Ground',
              branch: 'main',
              cwd: 'C:\\repo',
              statusState: 'working',
              statusText: '',
              camera: { x: 0, y: 0, zoom: 1 },
              drawings: [],
              bands: [
                { id: 'b-1', title: 'Squad', color: '#3b82f6', x: 0, y: 0, width: 500, height: 300, memberNodeIds: ['n-1'] }
              ],
              nodes: [
                {
                  id: 'n-1',
                  zIndex: 1,
                  frame: { x: 10, y: 20, width: 400, height: 300 },
                  content: {
                    kind: 'terminal',
                    name: 'Maestro',
                    preset: 'shell',
                    command: '',
                    cwd: 'C:\\repo',
                    role: 'Lead',
                    color: '#3b82f6',
                    viewMode: 'terminal',
                    chatHistory: []
                  }
                },
                {
                  id: 'n-2',
                  zIndex: 2,
                  frame: { x: 450, y: 20, width: 300, height: 200 },
                  content: {
                    kind: 'stickyNote',
                    name: 'Spec',
                    markdown: 'fallback',
                    color: 'amber',
                    locked: false,
                    preview: true,
                    activePageIndex: 1,
                    pages: [
                      { id: 'p-1', title: 'P1', markdown: 'page 1' },
                      { id: 'p-2', title: 'P2', markdown: 'page 2 active' }
                    ]
                  }
                },
                {
                  id: 'n-text',
                  zIndex: 0,
                  frame: { x: 0, y: 0, width: 200, height: 50 },
                  content: { kind: 'textBlock', name: 'Title', text: 'Hi', fontSize: 24, color: '#fff' }
                }
              ],
              connections: [{ id: 'c-1', fromNodeId: 'n-1', toNodeId: 'n-2' }]
            }
          ]
        }
      ]
    });

    assert.equal(snap.workspaces.length, 1);
    assert.equal(snap.floors.length, 1);
    assert.equal(snap.nodes.length, 2); // textBlock excluded
    assert.equal(snap.bands.length, 1);
    assert.equal(snap.connections.length, 1);
    const note = snap.nodes.find((n) => n.id === 'n-2');
    assert.equal(note.content, 'page 2 active');
  });
});

describe('CoreDaemonSupervisor', () => {
  it('falls back gracefully to http-fallback when binary is missing', async () => {
    const { CoreDaemonSupervisor } = supervisorMod;
    const sup = new CoreDaemonSupervisor({ repoRoot: tmpDir, binaryPath: path.join(tmpDir, 'nonexistent.exe') });
    const status = await sup.start();
    assert.equal(status.connected, false);
    assert.equal(status.mode, 'http-fallback');
    await sup.stop();
  });

  it('connects end-to-end with compiled Rust open-maestri --serve when present', async () => {
    const { CoreDaemonSupervisor, resolveCoreBinary } = supervisorMod;
    const bin = resolveCoreBinary(repoRoot);
    assert.ok(bin, 'Expected target/debug/open-maestri.exe to be compiled');

    const sup = new CoreDaemonSupervisor({ repoRoot, binaryPath: bin, readyTimeoutMs: 5000 });
    const status = await sup.start();
    assert.equal(status.connected, true);
    assert.equal(status.mode, 'rust-daemon');
    assert.ok(status.socketPath && status.socketPath.length > 0);

    const synced = sup.syncState({
      activeWorkspaceId: 'ws-1',
      workspaces: [],
      floors: [],
      nodes: [],
      bands: [],
      connections: []
    });
    assert.equal(synced, true);
    assert.equal(sup.sendPtyOutput('term-1', 'hello from test\r\n'), true);

    await sup.stop();
    assert.equal(sup.isConnected(), false);
  });
});
