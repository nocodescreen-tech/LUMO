const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

function run(t, status, report) {
  const dir = mkdtempSync(join(tmpdir(), 'lumo-security-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'summary'));
  mkdirSync(join(dir, 'raw'));
  writeFileSync(join(dir, 'raw', 'semgrep-commercial.status'), String(status));
  if (report) writeFileSync(join(dir, 'raw', 'semgrep-commercial.json'), JSON.stringify(report));
  const summaryPath = join(dir, 'step.md');
  const run = spawnSync(process.execPath, [join(__dirname, 'security-summary.cjs'), 'sast', dir], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath } });
  const summary = readFileSync(join(dir, 'summary', 'sast.json'), 'utf8');
  return { code: run.status, log: run.stdout + run.stderr + summary + readFileSync(summaryPath, 'utf8'), scan: JSON.parse(summary).scans[0] };
}

test('clean scan passes', t => {
  const { code, scan } = run(t, 0, { results: [], errors: [], paths: { scanned: ['example.js'] } });
  assert.equal(code, 0);
  assert.equal(scan.state, 'completed');
  assert.equal(scan.scannedFiles, 1);
});

test('scanner diagnostics block release without quoting raw fields', t => {
  const { code, log, scan } = run(t, 0, { results: [], errors: [
    { type: 'Timeout', message: 'sensitive-fixture', path: 'sensitive-fixture' },
    { type: ['ParseError', 'sensitive-fixture'] },
    { type: 'sensitive-fixture' },
  ] });
  assert.equal(code, 1);
  assert.equal(scan.state, 'review-required');
  assert.deepEqual(scan.scannerErrorTypes, { Timeout: 1, ParseError: 1, unclassified: 1 });
  assert.doesNotMatch(log, /sensitive-fixture/);
});

test('scanner crash is blocking with or without a readable report', t => {
  const withReport = run(t, 7, { results: [], errors: [] });
  assert.equal(withReport.code, 1);
  assert.equal(withReport.scan.exitCode, 7);
  const noReport = run(t, 125);
  assert.equal(noReport.code, 1);
  assert.equal(noReport.scan.state, 'unavailable');
  assert.equal(noReport.scan.exitCode, 125);
});

test('source findings still block release', t => {
  const { code, scan, log } = run(t, 0, {
    results:[{ extra: { severity: 'ERROR', message:'sensitive-fixture' } }], errors:[],
  });
  assert.equal(code, 1);
  assert.deepEqual(scan.severity, { ERROR: 1 });
  assert.doesNotMatch(log, /sensitive-fixture/);
});
