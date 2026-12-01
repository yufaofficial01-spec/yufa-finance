'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'calendar.js'), 'utf8');
const context = { window: {}, Intl, Date, Math };
vm.runInNewContext(source, context);
const calendar = context.window.YufaCalendar;

test('calendar exports working local date and Javanese pasaran helpers', () => {
  assert.equal(calendar.localDateKey(new Date(2026, 11, 1)), '2026-12-01');
  assert.equal(calendar.pasaran(new Date(2026, 11, 1)), 'Pahing');
  assert.equal(calendar.pasaran(new Date(2026, 11, 2)), 'Pon');
  assert.equal(calendar.pasaran(new Date(2026, 11, 3)), 'Wage');
});

test('calendar includes national and international annual observances', () => {
  assert.ok(calendar.eventsForDate(new Date(2026, 10, 12)).some(e => e.title === 'Hari Ayah Nasional'));
  assert.ok(calendar.eventsForDate(new Date(2026, 11, 22)).some(e => e.title === 'Hari Ibu'));
  assert.ok(calendar.eventsForDate(new Date(2026, 9, 22)).some(e => e.title === 'Hari Santri Nasional'));
  assert.ok(calendar.eventsForDate(new Date(2026, 7, 17)).some(e => e.title === 'Hari Kemerdekaan Republik Indonesia'));
});

test('calendar computes movable international observance dates for each year', () => {
  const may = calendar.eventsForDate(new Date(2026, 4, 10));
  assert.ok(may.some(e => e.title === 'Hari Ibu Internasional'));
  const june = calendar.eventsForDate(new Date(2026, 5, 21));
  assert.ok(june.some(e => e.title === 'Hari Ayah Internasional'));
});

test('calendar provides automatic Jakarta-time Hijri estimation without manual adjustment', () => {
  assert.equal(typeof calendar.hijriParts, 'function');
  const result = calendar.hijriParts(new Date(2026, 11, 1));
  assert.ok(result && result.day > 0 && result.year);
  assert.match(source, /timeZone:'Asia\/Jakarta'/);
  assert.match(source, /Umm al-Qura/);
  assert.doesNotMatch(source, /calendarHijriOffset|Atur Hijriah|window\.prompt/);
});
