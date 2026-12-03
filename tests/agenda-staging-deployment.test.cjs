'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.agenda-staging.jsonc'), 'utf8'));
const workflow = fs.readFileSync(path.join(root, '.github/workflows/deploy-agenda-staging.yml'), 'utf8');

test('agenda staging uses a distinct Worker name and the development Supabase publishable key', () => {
  assert.equal(config.name, 'yufa-finance-agenda-staging');
  assert.equal(config.main, './worker.js');
  assert.match(config.vars.SUPABASE_PUBLISHABLE_KEY, /^sb_publishable_/);
  assert.equal(config.vars.VAPID_SUBJECT, 'https://yufa-finance-agenda-staging.yufaofficial01.workers.dev');
});

test('agenda staging routes push, auth, market data, and health through the Worker', () => {
  assert.equal(config.assets.binding, 'ASSETS');
  assert.deepEqual(config.assets.run_worker_first, ['/healthz', '/supabase/*', '/market-data/*', '/push/*']);
});

test('agenda staging does not enable Cron before credentials are installed', () => {
  assert.equal(config.triggers, undefined);
  assert.match(workflow, /Deploy isolated staging Worker without Cron/);
  assert.match(workflow, /Bind development Supabase and staging VAPID secrets/);
  assert.match(workflow, /Enable one-minute Cron only after all secrets are installed/);
});

test('staging deployment is manual, explicitly confirmed, and restricted to the feature branch', () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /deploy_agenda_staging:[\s\S]*default: false/);
  assert.match(workflow, /inputs\.deploy_agenda_staging == true/);
  assert.match(workflow, /refs\/heads\/feat\/agenda-web-push-reminders/);
});

test('staging binds only the development service-role secret and generates dedicated VAPID keys', () => {
  assert.match(workflow, /SUPABASE_DEV_SERVICE_ROLE_KEY/);
  assert.match(workflow, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(workflow, /generateKeyPairSync\('ec', \{ namedCurve: 'prime256v1' \}\)/);
  assert.match(workflow, /wrangler secret put VAPID_PUBLIC_KEY/);
  assert.match(workflow, /wrangler secret put VAPID_PRIVATE_KEY/);
  assert.match(workflow, /wrangler secret put SUPABASE_SERVICE_ROLE_KEY/);
});

test('staging verifies the Cron trigger and health endpoints without printing key material', () => {
  assert.match(workflow, /\* \* \* \* \*/);
  assert.match(workflow, /\/push\/vapid-public-key/);
  assert.match(workflow, /Staging VAPID public endpoint: OK/);
  assert.doesNotMatch(workflow, /echo .*VAPID_(?:PUBLIC|PRIVATE)_KEY/);
});
