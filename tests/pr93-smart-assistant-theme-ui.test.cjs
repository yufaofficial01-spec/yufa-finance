'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('theme preference supports explicit light, dark, and system modes', () => {
  assert.match(html, /SUPPORTED_THEMES = Object\.freeze\(\['dark', 'light', 'system'\]\)/);
  assert.match(html, /prefers-color-scheme: dark/);
  assert.match(html, /data-theme-mode/);
  assert.match(html, /function getActiveTheme\(\)/);
  assert.match(html, /const resolvedName = mode === 'system'/);
});

test('appearance preferences persist in device storage, separate from financial data', () => {
  assert.match(html, /UI_PREFERENCES_STORAGE_KEY = 'yufa_finance_ui_preferences_v1'/);
  assert.match(html, /function loadUiPreferences\(\)/);
  assert.match(html, /function persistUiPreferences\(preferences\)/);
  assert.match(html, /localStorage\.setItem\(UI_PREFERENCES_STORAGE_KEY, JSON\.stringify\(payload\)\)/);
  assert.match(html, /const localUiPreferences = loadUiPreferences\(\)/);
  assert.match(html, /normUi\.themePalette = localUiPreferences/);
  assert.match(html, /persistUiPreferences\(\{ theme: normalizedTheme, themePalette: normalizedPalette \}\)/);
  assert.match(html, /persist: false/);
  assert.match(html, /delete copy\.ui\.themePalette/);
});

test('custom accent palettes retain semantic financial status colors', () => {
  for (const palette of ['blue', 'emerald', 'violet', 'rose', 'amber']) {
    assert.match(html, new RegExp('data-accent="' + palette + '"'));
  }
  assert.match(html, /--yufa-danger: #fb7185/);
  assert.match(html, /--yufa-warning: #fbbf24/);
  assert.match(html, /--yufa-danger: #be123c/);
  assert.match(html, /--yufa-warning: #92400e/);
});

test('settings expose accessible mode and palette controls with a live preview', () => {
  assert.match(html, /id="yufa-theme-mode"/);
  assert.match(html, /id="yufa-theme-palette"/);
  assert.match(html, /id="yufa-theme-preview"/);
  assert.match(html, /aria-label="Mode tampilan"/);
  assert.match(html, /aria-label="Warna aksen"/);
  assert.match(html, /Pratinjau tema/);
  assert.match(html, /id="stage8-theme-toggle"/);
});

test('system preference changes refresh only when system mode is selected', () => {
  assert.match(html, /_yufaThemeMediaQueryBound/);
  assert.match(html, /current\?\.ui\?\.theme === 'system'/);
  assert.match(html, /applyTheme\('system', current\.ui\.themePalette\)/);
});

test('theme changes do not rebuild the open settings accordion', () => {
  assert.match(html, /context\.reason === 'theme-change' && latestState\.ui\.activePage === 'settings'/);
  assert.match(html, /const modeSelect = document\.getElementById\('yufa-theme-mode'\)/);
  assert.match(html, /const paletteSelect = document\.getElementById\('yufa-theme-palette'\)/);
});

test('Smart Finance Assistant unified interface and review-before-save contract remain present', () => {
  assert.match(html, /id="stage12-smart-paste"/);
  assert.match(html, /id="sfa-unified-input"/);
  assert.match(html, /id="sfa-unified-send"/);
  assert.match(html, /function saveSmartPasteTransactions\(/);
  assert.ok(html.includes("createTransaction(payload)"));
  assert.ok(html.includes("currencyCode:sourceCurrency"));
  assert.ok(html.includes("createCurrencySnapshot(d.amount,sourceCurrency,destinationCurrency)"));
});
