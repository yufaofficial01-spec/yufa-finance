'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const adapter = read('cloud/supabase-cloud-adapter.js');
const panel = read('cloud/auth-panel.js');
const migration = read('supabase/migrations/20261204120000_yufa_cross_device_activity_push.sql');
const edge = read('supabase/functions/agenda-push-dispatch/index.ts');
const autoSync = read('tests/cloud-auto-sync.test.cjs');

test('explicit logout unregisters only the current device before local sign-out', () => {
  assert.match(adapter, /async function signOut\(\)[\s\S]*?yufa_unregister_current_device_session[\s\S]*?client\.auth\.signOut\(\{ scope: 'local' \}\)/);
  assert.match(migration, /update public\.yufa_device_sessions[\s\S]*?where session_id = v_session_id and user_id = v_user_id/);
  assert.match(migration, /update public\.yufa_push_subscriptions[\s\S]*?where user_id = v_user_id and device_id = v_device_id/);
  assert.doesNotMatch(migration, /signOut\(\{ scope: 'global' \}\)/);
});

test('activity push event payload is metadata-only and source device is excluded', () => {
  assert.match(migration, /source_device_id text not null/);
  assert.match(migration, /s\.device_id <> e\.source_device_id/);
  assert.match(migration, /s\.created_at <= e\.created_at/);
  assert.match(migration, /d\.status = 'active'/);
  assert.match(migration, /ds\.status = 'active'/);
  assert.match(migration, /auth_session\.not_after is null or auth_session\.not_after > pg_catalog\.now\(\)/);
  assert.match(migration, /notificationsEnabled/);
  assert.match(edge, /title: "YUFA Finance diperbarui"/);
  assert.match(edge, /body: "Ada perubahan data akun dari perangkat lain\."/);
  assert.doesNotMatch(edge, /candidate\.endpoint[^\n]*body|candidate\.p256dh[^\n]*body/);
});

test('activity delivery is idempotent and has bounded retry', () => {
  assert.match(migration, /unique \(event_id, endpoint_hash\)/);
  assert.match(edge, /async function claimActivityDelivery/);
  assert.match(edge, /attempts >= 5/);
  assert.match(edge, /status === "sent" \|\| existing\.status === "expired"/);
  assert.match(edge, /status: expired \? "expired" : "failed"/);
  assert.match(edge, /TTL: 600/);
});

test('remote sync retains realtime and polling fallback with safe conflict handling', () => {
  assert.match(autoSync, /Realtime subscription and polling fallback are both enabled/);
  assert.match(autoSync, /scheduleRemotePoll\(\)[\s\S]*?5000/);
  assert.match(panel, /async function pullRemoteSnapshot/);
  assert.match(panel, /async function alignDeviceToCloudAutomatically/);
  assert.match(panel, /buildAlignmentBackup\(local, remote\.exists \? remote\.document : null, pending, 'conflict'\)/);
});

console.log('cross-device-activity-push: security and sync assertions passed');
