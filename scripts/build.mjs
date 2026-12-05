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
  '__APP_JS__': 'dist/app.js',
  '__LINKEDIN_HTML__': 'dist/linkedin.html',
  '__LINKEDIN_THEME_CSS__': 'dist/linkedin-theme.css',
  '__LINKEDIN_CSS__': 'dist/linkedin.css',
  '__LINKEDIN_MJS__': 'dist/linkedin.mjs',
  '__LINKEDIN_PARSE_MJS__': 'dist/linkedin-parse.mjs'
};
// LinkedIn Wrapped reuses the GitHub theme with the accent colours swapped, so the two stay in sync.
const accents = {'#b1f97b':'#6cb4ff','#b7ff79':'#78bcff','#d9fb54':'#5aa9f0',
  '#79ddc6':'#78bcff','#91e49d':'#78bcff','#6dbe92':'#6da8d8','#3d5b50':'#3d5a73','#4e7660':'#4e6f8f','#436153':'#436079','#172b23':'#172836','#12251d':'#12202d'};
let theme = ['dist/style.css','dist/programmer.css','dist/wrapped.css'].map(f => readFileSync(join(root, f), 'utf8')).join('\n');
for (const [from, to] of Object.entries(accents)) theme = theme.replaceAll(from, to);
writeFileSync(join(root, 'dist', 'linkedin-theme.css'), theme);
let output = source;
// Replacer function: asset text may contain "$&" or "$'" which a plain string would interpret.
for (const [marker, file] of Object.entries(assets)) output = output.replace(marker, () => JSON.stringify(readFileSync(join(root, file), 'utf8')));
mkdirSync(join(root, 'dist', 'server'), {recursive:true});
writeFileSync(join(root, 'dist', 'server', 'index.js'), output);
