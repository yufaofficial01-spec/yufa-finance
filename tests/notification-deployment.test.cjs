'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
const config = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.worker.jsonc'), 'utf8'));

test('production release deploys Cloudflare Worker assets without mutating Supabase', () => {
  const assets = workflow.indexOf('Build production Worker assets');
  const workerDeploy = workflow.indexOf('Deploy Cloudflare Worker backend and minute-boundary Durable Object');
  assert.ok(assets >= 0 && workerDeploy > assets);
  assert.ok(!workflow.includes('wrangler pages deploy'));
  assert.ok(workflow.includes('Cloudflare Pages deploys the public app directly from its connected GitHub main branch'));
  assert.ok(workflow.includes('wrangler deploy --config wrangler.worker.jsonc --keep-vars'));
  assert.ok(workflow.includes('scripts/build-pages.sh'));
  assert.ok(workflow.includes('scripts/build-worker-assets.sh'));
  assert.ok(!workflow.includes('supabase db push'));
  assert.ok(!workflow.includes('Apply ordered Supabase migrations'));
  assert.ok(!workflow.includes('supabase secrets set'));
  assert.ok(!workflow.includes('Deploy agenda push Edge Function'));
  assert.ok(workflow.includes('No Supabase database or Edge Function mutation'));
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
  assert.ok(!config.assets.run_worker_first.includes('/billing/*'), 'removed billing route must not be intercepted by the Worker');
  assert.deepEqual(config.durable_objects.bindings, [
    { name: 'AGENDA_REMINDER_CLOCK', class_name: 'AgendaReminderClock' },
    { name: 'YUFA_AI_RATE_LIMITER', class_name: 'YufaAIRateLimiter' }
  ]);
  assert.deepEqual(config.migrations, [
    { tag: 'v1', new_sqlite_classes: ['AgendaReminderClock'] },
    { tag: 'v2', new_sqlite_classes: ['YufaAIRateLimiter'] }
  ]);
  assert.ok(workflow.includes('AGENDA_REMINDER_CLOCK'));
  assert.ok(workflow.includes('durable_object_namespace'));
});
