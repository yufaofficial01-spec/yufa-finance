'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const adapter = fs.readFileSync(path.join(root, 'cloud/supabase-cloud-adapter.js'), 'utf8');
const authPanel = fs.readFileSync(path.join(root, 'cloud/auth-panel.js'), 'utf8');
const integration = fs.readFileSync(path.join(root, 'cloud/cloud-auth-integration.js'), 'utf8');

function getOnboardingValidator() {
  const start = html.indexOf('function validateOnboardingProfile(');
  const end = html.indexOf('function shouldShowOnboarding(', start);
  assert.ok(start >= 0 && end > start, 'onboarding validator must exist');
  const sandbox = { MAX_SAFE_FINANCIAL_AMOUNT: 1000000000000 };
  vm.runInNewContext(html.slice(start, end) + '\nthis.validate = validateOnboardingProfile;', sandbox);
  return sandbox.validate;
}

test('onboarding requires a display name but allows age and gender to remain empty', () => {
  const validate = getOnboardingValidator();
  const emptyOptional = validate({ name: 'Yusrul', age: '', gender: '' });
  assert.equal(emptyOptional.isValid, true);
  assert.equal(emptyOptional.value.name, 'Yusrul');
  assert.equal(emptyOptional.value.age, null);
  assert.equal(emptyOptional.value.gender, '');
  const completedOptional = validate({ name: 'Ahmad', age: '22', gender: 'male' });
  assert.equal(completedOptional.isValid, true);
  assert.equal(completedOptional.value.age, 22);
  assert.equal(completedOptional.value.gender, 'male');
  assert.equal(validate({ name: '  ' }).code, 'NAME_REQUIRED');
});

test('onboarding rejects unreasonable ages and unknown gender values', () => {
  const validate = getOnboardingValidator();
  for (const age of ['0', '121', '18.5', '-1', 'NaN']) {
    assert.equal(validate({ name: 'Pengguna', age }).code, 'INVALID_AGE', 'age rejected: ' + age);
  }
  assert.equal(validate({ name: 'Pengguna', gender: 'other' }).code, 'INVALID_GENDER');
});

test('onboarding no longer asks for a second email and stores profile demographics in the existing profile object', () => {
  assert.match(html, /id="onboarding-age"/);
  assert.match(html, /id="onboarding-gender"/);
  assert.doesNotMatch(html, /id="onboarding-email"/);
  assert.doesNotMatch(html, /Email bersifat opsional/);
  assert.match(html, /profile:\s*Object\.freeze\(\{\s*name:\s*''\s*,\s*age:\s*null\s*,\s*gender:\s*''/);
  assert.match(html, /age: validation\.value\.age/);
  assert.match(html, /gender: validation\.value\.gender/);
});

test('Settings profile email comes from the active Supabase Auth session and is not an editable profile field', () => {
  assert.match(html, /id="yufa-profile-section"/);
  assert.match(html, /Edit Profil/);
  assert.match(html, /id="yufa-profile-email-view"/);
  assert.match(html, /session\.user\.email/);
  assert.match(html, /adapter\.fetchMyData\(session\)/);
  assert.match(html, /id="yufa-profile-save"/);
  assert.match(html, /id="yufa-profile-cancel"/);
  assert.match(html, /reason:\s*'user-profile-updated'/);
  assert.match(html, /window\.YufaCloudAccount\.syncNow\(\)/);
  assert.match(html, /CLOUD_PROFILE_VERIFY_FAILED/);
  assert.doesNotMatch(html, /id="yufa-profile-email-input"/);
});

test('password management verifies current credentials before calling the Supabase password update method', () => {
  assert.match(html, /Kata sandi sekarang/);
  assert.match(html, /Kata sandi baru/);
  assert.match(html, /Simpan Kata Sandi Baru/);
  assert.match(html, /data-yufa-password-toggle=/);
  assert.match(html, /adapter\.changePassword\(\{ currentPassword, newPassword \}\)/);
  assert.match(adapter, /async function changePassword\(input\)/);
  assert.match(adapter, /await signIn\(\{ email, password: currentPassword \}\)/);
  assert.match(adapter, /CURRENT_PASSWORD_INVALID/);
  assert.match(adapter, /await updatePassword\(\{ password: newPassword \}\)/);
  assert.match(authPanel, /async syncNow\(\)/);
  assert.match(integration, /root\.YufaCloudAccount = Object\.freeze\(\{ mount, destroy, signOut, refresh, syncNow/);
});

test('Smart Finance Assistant welcome greeting uses the active locale, retains the profile name, and updates live', () => {
  assert.match(html, /const greetingName = String\(getState\(\)\.profile\?\.name \|\| ''\)/);
  assert.match(html, /intl\?\.t/);
  assert.match(html, /intl\.t\('sfaGreetingNamed', \{ name: escapeHTML\(greetingName\) \}\)/);
  assert.match(html, /id="sfa-chat-empty-greeting"/);
  assert.match(html, /document\.addEventListener\('yufa:internationalization-changed'/);
  assert.match(html, /activeI18n\.t\('sfaGreetingNamed'/);
  assert.doesNotMatch(html, /Halo! Apa yang ingin kamu bahas tentang keuanganmu\?/);
});

test('AI prompt personalizes from the authenticated profile only and never sends age or gender', () => {
  assert.match(worker, /authenticated\.state && authenticated\.state\.profile && authenticated\.state\.profile\.name/);
  assert.match(worker, /authenticatedProfile:\{displayName:verifiedDisplayName\}/);
  assert.match(worker, /normalizeAiDisplayName\(input\.displayName\)/);
  assert.doesNotMatch(worker, /authenticatedProfile:\{[^}]*age/);
  assert.doesNotMatch(worker, /authenticatedProfile:\{[^}]*gender/);
});


test('Profile and account security are separate top-level settings panels', () => {
  const profilePanel = html.indexOf('id="yufa-profile-security-account"');
  const profileFields = html.indexOf('id="yufa-profile-section"');
  const securityPanel = html.indexOf('id="yufa-account-security-panel"');
  const passwordFields = html.indexOf('id="yufa-profile-security"');
  assert.ok(profilePanel >= 0 && profileFields > profilePanel);
  assert.ok(securityPanel > profileFields);
  assert.ok(passwordFields > securityPanel);
  assert.match(html, /<strong class="text-sm text-yufa-primary">Keamanan Akun<\/strong>/);
  assert.match(html, /id="yufa-settings-cloud-tools"/);
  assert.match(html, /id="yufa-settings-signout"/);
  assert.match(html, /window\.confirm\(prompt\)/);
  assert.match(html, /intl\?\.t\?\.\('confirmSignOut'\)/);
});
