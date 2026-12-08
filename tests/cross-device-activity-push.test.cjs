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

assert.match(adapter, /async function signOut\(\)[\s\S]*?yufa_unregister_current_device_session[\s\S]*?client\.auth\.signOut\(\{ scope: 'local' \}\)/);
assert.match(migration, /update public\.yufa_device_sessions[\s\S]*?where session_id = v_session_id and user_id = v_user_id/);
assert.match(migration, /update public\.yufa_push_subscriptions[\s\S]*?where user_id = v_user_id and device_id = v_device_id/);
assert.doesNotMatch(adapter, /signOut\(\{ scope: 'global' \}\)/);
assert.doesNotMatch(panel, /Data akun Anda diperbarui dari perangkat lain/);

assert.match(migration, /source_device_id text not null/);
assert.match(migration, /s\.device_id <> e\.source_device_id/);
assert.match(migration, /s\.created_at <= e\.created_at/);
assert.match(migration, /d\.status = 'active'/);
assert.match(migration, /ds\.status = 'active'/);
assert.match(migration, /auth_session\.not_after is null or auth_session\.not_after > pg_catalog\.now\(\)/);
assert.match(migration, /notificationsEnabled/);
const activityTagIndex = edge.indexOf('tag: "yufa-account-activity-');
const payloadStart = edge.lastIndexOf("const payload = {", activityTagIndex);
const payloadEnd = edge.indexOf("};", activityTagIndex) + 2;
const activityPayload = edge.slice(payloadStart, payloadEnd);
assert.ok(payloadStart >= 0 && payloadEnd > payloadStart, 'activity-specific payload must exist');
assert.match(edge, /candidate\.activity_label/);
assert.doesNotMatch(activityPayload, /amount|wallet|balance|merchant|note/i);

assert.match(migration, /unique \(event_id, endpoint_hash\)/);
assert.match(edge, /async function claimActivityDelivery/);
assert.match(edge, /attempts >= 5/);
assert.match(edge, /status === "sent" \|\| existing\.status === "expired"/);
assert.match(edge, /status: expired \? "expired" : "failed"/);
assert.match(edge, /TTL: 600/);

assert.ok(panel.includes('subscribeMyDataChanges') && panel.includes('scheduleRemotePoll') && panel.includes('5000'), 'Realtime and five-second polling fallback remain configured');
assert.match(panel, /async function pullRemoteSnapshot/);
assert.doesNotMatch(panel, /async function alignDeviceToCloudAutomatically/);
assert.doesNotMatch(panel, /buildAlignmentBackup\(local, remote\.exists/);
assert.match(panel, /mergeLocalFirstSnapshot\([\s\S]*?cloud\.mergeDocuments/);
assert.match(panel, /options\.replaceLocalDocument\(reconciliation\.document/);
assert.match(panel, /perangkat lokal sebagai pemenang/);
assert.doesNotMatch(panel, /cloud-rollback/);

console.log('cross-device-activity-push: security and sync assertions passed');
