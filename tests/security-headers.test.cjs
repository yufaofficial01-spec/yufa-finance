'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const headers = fs.readFileSync(path.join(root, '_headers'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const required = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' wss://yufa-finance-access.pages.dev",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "upgrade-insecure-requests"
];
for (const directive of required) {
  assert.ok(headers.includes('Content-Security-Policy: ' + required.join('; ')) || headers.includes(directive),
    'Pages CSP must include ' + directive);
  assert.ok(worker.includes(directive), 'Worker CSP must include ' + directive);
}
assert.equal((headers.match(/Content-Security-Policy:/g) || []).length, 3,
  'root, HTML and cloud routes must receive the same enforced CSP');
assert.match(headers, /Permissions-Policy: camera=\(self\), microphone=\(\), geolocation=\(\)/);
assert.match(worker, /"Permissions-Policy": "camera=\(self\), microphone=\(\), geolocation=\(\)"/);
assert.doesNotMatch(headers + worker, /unsafe-eval|\*\s*;/,
  'CSP must not permit eval or broad wildcard sources');
assert.doesNotMatch(headers + worker, /yufa-finance-staging\.pages\.dev/,
  'Production CSP must not authorize the staging Pages origin');
console.log('security-headers: Pages and Worker CSP contracts passed');
