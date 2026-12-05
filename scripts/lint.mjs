// Syntax-checks every shipped script so a broken file fails CI before deploy.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const files = [
  ...readdirSync('dist').filter(f => /\.(m?js)$/.test(f)).map(f => `dist/${f}`),
  ...readdirSync('scripts').map(f => `scripts/${f}`),
  ...readdirSync('tests').map(f => `tests/${f}`),
];
let failed = false;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) { failed = true; console.error(`FAIL ${f}\n${r.stderr}`); } else console.log(`ok ${f}`);
}
process.exit(failed ? 1 : 0);
