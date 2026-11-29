'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261129044535_harden_yufa_public_default_privileges.sql'), 'utf8');
const userData = fs.readFileSync(path.join(root, 'supabase/migrations/20261128175320_secure_yufa_save_with_owner_rls.sql'), 'utf8');
const family = fs.readFileSync(path.join(root, 'supabase/migrations/20261128180811_family_workspaces_roles_and_shared_data.sql'), 'utf8');
const invites = fs.readFileSync(path.join(root, 'supabase/migrations/20261128180838_family_invitations_one_time_hash.sql'), 'utf8');
const hardening = fs.readFileSync(path.join(root, 'supabase/migrations/20261128181057_harden_family_column_permissions_and_revisions.sql'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const checks = [];
const check = (name, fn) => { fn(); checks.push(name); };
check('Personal finance row is owner-scoped for insert/update', () => {
  assert.match(userData, /for insert to authenticated[\s\S]*with check \(user_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(userData, /for update to authenticated[\s\S]*using \(user_id = \(select auth\.uid\(\)\)\)[\s\S]*with check \(user_id = \(select auth\.uid\(\)\)\)/i);
});
check('Family tables have RLS and role model', () => {
  for (const table of ['yufa_family_spaces','yufa_family_members','yufa_family_data']) assert.match(family, new RegExp('create table if not exists public\\.' + table));
  for (const role of ['owner','admin','editor','viewer']) assert.ok(family.includes("'" + role + "'"));
  assert.equal((family.match(/enable row level security/g) || []).length, 3);
});
check('Family invitations store a one-time token digest', () => {
  assert.match(invites, /token_hash text not null unique/);
  assert.ok(invites.includes("token_hash ~ '^[a-f0-9]{64}"), 'invitation token hash is constrained to a 64-character hexadecimal digest');
  assert.match(invites, /expires_at > created_at/);
});
check('Family identity and revision fields are server-controlled', () => {
  assert.match(hardening, /revoke update on table public\.yufa_family_spaces/);
  assert.match(hardening, /grant update\(role\)/);
  assert.match(hardening, /new\.revision<>old\.revision\+1/);
  assert.match(hardening, /new\.updated_by := \(select auth\.uid\(\)\)/);
});
check('Anonymous access is explicitly revoked from all YUFA tables', () => {
  assert.match(migration, /public\.yufa_user_data,[\s\S]*public\.yufa_family_invitations[\s\S]*from anon/i);
});
check('RLS-bypassing table privileges are removed', () => {
  assert.match(migration, /revoke truncate, references, trigger, maintain[\s\S]*from authenticated, service_role/i);
});
check('Future tables, sequences, and routines created by postgres require explicit grants', () => {
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on tables from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on sequences from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke execute on functions from public, anon, authenticated, service_role/i);
});
check('Application state has explicit schema version and safe future-version rejection', () => {
  assert.match(html, /const CURRENT_SCHEMA_VERSION = 1/);
  assert.match(html, /const SCHEMA_MIGRATIONS = Object\.freeze\(\{/);
  assert.match(html, /code: 'NEWER_VERSION'/);
});
console.log(`stage2-data-architecture-security: ${checks.length}/${checks.length} assertions passed`);
/);
  assert.match(invites, /expires_at > created_at/);
});
check('Family identity and revision fields are server-controlled', () => {
  assert.match(hardening, /revoke update on table public\.yufa_family_spaces/);
  assert.match(hardening, /grant update\(role\)/);
  assert.match(hardening, /new\.revision<>old\.revision\+1/);
  assert.match(hardening, /new\.updated_by := \(select auth\.uid\(\)\)/);
});
check('Anonymous access is explicitly revoked from all YUFA tables', () => {
  assert.match(migration, /public\.yufa_user_data,[\s\S]*public\.yufa_family_invitations[\s\S]*from anon/i);
});
check('RLS-bypassing table privileges are removed', () => {
  assert.match(migration, /revoke truncate, references, trigger, maintain[\s\S]*from authenticated, service_role/i);
});
check('Future tables, sequences, and routines created by postgres require explicit grants', () => {
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on tables from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on sequences from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke execute on functions from public, anon, authenticated, service_role/i);
});
check('Application state has explicit schema version and safe future-version rejection', () => {
  assert.match(html, /const CURRENT_SCHEMA_VERSION = 1/);
  assert.match(html, /const SCHEMA_MIGRATIONS = Object\.freeze\(\{/);
  assert.match(html, /code: 'NEWER_VERSION'/);
});
console.log(`stage2-data-architecture-security: ${checks.length}/${checks.length} assertions passed`);
"), 'invitation token hash is constrained to a 64-character hexadecimal digest');
  assert.match(invites, /expires_at > created_at/);
});
check('Family identity and revision fields are server-controlled', () => {
  assert.match(hardening, /revoke update on table public\.yufa_family_spaces/);
  assert.match(hardening, /grant update\(role\)/);
  assert.match(hardening, /new\.revision<>old\.revision\+1/);
  assert.match(hardening, /new\.updated_by := \(select auth\.uid\(\)\)/);
});
check('Anonymous access is explicitly revoked from all YUFA tables', () => {
  assert.match(migration, /public\.yufa_user_data,[\s\S]*public\.yufa_family_invitations[\s\S]*from anon/i);
});
check('RLS-bypassing table privileges are removed', () => {
  assert.match(migration, /revoke truncate, references, trigger, maintain[\s\S]*from authenticated, service_role/i);
});
check('Future tables, sequences, and routines created by postgres require explicit grants', () => {
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on tables from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on sequences from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke execute on functions from public, anon, authenticated, service_role/i);
});
check('Application state has explicit schema version and safe future-version rejection', () => {
  assert.match(html, /const CURRENT_SCHEMA_VERSION = 1/);
  assert.match(html, /const SCHEMA_MIGRATIONS = Object\.freeze\(\{/);
  assert.match(html, /code: 'NEWER_VERSION'/);
});
console.log(`stage2-data-architecture-security: ${checks.length}/${checks.length} assertions passed`);
/);
  assert.match(invites, /expires_at > created_at/);
});
check('Family identity and revision fields are server-controlled', () => {
  assert.match(hardening, /revoke update on table public\.yufa_family_spaces/);
  assert.match(hardening, /grant update\(role\)/);
  assert.match(hardening, /new\.revision<>old\.revision\+1/);
  assert.match(hardening, /new\.updated_by := \(select auth\.uid\(\)\)/);
});
check('Anonymous access is explicitly revoked from all YUFA tables', () => {
  assert.match(migration, /public\.yufa_user_data,[\s\S]*public\.yufa_family_invitations[\s\S]*from anon/i);
});
check('RLS-bypassing table privileges are removed', () => {
  assert.match(migration, /revoke truncate, references, trigger, maintain[\s\S]*from authenticated, service_role/i);
});
check('Future tables, sequences, and routines created by postgres require explicit grants', () => {
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on tables from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all on sequences from anon, authenticated, service_role/i);
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke execute on functions from public, anon, authenticated, service_role/i);
});
check('Application state has explicit schema version and safe future-version rejection', () => {
  assert.match(html, /const CURRENT_SCHEMA_VERSION = 1/);
  assert.match(html, /const SCHEMA_MIGRATIONS = Object\.freeze\(\{/);
  assert.match(html, /code: 'NEWER_VERSION'/);
});
console.log(`stage2-data-architecture-security: ${checks.length}/${checks.length} assertions passed`);
