import esbuild from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('dist-electron', { recursive: true });

await Promise.all([
  esbuild.build({
    entryPoints: ['electron/main.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: 'dist-electron/main.cjs',
    external: ['electron', 'node-pty'],
    sourcemap: true
  }),
  esbuild.build({
    entryPoints: ['electron/preload.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: 'dist-electron/preload.cjs',
    external: ['electron'],
    sourcemap: true
  })
]);

// sandbox:true preloads may only require('electron') — fail the build otherwise.
const preload = fs.readFileSync('dist-electron/preload.cjs', 'utf8');
const requires = [...preload.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1]);
const forbidden = requires.filter((r) => r !== 'electron');
if (forbidden.length > 0) {
  console.error(`Sandboxed preload must only require "electron"; found: ${forbidden.join(', ')}`);
  process.exit(1);
}

console.log('Built dist-electron/main.cjs and dist-electron/preload.cjs (sandbox-safe preload)');
