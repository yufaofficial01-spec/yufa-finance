'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const duplicate = fs.readFileSync(path.join(root, 'YUFA_Finance.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
assert.equal(html, duplicate, 'published HTML copies must remain identical');
assert.match(html, /YUFA Ascend brand system/);
assert.match(html, /yufa-ascend-stacked\.svg/);
assert.match(html, /yufa-ascend-horizontal\.svg/);
assert.match(html, /yufa-brand-onboarding/);
assert.match(html, /KELOLA · ATUR · TUMBUH/);
assert.match(html, /brand\/yufa-ascend-mark\.svg/);
assert.equal(manifest.theme_color, '#0B2D6B');
assert.equal(manifest.background_color, '#0B2D6B');
assert.ok(manifest.icons.some((x) => x.src === './icons/yufa-icon-192.png'));
assert.ok(manifest.icons.some((x) => x.src === './icons/yufa-icon-512.png'));
for (const p of ['brand/yufa-ascend-mark.svg','brand/yufa-ascend-horizontal.svg','brand/yufa-ascend-stacked.svg']) {
 const svg=read(p); assert.match(svg, /<svg/); assert.match(svg, /YUFA/);
}
assert.match(sw, /yufa-finance-shell-v45/);
console.log('brand-identity: all assertions passed');
