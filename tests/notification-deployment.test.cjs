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
  assert.ok(workflow.includes('wrangler deploy --config wrangler.worker.jsonc --keep-vars'));
  assert.ok(workflow.includes('scripts/build-pages.sh'));
  assert.ok(workflow.includes('scripts/build-worker-assets.sh'));
  assert.ok(workflow.includes('publish-required-status'));
  assert.ok(workflow.includes('createCommitStatus'));
  assert.ok(workflow.includes("context: 'test'"));
  assert.ok(workflow.includes('context.payload.pull_request?.head?.sha || context.sha'));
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
  assert.ok(workflow.includes('AGENDA_REMINDER_CLOCK'));
  assert.ok(workflow.includes('durable_object_namespace'));
});
