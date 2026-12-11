'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'cloud/auth-panel.css'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const auth = fs.readFileSync(path.join(root, 'cloud/auth-panel.js'), 'utf8');

assert.match(css, /html\[data-theme="dark"\] \.yufa-auth-panel/);
assert.match(css, /html\[data-theme="light"\] \.yufa-auth-panel/);
assert.match(css, /--yufa-field-bg:\s*#111a28/i);
assert.match(css, /--yufa-field-bg:\s*#f7f9fc/i);
assert.match(css, /\.yufa-auth-panel input\s*\{[^}]*background:\s*var\(--yufa-field-bg/i);
assert.match(css, /\.yufa-auth-panel input::placeholder\s*\{[^}]*opacity:\s*1/i);
assert.match(css, /\.yufa-auth-panel input:focus-visible/);
assert.match(css, /\.yufa-auth-panel button:focus-visible/);
assert.match(css, /-webkit-text-fill-color:\s*var\(--yufa-text/i);
assert.match(sw, /yufa-finance-shell-v61/);
assert.match(auth, /Verifikasi email hanya diperlukan satu kali saat membuat akun baru/);
assert.match(auth, /minimal 8 karakter/i);
assert.match(auth, /Tidak ada persyaratan tambahan untuk huruf besar, huruf kecil, angka, atau simbol/);
assert.match(auth, /mode === 'signup'/);
assert.match(sw, /\.\/cloud\/auth-panel\.css/);
console.log('auth-theme-contrast-and-signup-guidance: 19 assertions passed');


assert.match(css, /\.yufa-auth-panel form\s*>\s*button\s*\{[^}]*color:\s*var\(--yufa-primary-foreground/i);
assert.match(css, /\.yufa-auth-session-primary\s*\{[^}]*color:\s*var\(--yufa-primary-foreground/i);
assert.match(css, /\.yufa-auth-panel input:focus-visible,[\s\S]*outline:\s*3px solid var\(--yufa-ring/i);
assert.match(css, /\.yufa-auth-panel \.yufa-auth-status\[data-state="error"\]\s*\{[^}]*color:\s*var\(--yufa-danger/i);


// PR #113: Modern Minimalist login hierarchy and responsive blue identity.
assert.match(css, /width:\s*min\(100%,\s*460px\)/);
assert.match(css, /\.yufa-auth-panel h2::before/);
assert.match(css, /\.yufa-auth-nav\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
assert.match(css, /\.yufa-auth-google-button\s*\{[^}]*width:\s*100%/);
assert.match(css, /\.yufa-auth-google-logo\s*\{[^}]*width:\s*20px/);
assert.match(css, /\.yufa-auth-panel form > button\s*\{[^}]*background:\s*#2563eb/);
assert.match(css, /@media \(max-width:\s*480px\)/);
assert.match(auth, /signInWithGoogle/);
assert.match(auth, /cloud\.signIn\(\{ email: address, password: secret \}\)/);
assert.match(auth, /cloud\.requestPasswordReset/);
console.log('auth-modern-minimalist-responsive-ui: 9 assertions passed');


// PR #114: the signup password field remains full width and helper text stacks below.
assert.match(css, /\.yufa-auth-password-control\s*\{[^}]*position:\s*relative;[^}]*display:\s*block;[^}]*width:\s*100%/);
assert.match(css, /\.yufa-auth-password-control input\s*\{[^}]*width:\s*100%/);
assert.match(css, /\.yufa-auth-password-toggle\s*\{[^}]*position:\s*absolute;[^}]*top:\s*50%;[^}]*right:\s*4px;[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*justify-content:\s*center;[^}]*width:\s*112px;[^}]*height:\s*42px;[^}]*white-space:\s*nowrap;[^}]*transform:\s*translateY\(-50%\)/);
assert.match(css, /\.yufa-auth-password-control input\s*\{[^}]*padding-right:\s*140px/);
assert.match(auth, /const reveal = field\.type === 'password'/);
assert.match(auth, /field\.type = reveal \? 'text' : 'password'/);
assert.match(auth, /toggle\.setAttribute\('aria-pressed', reveal \? 'true' : 'false'\)/);
assert.match(auth, /toggle\.setAttribute\('aria-label', reveal \? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'\)/);
assert.match(css, /\.yufa-auth-hint\s*\{[^}]*display:\s*block;[^}]*width:\s*100%/);
assert.match(auth, /password\.parentNode\.parentNode\.appendChild\(passwordHint\)/);
console.log('auth-signup-password-field-layout: 5 assertions passed');


// PR #115: Google sign-in follows email login and recovery actions.
assert.ok(auth.indexOf("panel.appendChild(form)") < auth.indexOf("panel.appendChild(nav)"), 'email submit is placed before account links');
assert.ok(auth.indexOf("panel.appendChild(nav)") < auth.indexOf("panel.appendChild(googleArea)"), 'Google sign-in is placed after account links');
assert.ok(auth.includes("className: 'yufa-auth-google-button'"), 'Google action has a dedicated accessible button');
assert.ok(auth.includes("className: 'yufa-auth-google-logo'"), 'Google action includes its branded mark');
assert.ok(auth.includes("fill: '#4285F4'") && auth.includes("fill: '#34A853'") && auth.includes("fill: '#FBBC05'") && auth.includes("fill: '#EA4335'"), 'Google mark uses the four official brand colors');
console.log('auth-google-login-order-and-branding: 5 assertions passed');

// Password visibility control: the long and short labels share one fixed box.
assert.match(css, /\.yufa-auth-panel \.yufa-auth-password-control\s*\{[^}]*position:\s*relative;[^}]*width:\s*100%;[^}]*height:\s*50px;[^}]*min-height:\s*50px/);
assert.match(css, /\.yufa-auth-panel \.yufa-auth-password-toggle\s*\{[^}]*position:\s*absolute;[^}]*top:\s*50%;[^}]*right:\s*4px;[^}]*width:\s*112px;[^}]*min-width:\s*112px;[^}]*max-width:\s*112px;[^}]*height:\s*42px;[^}]*min-height:\s*42px;[^}]*max-height:\s*42px;[^}]*transform:\s*translateY\(-50%\)/);
assert.match(css, /\.yufa-auth-panel \.yufa-auth-password-toggle:focus-visible\s*\{[^}]*outline-offset:\s*-3px/);
assert.match(css, /\.yufa-auth-password-control input\s*\{[^}]*padding-right:\s*140px/);
assert.match(auth, /const reveal = field\.type === 'password'/);
assert.match(auth, /field\.type = reveal \? 'text' : 'password'/);
assert.match(auth, /toggle\.setAttribute\('aria-pressed', reveal \? 'true' : 'false'\)/);
console.log('auth-password-toggle-fixed-geometry-and-visibility: 7 assertions passed');
