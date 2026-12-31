import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SERVER_DIR = join(process.cwd(), '.next', 'server');

function collectJsFiles(dir) {
  const results = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return results;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectJsFiles(full));
    } else if (entry.endsWith('.js')) {
      results.push(full);
    }
  }
  return results;
}

const files = collectJsFiles(SERVER_DIR);
if (files.length === 0) {
  console.error('No server JS files found under .next/server. Run `bun run build` first.');
  process.exit(1);
}

const offenders = [];
const THREE_PATTERNS = [
  /THREE\.WebGLRenderer/,
  /from\s+["']three["']/,
  /require\(["']three["']\)/,
  /vendor-chunks\/three/,
];

for (const file of files) {
  const content = readFileSync(file, 'utf8');
  for (const pattern of THREE_PATTERNS) {
    if (pattern.test(content)) {
      offenders.push({ file, pattern: String(pattern) });
      break;
    }
  }
}

if (offenders.length > 0) {
  console.error('Server chunk guard failed: found three.js references in server output:');
  for (const o of offenders) {
    console.error(`  - ${o.file} (matched ${o.pattern})`);
  }
  process.exit(1);
}

console.log(`Server chunk guard passed: scanned ${files.length} server JS files, zero three.js references.`);
