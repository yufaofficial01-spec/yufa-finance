'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'app-responsive.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const calendarCss = fs.readFileSync(path.join(root, 'calendar-responsive.css'), 'utf8');
const checks = [
  ['app-wide stylesheet is loaded', html.includes('app-responsive.css')],
  ['application roots share shrink-safe sizing', ['#app-root,', '#app-shell,', '#app-main {', 'min-width: 0;', 'max-width: 100%;'].every(v => css.includes(v))],
  ['page-level components cannot force viewport expansion', css.includes('#app-main > *') && css.includes('overflow-x: clip')],
  ['flex and grid children may shrink on narrow screens', css.includes(':where(.flex, .grid) > *') && css.includes('min-width: 0;')],
  ['form controls stay within page width', css.includes(':where(input, select, textarea, button)') && css.includes('max-width: 100%;')],
  ['media and charts stay within page width', css.includes(':where(img, svg, video, canvas)')],
  ['intentional horizontal scrollers remain contained', css.includes('overscroll-behavior-x: contain')],
  ['bottom navigation items can shrink', css.includes('#app-bottom-nav [data-nav-page]') && css.includes('min-width: 0;')],
  ['narrow screens respect horizontal safe areas', css.includes('safe-area-inset-left') && css.includes('safe-area-inset-right')],
  ['calendar-specific fix remains included', calendarCss.includes('yufa-calendar-control')]
];
for (const [name, passed] of checks) assert.ok(passed, name);
console.log('app-responsive: ' + checks.length + '/' + checks.length + ' assertions passed');
