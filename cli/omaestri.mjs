#!/usr/bin/env node
/**
 * OpenMaestri Inter-Agent CLI
 *
 * Delegates automatically to the native Rust Core CLI (`open-maestri.exe`) over
 * Named Pipe / Unix Socket when `OPEN_MAESTRI_PIPE` or `OPEN_MAESTRI_SOCKET` is
 * present, and falls back seamlessly to the local HTTP IPC server
 * (`OPEN_MAESTRI_PORT`) — including `portal navigate`.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const rawArgs = process.argv.slice(2);
const [cmd, ...args] = rawArgs;

function findRustBinary() {
  const bin = process.platform === 'win32' ? 'open-maestri.exe' : 'open-maestri';
  const candidates = [
    process.env.OPEN_MAESTRI_CORE_BIN?.trim(),
    path.join(repoRoot, 'target', 'release', bin),
    path.join(repoRoot, 'target', 'debug', bin)
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

// Delegate to native Rust CLI over Named Pipe / Unix Socket when available
// (keep `portal` on HTTP since portal navigation is host-only).
const hasDaemonEndpoint = Boolean(process.env.OPEN_MAESTRI_PIPE || process.env.OPEN_MAESTRI_SOCKET);
const rustBin = hasDaemonEndpoint && cmd && cmd !== 'portal' ? findRustBinary() : null;
if (rustBin) {
  const res = spawnSync(rustBin, rawArgs, { stdio: 'inherit', env: process.env });
  process.exit(res.status ?? 1);
}

// HTTP fallback (`OPEN_MAESTRI_PORT`)
const port = process.env.OPEN_MAESTRI_PORT;
const senderId = process.env.OPEN_MAESTRI_TERMINAL_ID || process.env.OPEN_MAESTRI_NODE_ID || '';

if (!port) {
  console.error(
    'open-maestri: neither OPEN_MAESTRI_PIPE nor OPEN_MAESTRI_PORT is set (run inside an OpenMaestri terminal).'
  );
  process.exit(1);
}

const base = `http://127.0.0.1:${port}`;

async function req(method, pathname, body) {
  const res = await fetch(`${base}${pathname}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  if (!res.ok) {
    console.error(`open-maestri: error: ${data.error || res.statusText}`);
    process.exit(1);
  }
  return data;
}

if (cmd === 'list') {
  const data = await req('GET', '/list');
  console.log(`Workspace: ${data.workspace} | Floor: ${data.floor}`);
  for (const n of data.nodes) {
    const me = n.id === senderId ? ' (You)' : '';
    console.log(`  [${n.kind}] ${n.name}${me}`);
  }
} else if (cmd === 'ask') {
  const flags = { raw: false, wait: true };
  const positional = [];
  for (const a of args) {
    if (a === '--raw') flags.raw = true;
    else if (a === '--no-wait') flags.wait = false;
    else positional.push(a);
  }
  const [target, ...rest] = positional;
  const prompt = rest.join(' ');
  if (!target || !prompt) {
    console.error('Usage: omaestri ask [--raw] [--no-wait] "<Terminal Name>" "<prompt>"');
    process.exit(1);
  }
  const data = await req('POST', '/ask', { target, prompt, senderId, raw: flags.raw, wait: flags.wait });
  if (data.output) {
    console.log(data.output);
  } else {
    console.log(`Sent prompt to "${target}" (delivered=${data.delivered})`);
  }
} else if (cmd === 'check') {
  const target = args[0];
  if (!target) {
    console.error('Usage: omaestri check "<Terminal Name>"');
    process.exit(1);
  }
  const data = await req('GET', `/check?target=${encodeURIComponent(target)}`);
  console.log(data.output);
} else if (cmd === 'note' && args[0] === 'create') {
  let name = '';
  const bodyParts = [];
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--name' && args[i + 1]) {
      name = args[++i];
    } else {
      bodyParts.push(args[i]);
    }
  }
  await req('POST', '/note/create', { name, markdown: bodyParts.join(' '), senderId });
  console.log(`Created note${name ? ` "${name}"` : ''}`);
} else if (cmd === 'note' && args[0] === 'read') {
  const data = await req('GET', `/note/read?name=${encodeURIComponent(args[1] || '')}`);
  console.log(data.markdown);
} else if (cmd === 'note' && args[0] === 'write') {
  await req('POST', '/note/write', { name: args[1] || '', markdown: args.slice(2).join(' ') });
  console.log(`Updated note "${args[1]}"`);
} else if (cmd === 'note' && args[0] === 'edit') {
  const [name, oldText, newText] = [args[1] || '', args[2] || '', args[3] || ''];
  await req('POST', '/note/edit', { name, oldText, newText });
  console.log(`Edited note "${name}"`);
} else if (cmd === 'note' && args[0] === 'delete') {
  await req('POST', '/note/delete', { name: args[1] || '' });
  console.log(`Deleted note "${args[1]}"`);
} else if (cmd === 'connect') {
  await req('POST', '/connect', { from: args[0] || '', to: args[1] || '' });
  console.log(`Connected "${args[0]}" <-> "${args[1]}"`);
} else if (cmd === 'cut') {
  await req('POST', '/cut', { from: args[0] || '', to: args[1] || '' });
  console.log(`Cut connection "${args[0]}" <-> "${args[1]}"`);
} else if (cmd === 'portal' && args[0] === 'navigate') {
  await req('POST', '/portal/navigate', { name: args[1] || '', url: args[2] || '' });
  console.log(`Navigated portal "${args[1]}" -> ${args[2]}`);
} else if (cmd === 'debug') {
  const data = await req('GET', '/debug');
  console.log(JSON.stringify(data, null, 2));
} else {
  console.log(`OpenMaestri CLI
Commands:
  list                                       List nodes on the active floor
  ask [--raw] [--no-wait] "<Name>" "<prompt>" Send prompt to a terminal
  check "<Name>"                             Read recent terminal output
  note create [--name "<Name>"] "<markdown>" Create a sticky note
  note read "<Name>"                         Read a sticky note
  note write "<Name>" "<markdown>"           Replace a sticky note
  note edit "<Name>" "<old>" "<new>"         Replace text in a sticky note
  note delete "<Name>"                       Delete a sticky note
  connect "<From>" "<To>"                    Connect two nodes with a rope
  cut "<From>" "<To>"                        Remove a rope between two nodes
  portal navigate "<Name>" "<url>"           Navigate a web portal
  debug                                      Show daemon & IPC diagnostics`);
}
