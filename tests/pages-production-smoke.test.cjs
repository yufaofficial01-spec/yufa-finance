'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const build = fs.readFileSync(path.join(root, 'scripts/build-pages.sh'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/pages-production-smoke.yml'), 'utf8');

test('Pages bundle stamps the exact checked-out Git commit', () => {
  assert.match(build, /BUILD_COMMIT="\$\(git rev-parse HEAD\)"/);
  assert.match(build, /dist\/build-info\.json/);
  assert.match(build, /test -s dist\/build-info\.json/);
});

test('Pages production verification waits for an exact commit, not just HTTP 200', () => {
  assert.match(workflow, /EXPECTED_SHA:\s*\$\{\{ github\.sha \}\}/);
  assert.match(workflow, /build-info\.json/);
  assert.match(workflow, /actual" != "\$EXPECTED_SHA"/);
});

test('Pages smoke verification covers the Worker health, same-origin proxy, and live market endpoint', () => {
  assert.match(workflow, /\/healthz/);
  assert.match(workflow, /\/supabase\/auth\/v1\/health/);
  assert.match(workflow, /\/market-data\/spot/);
  assert.match(workflow, /vendor\/supabase\.js/);
  assert.match(workflow, /service-worker\.js/);
});
