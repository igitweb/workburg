// Bundles the renderer with esbuild and copies its static files into dist/.
import { build } from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/renderer/main.js'],
  bundle: true,
  format: 'iife',
  target: 'chrome130',
  outfile: 'dist/renderer.js',
  sourcemap: true,
  logLevel: 'warning',
});
for (const file of ['index.html', 'styles.css']) fs.copyFileSync(`src/renderer/${file}`, `dist/${file}`);
console.log('renderer built');
