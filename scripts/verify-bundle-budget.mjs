import assert from 'node:assert/strict';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

// - Measure transfer size from the exported artifacts and require review before raising budgets
const root = 'apps/client/dist/client/_expo/static/js/web';
const files = await Promise.all(
  (await readdir(root))
    .filter((file) => file.endsWith('.js'))
    .map(async (file) => ({
      file,
      gzipBytes: gzipSync(await readFile(path.join(root, file))).length,
    })),
);
assert.ok(files.length > 0, 'Build the web export before checking the bundle budget');
const budget = { entry: 310 * 1024, common: 250 * 1024, route: 24 * 1024, total: 750 * 1024 };
for (const file of files) {
  const kind = file.file.startsWith('entry-')
    ? 'entry'
    : file.file.startsWith('__common-')
      ? 'common'
      : 'route';
  assert.ok(file.gzipBytes <= budget[kind], `${file.file} exceeds the ${kind} transfer budget`);
}
const total = files.reduce((sum, file) => sum + file.gzipBytes, 0);
assert.ok(total <= budget.total, 'Total JavaScript transfer exceeds the reviewed budget');
await mkdir('test-results/performance', { recursive: true });
await writeFile(
  'test-results/performance/bundle.json',
  JSON.stringify({ budget, total, files }, null, 2),
);
console.log(
  `Bundle budget passed: ${Math.round(total / 1024)} KiB gzip across ${files.length} JavaScript chunks`,
);
