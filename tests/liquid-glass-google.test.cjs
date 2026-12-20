'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');
const css = read('cloud/liquid-glass.css');
const js = read('cloud/liquid-glass.js');
const panel = read('cloud/auth-panel.js');
const adapter = read('cloud/supabase-cloud-adapter.js');
const sw = read('service-worker.js');

assert.match(html, /cloud\/liquid-glass\.css/);
assert.match(html, /cloud\/liquid-glass\.js/);
// Liquid glass harus dimuat setelah <style> inline agar menang cascade (v1.4.28).
assert.ok(html.indexOf('cloud/liquid-glass.css') > html.indexOf('</style>'),
  'liquid-glass.css dimuat setelah style inline');
assert.match(html, /const APP_VERSION = '1\.4\.28';/);
assert.match(sw, /yufa-finance-shell-v73/);
assert.match(sw, /liquid-glass\.css/);
// Kaca bening pratinjau: alpha putih 0,05-0,11, tepi conic, kilau 155deg.
assert.match(css, /--yufa-glass-alpha: 0\.05;/);
assert.match(css, /--yufa-glass-alpha-strong: 0\.11;/);
assert.match(css, /conic-gradient\(from 210deg/);
assert.match(css, /linear-gradient\(155deg, rgba\(255,255,255,\.13\)/);
assert.match(css, /backdrop-filter: blur\(var\(--yufa-glass-blur\)\) saturate\(160%\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /prefers-reduced-transparency: reduce/);
assert.match(css, /@supports not \(\(backdrop-filter/);
// Radius pratinjau + dock pill indikator meluncur.
assert.match(css, /--yufa-radius-card: 26px;/);
assert.match(css, /\.yufa-nav-bar \{[^}]*border-radius: 999px/);
assert.match(css, /\.yufa-dock-ind \{[^}]*transition: transform \.42s/);
assert.match(js, /yufa-dock-ind/);
assert.match(js, /aria-current/);
// Tombol pill shine/ripple, tekan pegas pratinjau.
assert.match(css, /button:not\(:disabled\):active,[\s\S]*?transform: scale\(0\.965\)/);
assert.match(css, /yufa-shine-sweep \.55s/);
assert.match(js, /yufa-ripple/);
assert.match(js, /pointerdown/);
// UI UX Pro Max: target >=44px, tabular, fokus terlihat.
assert.match(css, /#app-root button, \.yufa-auth-panel button \{ min-height: 44px; \}/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /outline: 3px solid var\(--yufa-cyan\)/);
// Login floating label 58px + tombol 56px, Google tetap tampil.
assert.match(css, /@supports selector\(:has\(\*\)\)/);
assert.match(css, /min-height: 58px; height: 58px/);
assert.match(css, /form > button, \.yufa-auth-panel \.yufa-auth-google \{[^}]*min-height: 56px/);
assert.match(panel, /Masuk dengan Google/);
assert.match(panel, /yufa-auth-divider/);
assert.match(adapter, /async function signInWithGoogle/);
assert.match(adapter, /signInWithOAuth\(\{\s*provider: 'google'/);
assert.match(adapter, /GOOGLE_PROVIDER_NOT_ENABLED/);
// Tombol Menu tengah tidak kepotong: lingkaran proporsional di dalam dock,
// tombol setinggi track dock, indikator tidak melebihi tinggi dock (v1.4.28).
assert.match(css, /\.yufa-nav-bar \[data-nav-page\] \{[^}]*height: 54px; min-height: 54px/);
assert.match(css, /\[data-nav-page="menu"\] > span:first-child \{[^}]*width: 32px; height: 32px; margin-top: 0/);
assert.doesNotMatch(css, /margin-top: -24px/);
assert.match(css, /\.yufa-dock-ind \{[^}]*top: 0; bottom: 0/);
// Dock utuh dinaikkan 16px di atas safe-area; selector spesifik menang atas
// utility bottom-0 dan .safe-bottom pada markup nav (v1.4.28).
assert.match(css, /#app-bottom-nav\.yufa-nav-bar \{[^}]*bottom: calc\(16px \+ env\(safe-area-inset-bottom\)\);[^}]*padding-bottom: 6px;/);
console.log('liquid-glass-google: 35 assertions passed');
