// Runs the whole API suite in parts at the same time. Each part has its own database and file folder, so parts cannot affect each other.
// Usage: npm run test:parallel            (TEST_PARTS=3 by default)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const parts = Number(process.env.TEST_PARTS || 3);
const logs = path.resolve('.data/test-logs'); // Playwright empties test-results
fs.mkdirSync(logs, { recursive: true });
const jest = path.resolve('node_modules/jest/bin/jest.js');

const runPart = (n) => new Promise((done) => {
  const report = path.join(logs, `api-${n}.json`);
  fs.rmSync(report, { force: true });
  const log = fs.createWriteStream(path.join(logs, `api-${n}.log`));
  const child = spawn(process.execPath, [jest, '--runInBand', `--shard=${n}/${parts}`, '--json', `--outputFile=${report}`, ...process.argv.slice(2)], {
    cwd: 'apps/api', env: { ...process.env, TEST_DB: `globalminds_test_p${n}` }, stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr.pipe(log);
  child.on('close', (code) => done({ n, code, result: fs.existsSync(report) ? JSON.parse(fs.readFileSync(report, 'utf8')) : null }));
});

const started = Date.now();
const results = await Promise.all(Array.from({ length: parts }, (_, i) => runPart(i + 1)));
const total = { files: 0, passed: 0, failed: 0, skipped: 0 };
for (const { n, code, result } of results) {
  if (!result) { console.log(`Part ${n} did not finish (exit ${code}); see .data/test-logs/api-${n}.log`); continue; }
  total.files += result.numTotalTestSuites; total.passed += result.numPassedTests; total.failed += result.numFailedTests; total.skipped += result.numPendingTests + result.numTodoTests;
  for (const f of result.testResults) {
    const failed = f.assertionResults.filter((t) => t.status === 'failed');
    if (f.status === 'failed') console.log(`FAIL ${path.basename(f.name)}${failed.length ? '' : `\n${f.message}`}`);
    for (const t of failed) console.log(`  x ${t.fullName}\n    ${t.failureMessages.join('\n').split('\n').slice(0, 12).join('\n    ')}`);
  }
}
console.log(`API: ${total.passed} passed, ${total.failed} failed, ${total.skipped} skipped in ${total.files} files, ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(results.every((r) => r.code === 0) ? 0 : 1);
