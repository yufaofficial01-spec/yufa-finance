'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
assert.match(html, /navigator\.serviceWorker\.register\('\.\/service-worker\.js'/);
assert.match(html, /updateViaCache: 'none'/);
assert.match(html, /yufaSwRegistration\.update\(\)/);
assert.match(html, /controllerchange/);
assert.match(html, /5 \* 60 \* 1000/);
assert.equal(manifest.display, 'standalone');
assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'));
assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512'));
for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(root, icon.src.replace(/^\.\//, ''))));
assert.match(sw, /request\.mode === 'navigate'/);
assert.match(sw, /caches\.match\('\.\/index\.html'\)/);
assert.match(sw, /request\.destination/);
assert.match(sw, /yufa-finance-shell-v38/);
assert.match(sw, /storage\/cloud-outbox\.js/);
assert.doesNotMatch(sw, /cache\.put\(request,\s*await\s*fetch\(request\)\)/);
console.log('pwa-package: 19/19 assertions passed');

assert.match(html,/beforeinstallprompt/);assert.match(html,/appinstalled/);assert.doesNotMatch(html,/stage13-install-app|stage13-install-status/);

assert.match(html,/yufa-login-install-app/);assert.match(html,/_yufaRunInstallPrompt/);
