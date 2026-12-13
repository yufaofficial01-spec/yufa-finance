'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const timezone = require('../timezone-core.js');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('IANA catalogue covers international zones and validates identifiers', () => {
  const zones = timezone.getTimeZones();
  for (const zone of ['Asia/Jakarta','Africa/Casablanca','Africa/Cairo','Asia/Beirut','Europe/London','America/New_York','Asia/Tokyo']) {
    assert.ok(zones.includes(zone), 'zone exists: ' + zone);
    assert.equal(timezone.isValidTimeZone(zone), true);
  }
  assert.equal(timezone.isValidTimeZone('UTC+7'), false);
  assert.equal(timezone.isValidTimeZone('not/a-zone'), false);
});

test('manual time zone overrides the device zone while auto mode follows the device', () => {
  assert.equal(timezone.resolveTimeZone({ timezoneMode:'manual', timezone:'Africa/Casablanca' }), 'Africa/Casablanca');
  assert.equal(timezone.resolveTimeZone({ timezoneMode:'manual', timezone:'invalid-zone' }), timezone.getDeviceTimeZone());
  assert.equal(timezone.resolveTimeZone({ timezoneMode:'auto', timezone:'Asia/Tokyo' }), timezone.getDeviceTimeZone());
});

test('date, offset, and local time formatting use IANA zone rules', () => {
  const instant = Date.parse('2026-12-03T02:00:00.000Z');
  assert.equal(timezone.getZonedDateKey(instant, 'Asia/Jakarta'), '2026-12-03');
  assert.equal(timezone.getOffsetMinutes(instant, 'Asia/Jakarta'), 420);
  assert.equal(timezone.getOffsetMinutes(Date.parse('2026-01-01T12:00:00Z'), 'Europe/London'), 0);
  assert.equal(timezone.getOffsetMinutes(Date.parse('2026-07-01T12:00:00Z'), 'Europe/London'), 60);
  assert.match(timezone.formatTime(instant, 'Asia/Jakarta', 'en-US'), /09|9/);
});

test('local wall-clock time resolves correctly for UTC+7 and UTC+9 zones', () => {
  const jakarta = timezone.localDateTimeToEpoch('2026-12-03', '09:00', 'Asia/Jakarta');
  const tokyo = timezone.localDateTimeToEpoch('2026-12-03', '09:00', 'Asia/Tokyo');
  assert.equal(jakarta.ok, true);
  assert.equal(jakarta.instant, '2026-12-03T02:00:00.000Z');
  assert.equal(tokyo.ok, true);
  assert.equal(tokyo.instant, '2026-12-03T00:00:00.000Z');
});

test('daylight-saving spring gaps are rejected instead of silently moving an agenda', () => {
  const gap = timezone.localDateTimeToEpoch('2026-03-29', '01:30', 'Europe/London');
  assert.deepEqual(gap, { ok:false, code:'NONEXISTENT_LOCAL_TIME' });
});

test('daylight-saving autumn folds expose both instants and use an explicit disambiguation policy', () => {
  const earlier = timezone.localDateTimeToEpoch('2026-10-25', '01:30', 'Europe/London');
  const later = timezone.localDateTimeToEpoch('2026-10-25', '01:30', 'Europe/London', { disambiguation:'later' });
  assert.equal(earlier.ok, true);
  assert.equal(later.ok, true);
  assert.equal(earlier.ambiguous, true);
  assert.equal(later.ambiguous, true);
  assert.equal(later.epochMs - earlier.epochMs, 60 * 60 * 1000);
});

test('time zone search accepts city, country, Indonesian, English, Arabic, and IANA aliases', () => {
  for (const query of ['Casablanca', 'Morocco', 'Maroko', 'المغرب']) {
    assert.ok(timezone.searchTimeZones(query).some(item => item.id === 'Africa/Casablanca'), query);
  }
  for (const query of ['Cairo', 'Kairo', 'Egypt', 'Mesir', 'القاهرة', 'مصر', 'Africa/Cairo']) {
    assert.ok(timezone.searchTimeZones(query).some(item => item.id === 'Africa/Cairo'), query);
  }
  for (const query of ['Jakarta', 'Indonesia', 'جاكرتا']) {
    assert.ok(timezone.searchTimeZones(query).some(item => item.id === 'Asia/Jakarta'), query);
  }
  for (const query of ['Beirut', 'Lebanon', 'لبنان', 'بيروت']) {
    assert.ok(timezone.searchTimeZones(query).some(item => item.id === 'Asia/Beirut'), query);
  }
  assert.ok(timezone.searchTimeZones('London').some(item => item.id === 'Europe/London'));
  assert.ok(timezone.searchTimeZones('New York').some(item => item.id === 'America/New_York'));
});

test('invalid local calendar date and wall clock are rejected', () => {
  assert.equal(timezone.localDateTimeToEpoch('2026-02-30', '10:00', 'Asia/Jakarta').code, 'INVALID_LOCAL_DATE_TIME');
  assert.equal(timezone.localDateTimeToEpoch('2026-12-03', '25:00', 'Asia/Jakarta').code, 'INVALID_LOCAL_DATE_TIME');
  assert.equal(timezone.localDateTimeToEpoch('2026-12-03', '10:00', 'UTC+7').code, 'INVALID_TIME_ZONE');
});

test('bundled fallback catalogue remains global when Intl.supportedValuesOf is unavailable', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'timezone-core.js'), 'utf8');
  const fallbackIntl = Object.create(Intl);
  Object.defineProperty(fallbackIntl, 'supportedValuesOf', { value: undefined });
  const sandbox = { window:{ Intl:fallbackIntl }, Intl:fallbackIntl, Date, Map, Set, Object, Array, String, Number, Math, RegExp };
  vm.runInNewContext(source, sandbox);
  const fallback = sandbox.window.YufaTimezone;
  const zones = fallback.getTimeZones();
  assert.ok(zones.length >= 400, 'fallback should include the global IANA catalogue');
  for (const zone of ['Africa/Monrovia','America/Argentina/Ushuaia','Asia/Beirut','Asia/Jakarta','Asia/Kathmandu','Europe/Paris','Pacific/Auckland']) {
    assert.ok(zones.includes(zone), 'fallback zone exists: ' + zone);
    assert.equal(fallback.isValidTimeZone(zone), true);
  }
  assert.ok(fallback.searchTimeZones('Casablanca').some(item => item.id === 'Africa/Casablanca'));
});

test('time-zone presentation uses the selected locale with Latin digits while preserving IANA wall time', () => {
  const instant = Date.parse('2026-12-13T07:35:00.000Z');
  const arabic = timezone.formatTime(instant, 'Asia/Jakarta', 'ar');
  const english = timezone.formatTime(instant, 'Asia/Jakarta', 'en-US');
  const arabicDate = timezone.formatDateTime(instant, 'Asia/Jakarta', 'ar');
  const forbiddenDigits = /[\\u0660-\\u0669\\u06F0-\\u06F9]/;
  assert.match(arabic, /14:35/);
  assert.match(english, /02:35|2:35/);
  assert.equal(forbiddenDigits.test(arabic), false);
  assert.equal(forbiddenDigits.test(arabicDate), false);
  assert.equal(timezone.getOffsetMinutes(instant, 'Asia/Jakarta'), 420);
});
