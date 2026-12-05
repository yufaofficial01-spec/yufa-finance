'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
const config = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.worker.jsonc'), 'utf8'));

test('production release deploys the built Worker after Supabase migrations and Edge Function', () => {
  const migration = workflow.indexOf('Apply ordered Supabase migrations');
  const edge = workflow.indexOf('Deploy agenda push Edge Function');
  const assets = workflow.indexOf('Build production Worker assets');
  const deploy = workflow.indexOf('Deploy Cloudflare Worker and minute-boundary Durable Object');
  assert.ok(migration >= 0 && edge > migration && assets > edge && deploy > assets);
  assert.match(workflow, /wrangler deploy --config wrangler\\.worker\\.jsonc --keep-vars/);
  assert.match(workflow, /scripts\\/build-pages\\.sh/);
  assert.match(workflow, /scripts\\/build-worker-assets\\.sh/);
  assert.match(workflow, /publish-required-status/);
  assert.match(workflow, /createCommitStatus/);
  assert.match(workflow, /context: 'test'/);
  assert.match(workflow, /context\\.payload\\.pull_request\\?\\.head\\?\\.sha \\|\\| context\\.sha/);
});

test('production Worker preserves dashboard variables and has the singleton clock binding', () => {
  assert.equal(config.name, 'yufa-finance');
  assert.equal(config.account_id, 'bb6e757d8d59eb9e54475a7243de9e2d');
  assert.equal(config.keep_vars, true);
  assert.equal(config.assets.directory, './dist-worker');
  assert.deepEqual(config.durable_objects.bindings, [
    { name: 'AGENDA_REMINDER_CLOCK', class_name: 'AgendaReminderClock' }
  ]);
  assert.deepEqual(config.migrations, [
    { tag: 'v1', new_sqlite_classes: ['AgendaReminderClock'] }
  ]);
  assert.match(workflow, /AGENDA_REMINDER_CLOCK/);
  assert.match(workflow, /durable_object_namespace/);
});
