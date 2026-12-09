// Read-only check of the LUMO fictitious-data pilot. Never sends cookies or writes.
const assert = require('node:assert/strict');
const origin = 'https://lumo-pilot-demo.onrender.com';
const expectedCommit = process.argv[2];

async function read(path, timeout = 12000) {
  return fetch(new URL(path, origin), {
    method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeout),
    headers: { 'cache-control': 'no-cache' },
  });
}

async function main() {
  assert.match(expectedCommit ?? '', /^[a-f0-9]{40}$/, 'Provide the full tested Git commit SHA.');
  const warmup = await read('/pilot-health', 85000);
  assert.equal(warmup.status, 200, 'Pilot did not return a healthy status.');
  const health = await warmup.json();
  assert.equal(health.ok, true, 'Pilot health check failed.');
  assert.equal(health.environment, 'pilot-fictif', 'Unexpected environment.');
  assert.equal(health.commit, expectedCommit, 'Wrong deployed revision.');
  const checks = [
    ['/pilot-access', 200],
    ['/pos', 303], ['/products', 303], ['/purchases', 303], ['/accounting', 303],
    ['/api/products/export', 401], ['/api/purchases/export', 401],
    ['/api/sales/export', 401], ['/api/finance/journal', 401],
  ];
  const routes = await Promise.all(checks.map(async ([path, status]) => {
    const response = await read(path);
    assert.equal(response.status, status, 'Unexpected HTTP status for ' + path);
    if (status === 303) {
      const location = response.headers.get('location');
      assert.ok(location, 'Missing redirect for ' + path);
      const target = new URL(location, origin);
      assert.equal(target.origin, origin, 'Unexpected redirect origin for ' + path);
      assert.equal(target.pathname, '/pilot-access', 'Unexpected redirect path for ' + path);
    }
    await response.body?.cancel();
    return {path, status};
  }));
  console.log(JSON.stringify({checkedAt: new Date().toISOString(), environment: health.environment,
    commit: health.commit, scope: 'unauthenticated-read-only', routes}, null, 2));
}

main().catch(error => {
  console.error('Render pilot verification failed: ' + error.message);
  process.exitCode = 1;
});
