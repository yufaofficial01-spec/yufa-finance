'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function cssBlock(selector) {
  const start = html.indexOf(selector);
  assert.ok(start >= 0, 'missing CSS selector: ' + selector);
  const open = html.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    if (html[i] === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(open + 1, i);
    }
  }
  throw new Error('unterminated CSS block: ' + selector);
}

function value(block, name) {
  const match = block.match(new RegExp(name + '\\s*:\\s*([^;]+)'));
  assert.ok(match, 'missing CSS token ' + name);
  return match[1].trim();
}

function luminance(hex) {
  const raw = hex.replace('#', '').trim();
  assert.match(raw, /^[0-9a-f]{6}$/i, 'expected a six-digit hex color, got ' + hex);
  const channels = [0, 2, 4].map(offset => parseInt(raw.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('global semantic color tokens exist for every required role', () => {
  for (const token of [
    '--yufa-primary','--yufa-primary-foreground','--yufa-background','--yufa-foreground',
    '--yufa-surface','--yufa-surface-elevated','--yufa-card','--yufa-muted','--yufa-muted-foreground',
    '--yufa-border','--yufa-input','--yufa-ring','--yufa-secondary','--yufa-secondary-foreground',
    '--yufa-accent','--yufa-accent-foreground','--yufa-success','--yufa-warning',
    '--yufa-destructive','--yufa-interactive-hover','--yufa-interactive-active',
    '--yufa-interactive-disabled-opacity'
  ]) assert.ok(html.includes(token + ':'), 'missing semantic token ' + token);
});

test('all five accent palettes provide accessible primary and hover pairs in both modes', () => {
  const palettes = ['blue','emerald','violet','rose','amber'];
  for (const mode of ['dark','light']) {
    const surface = mode === 'dark' ? '#0d1d33' : '#ffffff';
    for (const palette of palettes) {
      const block = cssBlock('[data-theme="' + mode + '"][data-accent="' + palette + '"]');
      const primary = value(block, '--yufa-emerald');
      const foreground = value(block, '--yufa-primary-foreground');
      const hover = value(block, '--yufa-emerald-hover');
      assert.ok(contrast(foreground, primary) >= 4.5, mode + '/' + palette + ' primary foreground contrast');
      assert.ok(contrast(primary, surface) >= 4.5, mode + '/' + palette + ' accent text contrast');
      assert.ok(contrast(foreground, hover) >= 4.5, mode + '/' + palette + ' hover foreground contrast');
    }
  }
});

test('light and dark neutral and financial semantic pairs meet WCAG contrast targets', () => {
  const blocks = {
    dark: cssBlock(':root,\n    [data-theme="dark"] {'),
    light: cssBlock('[data-theme="light"] {')
  };
  for (const [mode, block] of Object.entries(blocks)) {
    const surface = value(block, '--yufa-surface');
    const background = value(block, '--yufa-bg');
    assert.ok(contrast(value(block, '--yufa-text-primary'), background) >= 4.5, mode + ' primary text');
    assert.ok(contrast(value(block, '--yufa-text-secondary'), surface) >= 4.5, mode + ' secondary text');
    assert.ok(contrast(value(block, '--yufa-border'), surface) >= 3, mode + ' component border');
    for (const token of ['--yufa-success','--yufa-warning','--yufa-danger']) {
      assert.ok(contrast(value(block, token), surface) >= 4.5, mode + ' ' + token);
    }
  }
});

test('primary and destructive buttons use semantic foreground tokens and global glow follows the palette', () => {
  assert.match(html, /\.yufa-btn-primary\s*\{[^}]*color:\s*var\(--yufa-primary-foreground\)/);
  assert.match(html, /\.yufa-btn-danger\s*\{[^}]*color:\s*var\(--yufa-danger-foreground\)/);
  assert.match(html, /var\(--yufa-background-glow-primary\)/);
  assert.match(html, /var\(--yufa-background-glow-secondary\)/);
  assert.match(html, /var\(--yufa-background-glow-tertiary\)/);
});
