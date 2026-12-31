import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function findTests(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next' || entry === '.git') continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...findTests(full));
    } else if (entry.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results;
}

const files = findTests('src').sort();
if (files.length === 0) {
  console.error('No *.test.ts files found under src/');
  process.exit(1);
}

const prevOpts = process.env.NODE_OPTIONS ?? '';
const nodeOptions = prevOpts.includes('THREE_CJS_DEPRECATED')
  ? prevOpts
  : `${prevOpts} --disable-warning=THREE_CJS_DEPRECATED`.trim();

const res = spawnSync('npx', ['tsx', '--test', ...files], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});

process.exit(res.status ?? 1);
