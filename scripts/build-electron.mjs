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

console.log('Built dist-electron/main.cjs and dist-electron/preload.cjs');
