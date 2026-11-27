#!/usr/bin/env node
/**
 * OpenMaestri Inter-Agent CLI
 * Usage inside any OpenMaestri terminal:
 *   node "$env:OPEN_MAESTRI_CLI" list
 *   node "$env:OPEN_MAESTRI_CLI" ask "Reviewer" "Check src/app.ts"
 *   node "$env:OPEN_MAESTRI_CLI" check "Reviewer"
 *   node "$env:OPEN_MAESTRI_CLI" note read "Spec"
 *   node "$env:OPEN_MAESTRI_CLI" note write "Spec" "# Updated"
 *   node "$env:OPEN_MAESTRI_CLI" portal navigate "Preview" "http://localhost:3000"
 */

const port = process.env.OPEN_MAESTRI_PORT;
const senderId = process.env.OPEN_MAESTRI_TERMINAL_ID || '';

if (!port) {
  console.error('open-maestri: OPEN_MAESTRI_PORT is not set (run inside an OpenMaestri terminal).');
  process.exit(1);
}

const base = `http://127.0.0.1:${port}`;
const [cmd, ...args] = process.argv.slice(2);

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
  const [target, ...rest] = args;
  const prompt = rest.join(' ');
  if (!target || !prompt) {
    console.error('Usage: omaestri ask "<Terminal Name>" "<prompt>"');
    process.exit(1);
  }
  const data = await req('POST', '/ask', { target, prompt, senderId });
  console.log(`Sent prompt to "${target}" (delivered=${data.delivered})`);
} else if (cmd === 'check') {
  const target = args[0];
  if (!target) {
    console.error('Usage: omaestri check "<Terminal Name>"');
    process.exit(1);
  }
  const data = await req('GET', `/check?target=${encodeURIComponent(target)}`);
  console.log(data.output);
} else if (cmd === 'note' && args[0] === 'read') {
  const data = await req('GET', `/note/read?name=${encodeURIComponent(args[1] || '')}`);
  console.log(data.markdown);
} else if (cmd === 'note' && args[0] === 'write') {
  await req('POST', '/note/write', { name: args[1] || '', markdown: args.slice(2).join(' ') });
  console.log(`Updated note "${args[1]}"`);
} else if (cmd === 'portal' && args[0] === 'navigate') {
  await req('POST', '/portal/navigate', { name: args[1] || '', url: args[2] || '' });
  console.log(`Navigated portal "${args[1]}" -> ${args[2]}`);
} else {
  console.log(`OpenMaestri CLI
Commands:
  list                               List nodes on the active floor
  ask "<Name>" "<prompt>"            Send prompt to a terminal
  check "<Name>"                     Read recent terminal output
  note read "<Name>"                 Read a sticky note
  note write "<Name>" "<markdown>"   Update a sticky note
  portal navigate "<Name>" "<url>"   Navigate a web portal`);
}
