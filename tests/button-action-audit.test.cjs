'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const buttons = [...html.matchAll(/<button\\b([^>]*)>([\\s\\S]*?)<\\/button>/gi)];
assert.ok(buttons.length >= 90, 'the current UI button inventory should be present');

const formBindings = [
  ['wallet-editor-save', 'wallet-editor-form'],
  [null, 'wb7-transaction-form'],
  [null, 'stage12-edit-form'],
  ['stage9-contribution-save', 'stage9-contribution-form']
];
for (const [buttonId, formId] of formBindings) {
  const form = new RegExp('<form[^>]*id="' + formId + '"');
  assert.match(html, form, formId + ' must exist');
  assert.match(html, new RegExp('addEventListener\\(\\s*[\'"]submit[\'"]'), formId + ' must have a submit handler');
  if (buttonId) {
    assert.match(html, new RegExp('<button[^>]*id="' + buttonId + '"[^>]*type="submit"[^>]*form="' + formId + '"'));
  } else {
    assert.match(html, new RegExp('<button[^>]*type="submit"[^>]*form="' + formId + '"'));
  }
}
assert.match(html, /main\\.querySelector\\('\[data-yufa-retry-home\\]'\\)\\?\\.addEventListener\\('click'/);
console.log('button-action-audit: form-submit and recovery-retry controls are bound to actions');
