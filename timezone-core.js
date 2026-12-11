(function (root) {
  'use strict';

  const FALLBACK_ZONES = Object.freeze([
    'UTC','Africa/Casablanca','Africa/Cairo','Africa/Johannesburg','Africa/Lagos','Africa/Nairobi',
    'America/Anchorage','America/Los_Angeles','America/Denver','America/Chicago','America/New_York',
    'America/Toronto','America/Vancouver','America/Sao_Paulo','America/Mexico_City',
    'Asia/Beirut','Asia/Dubai','Asia/Jakarta','Asia/Makassar','Asia/Jayapura','Asia/Kolkata',
    'Asia/Kathmandu','Asia/Riyadh','Asia/Tehran','Asia/Tokyo','Asia/Seoul','Asia/Shanghai',
    'Asia/Singapore','Asia/Kuala_Lumpur','Asia/Bangkok','Australia/Perth','Australia/Sydney',
    'Europe/London','Europe/Paris','Europe/Berlin','Europe/Rome','Europe/Madrid','Europe/Istanbul'
  ]);
  let zoneCache = null;
  const formatterCache = new Map();

  function getTimeZones() {
    if (zoneCache) return zoneCache.slice();
    let values = [];
    try {
      if (typeof Intl.supportedValuesOf === 'function') values = Intl.supportedValuesOf('timeZone');
    } catch (_) {}
    const set = new Set(['UTC'].concat(values.length ? values : FALLBACK_ZONES));
    FALLBACK_ZONES.forEach(function (zone) { set.add(zone); });
    zoneCache = Array.from(set).sort();
    return zoneCache.slice();
  }

  function isValidTimeZone(value) {
    const zone = String(value || '').trim();
    if (!zone) return false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(0);
      return true;
    } catch (_) {
      return false;
    }
  }

  function getDeviceTimeZone() {
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return isValidTimeZone(zone) ? zone : 'UTC';
    } catch (_) {
      return 'UTC';
    }
  }

  function resolveTimeZone(preferences) {
    const prefs = preferences || {};
    if (prefs.timezoneMode === 'manual' && isValidTimeZone(prefs.timezone)) return String(prefs.timezone);
    return getDeviceTimeZone();
  }

  function formatter(locale, timeZone, options) {
    const opts = Object.assign({}, options || {}, { timeZone: timeZone || 'UTC' });
    const key = String(locale || 'en') + '|' + String(timeZone || 'UTC') + '|' + JSON.stringify(opts);
    if (!formatterCache.has(key)) formatterCache.set(key, new Intl.DateTimeFormat(locale || 'en', opts));
    return formatterCache.get(key);
  }

  function getZonedParts(value, timeZone) {
    const instant = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(instant.getTime()) || !isValidTimeZone(timeZone)) return null;
    const parts = formatter('en-CA', timeZone, {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(instant);
    const values = Object.fromEntries(parts.map(function (part) { return [part.type, part.value]; }));
    return {
      year: Number(values.year), month: Number(values.month), day: Number(values.day),
      hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second)
    };
  }

  function getOffsetMinutes(value, timeZone) {
    const instant = value instanceof Date ? value : new Date(value);
    const parts = getZonedParts(instant, timeZone);
    if (!parts) return null;
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
  }

  function formatOffset(offsetMinutes, locale) {
    if (!Number.isFinite(offsetMinutes)) return 'UTC';
    if (offsetMinutes === 0) return 'UTC±00:00';
    const sign = offsetMinutes < 0 ? '−' : '+';
    const absolute = Math.abs(offsetMinutes);
    const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
    const minutes = String(absolute % 60).padStart(2, '0');
    return 'UTC' + sign + hours + ':' + minutes;
  }

  function getZonedDateKey(value, timeZone) {
    const parts = getZonedParts(value, timeZone || getDeviceTimeZone());
    if (!parts) return null;
    return String(parts.year).padStart(4, '0') + '-' +
      String(parts.month).padStart(2, '0') + '-' + String(parts.day).padStart(2, '0');
  }

  function localDateTimeToEpoch(date, time, timeZone, options) {
    const zone = String(timeZone || '');
    if (!isValidTimeZone(zone)) return { ok: false, code: 'INVALID_TIME_ZONE' };
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
    const tm = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(time || ''));
    if (!dm || !tm) return { ok: false, code: 'INVALID_LOCAL_DATE_TIME' };
    const target = {
      year: Number(dm[1]), month: Number(dm[2]), day: Number(dm[3]),
      hour: Number(tm[1]), minute: Number(tm[2]), second: Number(tm[3] || 0)
    };
    if (target.month < 1 || target.month > 12 || target.hour > 23 || target.minute > 59 || target.second > 59) {
      return { ok: false, code: 'INVALID_LOCAL_DATE_TIME' };
    }
    const validCalendarDay = new Date(Date.UTC(target.year, target.month - 1, target.day));
    if (validCalendarDay.getUTCFullYear() !== target.year ||
        validCalendarDay.getUTCMonth() + 1 !== target.month ||
        validCalendarDay.getUTCDate() !== target.day) return { ok: false, code: 'INVALID_LOCAL_DATE_TIME' };

    const wallClockAsUtc = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, target.second);
    const offsets = new Set();
    for (const deltaHours of [-36, -24, -12, 0, 12, 24, 36]) {
      const offset = getOffsetMinutes(wallClockAsUtc + deltaHours * 3600000, zone);
      if (Number.isFinite(offset)) offsets.add(offset);
    }
    const candidates = [];
    for (const offset of offsets) {
      const instant = wallClockAsUtc - offset * 60000;
      const actual = getZonedParts(instant, zone);
      if (actual && Object.keys(target).every(function (key) { return actual[key] === target[key]; })) {
        if (!candidates.includes(instant)) candidates.push(instant);
      }
    }
    candidates.sort(function (a, b) { return a - b; });
    if (!candidates.length) return { ok: false, code: 'NONEXISTENT_LOCAL_TIME' };
    const disambiguation = options && options.disambiguation || 'earlier';
    const selected = disambiguation === 'later' ? candidates[candidates.length - 1] : candidates[0];
    return {
      ok: true,
      epochMs: selected,
      instant: new Date(selected).toISOString(),
      ambiguous: candidates.length > 1,
      disambiguation: candidates.length > 1 ? disambiguation : 'exact',
      timeZone: zone
    };
  }

  function getZonedNoon(year, monthIndex, day, timeZone) {
    const date = String(year).padStart(4, '0') + '-' + String(monthIndex + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    const result = localDateTimeToEpoch(date, '12:00', timeZone || getDeviceTimeZone());
    return result.ok ? new Date(result.epochMs) : new Date(Date.UTC(year, monthIndex, day, 12));
  }

  function searchTimeZones(query, locale, limit) {
    const needle = String(query || '').trim().toLocaleLowerCase(locale || 'en');
    const maximum = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 500;
    const now = Date.now();
    return getTimeZones().map(function (zone) {
      const offset = getOffsetMinutes(now, zone);
      const city = zone.split('/').slice(-1)[0].replace(/_/g, ' ');
      const label = city + ' (' + formatOffset(offset) + ')';
      return { id: zone, city: city, offsetMinutes: offset, offsetLabel: formatOffset(offset), label: label };
    }).filter(function (item) {
      return !needle || item.id.toLocaleLowerCase(locale || 'en').includes(needle) ||
        item.city.toLocaleLowerCase(locale || 'en').includes(needle) ||
        item.offsetLabel.toLocaleLowerCase(locale || 'en').includes(needle);
    }).sort(function (a, b) {
      if (!needle) return a.id.localeCompare(b.id);
      const aExact = a.id.toLocaleLowerCase(locale || 'en') === needle ? 0 : 1;
      const bExact = b.id.toLocaleLowerCase(locale || 'en') === needle ? 0 : 1;
      return aExact - bExact || a.id.localeCompare(b.id);
    }).slice(0, maximum);
  }

  const api = Object.freeze({
    getTimeZones: getTimeZones,
    isValidTimeZone: isValidTimeZone,
    getDeviceTimeZone: getDeviceTimeZone,
    resolveTimeZone: resolveTimeZone,
    getZonedParts: getZonedParts,
    getOffsetMinutes: getOffsetMinutes,
    formatOffset: formatOffset,
    getZonedDateKey: getZonedDateKey,
    localDateTimeToEpoch: localDateTimeToEpoch,
    getZonedNoon: getZonedNoon,
    searchTimeZones: searchTimeZones,
    formatDateTime: function (value, zone, locale, options) {
      if (!isValidTimeZone(zone)) return '—';
      return formatter(locale || 'en', zone, options || { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
    },
    formatTime: function (value, zone, locale) {
      if (!isValidTimeZone(zone)) return '—';
      return formatter(locale || 'en', zone, { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
    }
  });
  root.YufaTimezone = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
