import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

// - Run maintained synthetic journeys instead of duplicating fixtures tied to private roster CSVs
const suites = [
  'test-auth-layout-browser.mjs',
  'test-launch-browser.mjs',
  'test-athlete-availability-browser.mjs',
  'test-varsity-browser.mjs',
  'test-january-browser.mjs',
  'test-draft-controls-browser.mjs',
  'test-admin-scoring-browser.mjs',
  'test-admin-centre-browser.mjs',
];
const results = new Array(suites.length);
let next = 0;
// - Bound independent fixture servers to two workers so browser checks share resources predictably
async function runSuites() {
  while (next < suites.length) {
    const index = next++;
    const suite = suites[index];
    console.log(`Running ${suite}`);
    const passed = await new Promise((resolve) => {
      const child = spawn(process.execPath, ['--experimental-strip-types', `scripts/${suite}`], {
        stdio: 'inherit',
      });
      child.once('error', () => resolve(false));
      child.once('close', (code) => resolve(code === 0));
    });
    results[index] = { suite, passed };
  }
}
await Promise.all([runSuites(), runSuites()]);
await mkdir('test-results/ui', { recursive: true });
await writeFile(
  'test-results/ui/report.json',
  JSON.stringify({ hosted: false, privateSources: false, results }, null, 2),
);
if (results.some((result) => !result.passed)) process.exitCode = 1;
console.log(
  `${results.filter((result) => result.passed).length}/${results.length} synthetic UI suites passed`,
);
