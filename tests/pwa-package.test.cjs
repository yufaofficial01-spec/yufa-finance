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
assert.match(sw, /yufa-finance-shell-v49/);
assert.match(sw, /calendar\.js/);
assert.ok(fs.existsSync(path.join(root, 'calendar.js')));
assert.match(sw, /storage\/cloud-outbox\.js/);
assert.doesNotMatch(sw, /cache\.put\(request,\s*await\s*fetch\(request\)\)/);
assert.match(html, /window\.YUFA_NOTIFY_DEVICE/);
assert.match(html, /YUFA_NOTIFY_DEVICE\('YUFA Finance'/);
console.log('pwa-package: update and device-notification assertions passed');

assert.doesNotMatch(html,/Pasang aplikasi di Android|yufa-login-install-app|_yufaRunInstallPrompt/);
assert.match(sw,/if \(!sameOrigin\) return/);

assert.match(html,/\.\/vendor\/supabase\.js/);
assert.match(html,/Komponen login lokal gagal dimuat/);
assert.doesNotMatch(html,/cdn\.jsdelivr\.net\/npm\/@supabase/);
assert.match(sw,/vendor\/supabase\.js/);

const worker = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const config = fs.readFileSync(path.join(root, 'cloud/supabase-config.js'), 'utf8');
const wrangler = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
assert.match(html, /\.\/vendor\/tailwind\.js/);
assert.match(html, /\.\/vendor\/chart\.umd\.js/);
assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.tailwindcss\.com|cdn\.jsdelivr\.net\/npm\/chart\.js/);
assert.match(sw, /vendor\/tailwind\.js/);
assert.match(sw, /vendor\/chart\.umd\.js/);
assert.match(sw, /url\.pathname\.startsWith\('\/supabase\/'\)/);
assert.match(config, /window\.location\.origin \+ '\/supabase'/);
assert.doesNotMatch(config, /supabase\.co/);
const wranglerConfig = JSON.parse(wrangler);
assert.deepEqual(wranglerConfig.assets.run_worker_first, ['/healthz', '/supabase/*', '/market-data/*']);
assert.deepEqual(wranglerConfig.triggers && wranglerConfig.triggers.crons, ['* * * * *']);
const workerSource = read('worker.js');
assert.match(workerSource, /async scheduled\(controller, env, ctx\)/);
assert.match(workerSource, /YUFA_AGENDA_CRON_SECRET/);
assert.match(workerSource, /functions\/v1\/agenda-push-dispatch/);
assert.match(worker, /SUPABASE_PROXY_PATH/);
assert.match(worker, /realtime/);
assert.match(worker, /Upgrade/);
assert.match(workflow, /chart\.js@4\.4\.4/);
assert.match(workflow, /cdn\.tailwindcss\.com\/3\.4\.17/);
assert.match(workflow, /supabase\/auth\/v1\/health/);
console.log('pwa-network-reliability: same-origin assets, API proxy, and cache bypass assertions passed');

const pagesWorkflow = fs.readFileSync(path.join(root, '.github/workflows/deploy-pages-fallback.yml'), 'utf8');
assert.match(pagesWorkflow, /cp worker\.js dist\/_worker\.js/);
assert.match(pagesWorkflow, /vendor\/supabase\.js/);
assert.match(pagesWorkflow, /supabase\/auth\/v1\/health/);

assert.ok(workflow.includes('apikey: $SUPABASE_PUBLIC_KEY'));
assert.ok(pagesWorkflow.includes('apikey: $SUPABASE_PUBLIC_KEY'));

assert.ok(sw.includes("url.pathname.startsWith('/market-data/')"));

assert.ok(workflow.includes('pull_request:'), 'automated test workflow runs for pull requests');
assert.ok(workflow.includes('YUFA_Finance_1.4.21_Calendar_Investment_2026-12-01'), 'release artifact is named for 1.4.21');
assert.ok(workflow.includes('dist/YUFA_Finance_1.4.21_Calendar_Investment_2026-12-01.zip'));
