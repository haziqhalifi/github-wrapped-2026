import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = process.cwd();
const source = readFileSync(join(root, 'worker', 'index.js'), 'utf8');
const assets = {
  '__INDEX_HTML__': 'dist/index.html',
  '__SUMMARY_HTML__': 'dist/summary.html',
  '__STYLE_CSS__': 'dist/style.css',
  '__PROGRAMMER_CSS__': 'dist/programmer.css',
  '__WRAPPED_CSS__': 'dist/wrapped.css',
  '__SUMMARY_CSS__': 'dist/summary.css',
  '__SUMMARY_JS__': 'dist/summary.js',
  '__APP_JS__': 'dist/app.js'
};
let output = source;
for (const [marker, file] of Object.entries(assets)) output = output.replace(marker, JSON.stringify(readFileSync(join(root, file), 'utf8')));
mkdirSync(join(root, 'dist', 'server'), {recursive:true});
writeFileSync(join(root, 'dist', 'server', 'index.js'), output);
