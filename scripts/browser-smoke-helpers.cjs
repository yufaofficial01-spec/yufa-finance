'use strict';

function normalizeVisibleText(value) {
  return String(value ?? '').replace(/\s+/g, '');
}

module.exports = Object.freeze({ normalizeVisibleText });
