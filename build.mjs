// Builds `main.js`, which with `manifest.json` and `styles.css` is what Obsidian installs. Everything
// the plugin needs when it runs is inside it, the frames it brings included.
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await readFile(join(here, 'manifest.json'), 'utf8'));

await build({
  absWorkingDir: here,
  entryPoints: ['src/main.js'],
  outfile: 'main.js',
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2021',
  external: ['obsidian'],
  loader: { '.webp': 'binary' },
  banner: { js: `/* Advanced Token Manager ${manifest.version}. Built from the source in src/. */` },
  logLevel: 'info',
});
